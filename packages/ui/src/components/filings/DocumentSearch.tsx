import { DecisionPicker, preferredRoute, useDecisionStatus } from './DecisionPicker';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, BookOpenText, CalendarDays, ChevronRight, FileText, Search, Sparkles, X } from 'lucide-react';
import type { CheckedClaim, FilingDocument, FilingHit, KeywordSearch, ResearchReport } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { RunSlots } from '../research/RunProgress';
import { DecisionMap } from './DecisionMap';
import { FilingViewer } from './FilingViewer';
import { issue, sameReference, send, validSymbol } from './filings';

interface Props {
  symbol: string;
  report?: ResearchReport;
  claims?: CheckedClaim[];
  close: () => void;
  inspect?: (id: string) => void;
}
const day = (ms: number) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const identity = (h: FilingHit) => h.ref.documentId + '/' + h.ref.segmentId;

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  // Tokens originate in the host. Never interpret filing text as HTML or a pattern.
  const matches: React.ReactNode[] = [];
  let tail = text;
  while (tail) {
    const token = terms.filter(w => w && tail.includes(w)).sort((a, b) => tail.indexOf(a) - tail.indexOf(b) || b.length - a.length)[0];
    if (!token) break;
    const index = tail.indexOf(token);
    matches.push(tail.slice(0, index), <mark key={matches.length}>{token}</mark>);
    tail = tail.slice(index + token.length);
  }
  return <>{matches}{tail}</>;
}

/** The assistant requires an explicit selection. A report can only narrow its original scope. */
export function DocumentSearch({ symbol: initial, report, claims, close, inspect }: Props) {
  const { t } = useTranslation();
  const { filings } = useFinagentClient();
  const { aside } = useContext(RunSlots);
  const original = report?.plan?.request.question ?? '';
  const [symbol, setSymbol] = useState(initial);
  const [query, edit] = useState(original);
  const [date, setDate] = useState('');
  const [docs, list] = useState<FilingDocument[]>();
  const [checked, choose] = useState<string[]>([]);
  const [result, show] = useState<KeywordSearch>();
  const [mode, setMode] = useState<'single' | 'multi'>();
  const status = useDecisionStatus(!report);
  const [route, setRoute] = useState<import('@finagent/core').DecisionRoute>();
  const chosen = useRef(false);
  useEffect(() => {
    if (!report && !chosen.current && status && status.preferred !== 'keyword') {
      setMode('multi');
      setRoute(preferredRoute(status));
    }
  }, [status, report]);
  const [round, setRound] = useState(0);
  const [one, setOne] = useState(false);
  const [target, select] = useState<string>();
  const [filter, narrow] = useState('');
  const [cited, onlyCited] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [listError, failList] = useState<string>();
  const [attempt, retry] = useState(0);
  const seq = useRef(0);
  const max = Math.min(report?.plan?.cutoffMs ?? Infinity, report?.generatedAt ?? Date.now());
  const cutoffMs = date ? Math.min(max, Date.parse(date + 'T23:59:59.999+08:00')) : undefined;
  const reset = () => {
    seq.current++;
    setRound(0); setOne(false); show(undefined); select(undefined); narrow(''); onlyCited(false); wait(false); fail(false);
  };
  const ready = !!query.trim() && (!!report || (!!docs && checked.length > 0));
  const submit = async () => {
    if (!ready) return;
    reset();
    chosen.current = true;
    const generation = seq.current;
    wait(true);
    try {
      const response = await filings?.search?.(report ? { reportId: report.id, query, cutoffMs }
        : { symbol, query, cutoffMs, documentIds: checked, ...(mode && { decision: mode, ...(route && { decisionRoute: route }) }) });
      if (seq.current !== generation) return;
      if (!response?.ok) throw new Error();
      const value = response.data;
      show(value);
      if (report && value.hits.length) select(identity(value.hits[0]));
    } catch { if (seq.current === generation) fail(true); }
    finally { if (seq.current === generation) wait(false); }
  };

  useEffect(() => {
    if (report) void submit();
    return () => { seq.current++; };
  }, [report?.id]);
  useEffect(() => {
    failList(undefined);
    if (report || !filings || !validSymbol(symbol)) return;
    let active = true;
    void send(filings, { action: 'list', symbol, cutoffMs }).then(response => {
      if (!active) return;
      const docs = response.documents ?? [];
      list(docs);
      choose(current => current.filter(id => docs.some(doc => doc.id === id)));
    }).catch(err => {
      if (!active) return;
      list(undefined);
      failList(issue(err));
    });
    return () => { active = false; };
  }, [report?.id, filings, symbol, date, attempt]);

  const citation = (hit: FilingHit) => claims?.find(c => c.cited && c.sources.length === 1 && c.sources.some(s =>
    s.ref && s.version === hit.version && sameReference(s.ref, hit.ref)));
  const path = result?.path;
  const selectedRound = path?.rounds[round];
  const visible = selectedRound && one ? selectedRound.choices.filter(c =>
    c.reason === 'keep' || (c.reason === 'keyword' && path?.method === 'keyword')).map(c => c.hit) : result?.hits;
  const hits = visible?.filter(h => (!filter || h.ref.documentId === filter) && (!cited || citation(h))) ?? [];
  const current = hits.find(h => identity(h) === target);
  const sources = new Map(result?.hits.map(h => [h.ref.documentId, h.period ?? h.published]));
  const trace = report?.retrieval;
  const identical = trace && result && trace.matches.length === result.hits.length &&
    trace.matches.every((ref, i) => sameReference(ref, result.hits[i].ref));
  const viewer = current && result && <div className="tv-aside tk-source" data-testid="lookup-source">
    <FilingViewer key={identity(current)} {...current.ref} compact symbol={symbol} cutoffMs={result.cutoffMs}
      close={() => select(undefined)} />
    <section className="tk-boundary"><h3><BookOpenText size={17} />{t(citation(current) ? 'lookup.used' : 'lookup.lead')}</h3>
      <p>{t('lookup.' + result.stop)}</p>
      {citation(current) && <button className="td-link" data-testid="lookup-citation"
        onClick={() => inspect?.(citation(current)!.id)}>{t('lookup.check')}<ChevronRight size={16} /></button>}
    </section>
  </div>;
  if (viewer && !report) return <aside className="tk-assistant">
    <button className="td-link" onClick={() => select(undefined)}><ArrowLeft size={16} />{t('lookup.hide')}</button>
    {viewer}
  </aside>;
  return <article className={report ? 'td-document tk-document' : 'tk-assistant'} data-testid="filing-lookup">
    {report ? <>
      <button className="td-link" data-testid="lookup-back" onClick={close}><ArrowLeft size={16} />{t('research.returnReport')}</button>
      <h1>{query || t('lookup.title')}</h1>
      <div className="td-document-meta"><span>{symbol}</span><span><CalendarDays size={16} />{t('lookup.date')} {day(cutoffMs ?? max)}</span>
        {result && <span><FileText size={16} />{t('lookup.sourceCount', { count: result.documents })}</span>}
        {trace && !date && query === original && result && <span>{t('lookup.trace')} · {trace.elapsedMs} ms · {t(identical ? 'lookup.same' : 'lookup.changed')}</span>}
      </div>
    </> : <>
      <header className="td-row"><h2><BookOpenText size={18} />{t('lookup.assistant')}</h2>
        <button className="td-icon" aria-label={t('common.close')} onClick={close} data-testid="lookup-close"><X size={16} /></button></header>
      <p>{t('lookup.entryHint')}</p>
    </>}
    {report && aside && !viewer && createPortal(<div className="tv-aside">
      <header className="td-row"><h2><BookOpenText size={18} />{t('lookup.title')}</h2></header>
      <section className="tk-context">
        <h3>{symbol}</h3>
        <p>{t('lookup.date')} · {day(cutoffMs ?? max)} · Asia/Shanghai</p>
        <p>{t('lookup.reportScope')}</p><p>{t('lookup.rule')}</p>
        {result && <p>{t('lookup.' + result.stop)}</p>}
      </section>
    </div>, aside)}
    <form className="tk-controls" onSubmit={event => { event.preventDefault(); if (!busy) void submit(); }}>
      {!report && <label>{t('lookup.symbol')}<input aria-label={t('lookup.symbol')} value={symbol} data-testid="lookup-symbol"
        maxLength={9} placeholder="600519.SH" onChange={e => {
          reset(); list(undefined); choose([]); setSymbol(e.target.value.toUpperCase());
        }} /></label>}
      <input value={query} aria-label={t('lookup.placeholder')} placeholder={t('lookup.placeholder')} data-testid="lookup-question"
        maxLength={1000} onChange={e => { reset(); edit(e.target.value); }} />
      <label title={t('lookup.time')}>{t('lookup.date')}<input type="date" data-testid="lookup-date" value={date}
        max={day(max)} onChange={e => { reset(); list(undefined); setDate(e.target.value); }} /></label>
      {!report && docs && <fieldset><legend>{t('lookup.select')}</legend>
        {!docs.length && <p>{t('lookup.noFiles')}</p>}
        {docs.map(d => <label key={d.id}><input type="checkbox" data-testid="lookup-file" value={d.id}
          checked={checked.includes(d.id)} disabled={checked.length >= 12 && !checked.includes(d.id)}
          onChange={e => {
            reset(); choose(e.target.checked ? [...checked, d.id] : checked.filter(id => id !== d.id));
          }} /> <span>{d.name} · {d.published}</span></label>)}
      </fieldset>}
      {!report && listError && <p className="tf-error" role="alert" data-testid="lookup-list-error">
        {t(listError, t('lookup.fail'))}
        <button type="button" className="td-link" data-testid="lookup-retry" onClick={() => retry(n => n + 1)}>
          {t('filings.retry')}
        </button>
      </p>}
      {!report && <>
        <label>{t('lookup.mode')}<select data-testid="lookup-mode" value={mode ?? ''} onChange={e => {
          chosen.current = true;
          reset(); setMode(e.target.value === 'multi' ? 'multi' : e.target.value === 'single' ? 'single' : undefined);
        }}>
          <option value="">{t('lookup.keyword')}</option><option value="single">{t('lookup.single')}</option>
          <option value="multi">{t('lookup.multi')}</option>
        </select></label>
        {mode && <DecisionPicker status={status} disabled={busy} route={route}
          change={value => { chosen.current = true; reset(); setRoute(value); }} />}
      </>}
      <button className="td-primary" data-testid="lookup-submit" disabled={!ready || busy}>
        <Search size={16} />{t(report?.retrieval?.decisions && (query !== original || date) ? 'lookup.recheck' : 'lookup.search')}</button>
    </form>
    {busy && <p role="status">{t('lookup.waiting')}</p>}
    {error && <p role="alert">{t('lookup.fail')}</p>}
    {result && <>
      {path && <DecisionMap path={path} active={round} pick={i => {
        const choice = path.rounds[i].choices.find(c => c.reason === 'keep' || c.reason === 'keyword');
        setRound(i); narrow(''); onlyCited(false); select(choice ? identity(choice.hit) : undefined);
      }} />}
      {report && !path && <section className="tk-flow">
        <h2><Sparkles className="td-gem" size={20} />{t('lookup.first')}<small>{t('lookup.one')}</small></h2>
        <div>
          <div><small>{t('lookup.terms')}</small><strong>{result.terms.join(' · ') || t('lookup.none')}</strong></div>
          <ArrowRight size={20} /><div><small>{t('lookup.expand')}</small><strong>{result.expanded.join(' · ') || t('lookup.none')}</strong></div>
          <ArrowRight size={20} /><div><small>SQLite FTS5 · BM25</small>
            <strong>{t('lookup.result', { count: result.hits.length })}</strong></div>
        </div>
        <p>{t('lookup.reportScope')}</p>
      </section>}
      <header className="tk-tools"><h2>{t(path ? 'lookup.found' : 'lookup.hits')} · {hits.length}</h2>
        {path && path.rounds.length > 1 && <label><input type="checkbox" data-testid="lookup-round-only"
          checked={one} onChange={e => { setOne(e.target.checked); select(undefined); }} /> {t('lookup.selectRound')}</label>}
        <small>{result.elapsedMs} ms · {path ? t('lookup.measure', { rounds: path.rounds.length, calls: path.calls }) : t('lookup.cost')}</small>
        {report && <label><input type="checkbox" data-testid="lookup-cited" checked={cited}
          onChange={e => { onlyCited(e.target.checked); select(undefined); }} /> {t('lookup.used')}</label>}
        {sources.size > 1 && <select aria-label={t('lookup.filter')} data-testid="lookup-filter" value={filter}
          onChange={e => { narrow(e.target.value); select(undefined); }}>
          <option value="">{t('lookup.all')}</option>
          {[...sources].map(([id, label], index) => <option key={id} value={id}>{index + 1} · {label}</option>)}
        </select>}
      </header>
      {hits.map(hit => <button key={identity(hit)} className="tk-hit" data-testid="lookup-hit" data-ref={identity(hit)}
        aria-pressed={current === hit} onClick={() => {
          if (path) setRound(Math.max(0, path.rounds.findIndex(r => r.choices.some(c =>
            (c.reason === 'keep' || c.reason === 'keyword') && identity(c.hit) === identity(hit)))));
          select(identity(hit));
        }}>
        <span>{String(result.hits.findIndex(item => identity(item) === identity(hit)) + 1).padStart(2, '0')}</span>
        <strong>{hit.period ?? hit.published}</strong>
        <small>{['p.' + hit.page, hit.row && t('lookup.row', { table: hit.table, row: hit.row,
          column: hit.column }), hit.heading, hit.unit].filter(Boolean).join(' · ')}</small>
        <b data-cited={!!citation(hit)}>{t(citation(hit) ? 'lookup.used' : hit.manual ? 'lookup.manual' : hit.related ? 'lookup.similar' : 'lookup.lead')}</b>
        <p><Highlight text={hit.excerpt} terms={path?.rounds.flatMap(row => [...row.terms, ...row.expanded]) ?? [...result.terms, ...result.expanded]} /></p><ChevronRight size={17} />
      </button>)}
      {!hits.length && <p>{t('lookup.empty')}</p>}
      {viewer && (aside ? createPortal(viewer, aside) : <div className="td-inline-evidence">{viewer}</div>)}
      <footer data-testid="lookup-stop" data-reason={result.stop}>
        <strong>{t('lookup.stop')} · {t('lookup.' + result.stop)}</strong>
        {!report && <p>{t('lookup.rule')}</p>}
      </footer>
    </>}
  </article>;
}
