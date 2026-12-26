import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ArrowUp, Check, ChevronDown, FileText, History, MessageCircle, Sparkle } from 'lucide-react';
import type { Judgment, JudgmentChange, JudgmentLink, ReviewChoice, ReviewPair } from '@finagent/core';
import { openReviewAtom, reviewRouteAtom, selectDesktopSymbolAtom, workspaceRefreshAtom, type ReviewRoute } from '../../../atoms';
import { useFinagentClient } from '../../../client';
import { Dialog } from '../../primitives/Dialog';
import { FilingViewer } from '../../filings/FilingViewer';
import { judgmentText } from './ReportWorkspace';
import type { DesktopIndex } from './useDesktopData';

type Side = HTMLDivElement | null;
export function useReviewText() {
  const { t, i18n } = useTranslation();
  const tr = (key: string) => t('decisions.' + key);
  const label = (row: Judgment) => row.topic ? t('judgment.' + row.topic) : row.title;
  const describe = (row?: Judgment) => row ? judgmentText(row, k => t('judgment.' + k)) : tr('first');
  const date = (ms: number) => new Date(ms).toLocaleDateString(i18n.language);
  const changes = (row: JudgmentChange) => {
    const before = row.previous;
    const unique = (a: Judgment, b: Judgment) => a.links.filter(l => !b.links.some(f =>
      f.id === l.id && f.value === l.value && f.claim === l.claim)).map(l =>
        [l.field, l.period, l.value, l.unit, l.claim].filter(Boolean).join(' ')).join(' · ');
    if (!before || describe(before) !== describe(row)) return [describe(before), row.removed ? tr('removed') : describe(row)];
    const minus = unique(before, row);
    const plus = unique(row, before);
    return [minus || tr('first'), [plus || (minus && tr('removed')), describe(row)].filter(Boolean).join(' · ')];
  };
  return { tr, label, describe, changes, date, t };
}

export function usePair(id?: string, before?: string) {
  const { research } = useFinagentClient();
  const [pair, update] = useState<ReviewPair>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    update(undefined);
    fail(false);
    if (!id || !research?.review) return;
    research.review({ action: 'read', reportId: id, previousId: before }).then(response => {
      if (!live) return;
      const p = response.ok && response.data.pair;
      if (p && p.current.reportId === id && (!before || p.previous?.reportId === before)) update(p);
      else fail(true);
    }).catch(() => { if (live) fail(true); });
    return () => { live = false; };
  }, [id, before, attempt, research]);
  return { pair: pair?.current.reportId === id && (!before || pair?.previous?.reportId === before) ? pair : undefined,
    failed, reload: () => retry(a => a+1), update };
}

export function PairAssistant({ pair, row, aside, prompt }: {
  pair: ReviewPair; row?: JudgmentChange; aside: Side; prompt?: number;
}) {
  const { tr, changes: delta, label, date } = useReviewText();
  const [question, ask] = useState('');
  const [answer, show] = useState<string>();
  function explain(q: string) {
    const changes = row ? [row] : pair.rows.filter(r => r.changed);
    if (pair.current.blocked || pair.previous?.blocked) return show(tr('unavailable'));
    const sources = (r?: Judgment) => r?.links.map(l =>
      [l.field, l.period, l.value, l.unit, l.page && 'p.'+l.page, l.claim].filter(Boolean).join(' ')).join(' · ');
    const gap = /缺|未解决|待|gap|open|pending/i.test(q);
    const evidence = /依据|来源|原文|证据|source|evidence/i.test(q);
    if (!gap && !evidence && !/判断|改变|变化|为何|为什么|对比|change|why|compare/i.test(q)) return show(tr('local'));
    const lines = changes.filter(r => !gap || (r.state === 'open' || r.state === 'missing' ||
      !pair.history.some(h => h.reportId === pair.current.reportId && h.key === r.key)));
    show(lines.map(r => [label(r), evidence ? sources(r.previous) : delta(r)[0], '→',
      evidence ? sources(r) : delta(r)[1], r.links[0]?.page && 'p.'+r.links[0].page].filter(Boolean).join(' ')).join('\n') || tr('empty'));
  }
  useEffect(() => { if (prompt) explain(tr('changes')); }, [prompt]);
  const panel = <section className="rv-aside" data-testid="review-assistant">
    <h3><Sparkle size={20} className="td-gem"/>{tr('assistant')}</h3>
    <div className="rv-context"><strong>{pair.current.symbol} · {row ? label(row) : tr('versions')}</strong>
      <p>{pair.previous && date(pair.previous.generatedAt)+' → '}{date(pair.current.generatedAt)}</p></div>
    <p>{tr('local')}</p>
    {answer && <div className="rv-answer" data-testid="review-answer" role="status">{answer}</div>}
    <div className="rv-questions">{['changes','evidence','gaps'].map(k =>
      <button key={k} data-testid={'review-q-'+k} onClick={() => explain(tr(k))}>{tr(k)}<ArrowUp size={14}/></button>)}</div>
    <form onSubmit={e => { e.preventDefault(); explain(question); }}>
      <strong>@ {row ? label(row) : pair.current.symbol}</strong>
      <input value={question} data-testid="review-question" onChange={e => ask(e.target.value)} placeholder={tr('question')} aria-label={tr('question')}/>
      <button className="td-primary" aria-label={tr('send')}><ArrowUp size={17}/></button>
    </form>
  </section>;
  return aside ? createPortal(panel, aside) : panel;
}

export function ReviewQueue({ index }: { index: DesktopIndex }) {
  const open = useSetAtom(openReviewAtom);
  const { tr } = useReviewText();
  const todo = index.archive?.map(v => ({ ...v, pending: v.pending -
    (index.tracking?.events.filter(e => e.reportId === v.id && e.next && !e.decision).length ?? 0) }))
    .filter(item => item.pending || item.unavailable);
  return todo?.length ? <section className="rv-queue td-card"><h2>{tr('unreviewed')} · {index.reviews}</h2>
    {todo.map(v => <button key={v.id} data-testid="queue-review" onClick={() => open({ symbol: v.symbol, reportId: v.id })}>
      {v.symbol} · {v.id.slice(-6)}<span>{v.unavailable ? tr('unavailable') : tr('pending') + ' ' + v.pending}</span>
      <ArrowRight size={16}/></button>)}</section> : null;
}

export function ReviewWorkspace({ route, index, aside, name }: {
  route: ReviewRoute; index: DesktopIndex; aside: Side; name?: string;
}) {
  const { tr, label, describe, changes, date, t } = useReviewText();
  const { pair, update, reload, failed } = usePair(route.reportId, route.previousId);
  const [choices, choose] = useState<ReviewChoice[]>([]);
  const [status, tell] = useState('');
  const [key, focus] = useState(route.key);
  const [file, inspect] = useState<{ link: JudgmentLink; ms: number }>();
  const [tab, switchTab] = useState('pending');
  const [diff, filter] = useState(true);
  const [busy, saving] = useState(false);
  const [prompt, ask] = useState(0);
  const open = useSetAtom(openReviewAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const back = useSetAtom(reviewRouteAtom);
  const refresh = useSetAtom(workspaceRefreshAtom);
  const { research } = useFinagentClient();
  const versions = index.versions?.filter(v => v.symbol === route.symbol) ?? [];
  const number = (id: string) => 'v' + (versions.length - versions.findIndex(v => v.id === id));
  useEffect(() => {
    if (!pair) return;
    choose(pair.draft);
    if (pair.draft.length) tell('restored');
    const pending = pair.rows.find(r => r.changed && !pair.superseded.includes(r.key) && !pair.history.some(e => e.reportId === route.reportId && e.key === r.key));
    const first = pair.rows.find(r => r.key === route.key) ?? pending ?? pair.rows.find(r => r.changed) ?? pair.rows[0];
    focus(first?.key);
    switchTab(!first?.changed ? 'same' : pair.superseded.includes(first.key) || pair.history.some(e => e.key === first.key && e.reportId === route.reportId) ? 'done' : 'pending');
  }, [pair?.current.reportId, pair?.previous?.reportId, route.key]);
  const header = <button className="td-link" onClick={() => back(null)}>{tr('back')}</button>;
  if (!pair || pair.current.symbol !== route.symbol) return <div className="td-content">{header}
    <p role="status">{failed ? tr('unavailable') : t('navigation.pending')}</p>
    {failed && <button className="td-link" onClick={reload}>{tr('refresh')}</button>}</div>;
  const { current, previous, rows, history, canonical } = pair;
  const blocked = current.blocked || previous?.blocked;
  const signed = (id: string) => history.find(h => h.reportId === current.reportId && h.key === id);
  const classify = (r: JudgmentChange) => !r.changed ? 'same' : signed(r.key) || pair.superseded.includes(r.key) ? 'done' : 'pending';
  const selected = rows.find(r => r.key === key);
  const visible = rows.filter(r => classify(r) === tab || (!diff && tab === 'pending' && !r.changed));
  const writable = canonical && !!previous && !blocked;
  const amend = (item: ReviewChoice) => {
    choose(list => [...list.filter(c => c.key !== item.key), item]);
    tell('');
  };
  async function persist(action: 'draft' | 'commit', items: ReviewChoice[]) {
    if (!pair || !previous || !writable || busy) return;
    if (action === 'commit' && items.some(c => c.choice === 'edit' && (!c.reason?.trim() || !c.text?.trim()))) return tell('incomplete');
    saving(true);
    try {
      const res = await research?.review?.({ action, choices: items, revision: pair.revision,
        reportId: current.reportId, previousId: previous.reportId });
      if (!res?.ok || !res.data.pair) return tell(res && !res.ok && res.error.code === 'REVIEW_CONFLICT' ? 'stale' : 'unavailable');
      const result = res.data.pair;
      update(result);
      choose(result.draft);
      tell('saved');
      if (action === 'commit') {
        const next = result.rows.find(r => r.changed && !result.superseded.includes(r.key) && !result.history.some(h => h.key === r.key && h.reportId === current.reportId));
        if (!next) switchTab('done');
        else focus(next.key);
      }
      refresh(v => v+1);
    } catch { tell('unavailable'); } finally { saving(false); }
  }
  const position = versions.findIndex(v => v.id === current.reportId);
  function versionPicker(old: boolean) {
    const graph = old ? previous : current;
    if (!graph) return null;
    return <label><b>{number(graph.reportId)}</b>
      <span>{tr(old ? 'previous' : 'current')} · {date(graph.generatedAt)}<small title={graph.strategy}>{tr('method')} · {graph.strategy?.replace(/^sha256:/,'').slice(0,10)}</small></span>
      <select aria-label={tr(old ? 'previous' : 'current')} data-testid={old ? 'review-before' : 'review-after'}
        value={graph.reportId} disabled={busy} onChange={e => open({ symbol: current.symbol,
          reportId: old ? current.reportId : e.target.value, previousId: old ? e.target.value : undefined })}>
        {(old ? versions.slice(position+1) : versions.slice(0,-1)).map(v =>
          <option key={v.id} value={v.id}>{number(v.id)} · {v.id.slice(-6)}</option>)}
      </select></label>;
  }
  return <div className="td-content rv" data-testid="review-pair" data-report-id={current.reportId}>
    <header><div><h1>{name || current.symbol} · {tr('title')} <small>{tr('pending')} {pair.pending}</small></h1>
      <p>{current.symbol}　{tr('origin')} · {tr(pair.origin)}　{date(current.generatedAt)}</p></div>{header}</header>
    <div className="rv-versions">{versionPicker(true)}<ArrowRight size={20}/>{versionPicker(false)}</div>
    <nav>{['pending','same','done'].map(k => <button data-testid={'review-tab-'+k} aria-pressed={tab === k} key={k}
      onClick={() => { switchTab(k); focus(rows.find(r => classify(r) === k)?.key); ask(0); }}>
      {tr(k)} <b>{rows.filter(r => classify(r) === k).length}</b></button>)}
      <label><input type="checkbox" checked={diff} onChange={e => filter(e.target.checked)}/>{tr('diff')}</label></nav>
    {blocked && <p role="alert">{tr('unavailable')}</p>}
    {!canonical && <p>{tr('archived')} <button className="td-link" onClick={() => open({ symbol: current.symbol,
      reportId: current.reportId })}>{tr('openPair')}</button></p>}
    {!visible.length && <p>{tr('empty')}</p>}
    {visible.map((r,i) => {
      const active = r.key === key;
      const item = choices.find(c => c.key === r.key);
      const decision = signed(r.key);
      const newer = pair.superseded.includes(r.key) && !decision;
      const editable = writable && r.changed && !decision && !newer;
      const [old, next] = changes(r);
      return <article className="rv-card" key={r.key} data-testid="review-row" data-key={r.key} data-active={active}>
        <button className="rv-head" aria-expanded={active} onClick={() => { focus(active ? undefined : r.key); ask(0); }}>
          <b>{String(i+1).padStart(2,'0')}</b>{label(r)}<small>{decision || item ? tr((decision ?? item)!.choice) : t('judgment.'+r.state)}</small><ChevronDown size={16}/>
        </button>
        {active && !blocked && <>
          {r.changed && <div className="rv-old">− <span>{old}</span></div>}
          <div className="rv-new">{r.changed ? '＋' : '='} <span>{r.changed ? next : describe(r)}</span></div>
          {newer && <p>{tr('laterVersion')}</p>}
          {decision && <p>{tr('choice')} · v{decision.version} · {decision.text || tr(decision.choice)} · {decision.reason === decision.choice ? tr(decision.choice) : decision.reason}</p>}
          <div className="rv-refs">{[r.previous, r].map((part,j) => part?.links.filter(l => l.ref && (j || !r.links.some(c => c.id === l.id))).map(link =>
            <button key={j+link.id} data-testid="review-source" title={link.field}
              onClick={() => inspect({ link, ms: (!j && previous ? previous : current).generatedAt })}>
              <FileText size={13}/>{tr(j ? 'after' : 'before')} · {link.period} · p.{link.page}</button>))}
            <button className="td-link" onClick={() => ask(n => n+1)}><MessageCircle size={14}/>{tr('ask')}</button>
          </div>
          {editable && <div className="rv-edit">
            <div>{(['accept','keep','edit','later'] as const).map(choice => <button key={choice}
              aria-pressed={item?.choice === choice} className={item?.choice === choice ? 'td-primary' : 'td-outline'}
              data-testid={'review-'+choice} disabled={busy || (choice === 'keep' && !r.previous)}
              onClick={() => amend({ key: r.key, choice, ...(choice === 'edit' && { text: describe(r) }) })}>
              {choice === 'accept' && <Check size={15}/>}{tr(choice)}</button>)}
              {item && <button className="td-link" disabled={busy} onClick={() => choose(old => old.filter(c => c.key !== r.key))}>{tr('cancel')}</button>}
            </div>
            {item?.choice === 'edit' && <textarea maxLength={2000} aria-label={tr('edit')} data-testid="review-text" value={item.text} disabled={busy}
              onChange={e => amend({ ...item, text: e.target.value })}/>}
            {item && item.choice !== 'later' && <input maxLength={2000} data-testid="review-reason" value={item.reason ?? ''} disabled={busy}
              placeholder={tr('reason')} aria-label={tr('why')} onChange={e => amend({ ...item, reason: e.target.value })}/>}
          </div>}
        </>}
      </article>;
    })}
    <div className="rv-actions">
      <button className="td-link" data-testid="review-report" onClick={() => select(current.symbol, 'research', current.reportId)}>{tr('open')}</button>
      <button className="td-link" onClick={() => select(current.symbol, 'graph', current.reportId)}>{t('navigation.graph')}</button>
    </div>
    <details className="rv-history"><summary><History size={16}/>{tr('history')} · {history.length}</summary>
      {history.slice().reverse().map(h => <div key={h.id} data-testid="review-entry">
        <button className="td-link" onClick={() => open({ symbol: h.symbol, reportId: h.reportId, previousId: h.previousId, key: h.key })}>
          {number(h.previousId)} → {number(h.reportId)} · {rows.find(r => r.key === h.key) ? label(rows.find(r => r.key === h.key)!) : h.key}
        </button>　{tr('choice')} v{h.version} · {tr(h.choice)} · <span title={h.method}>{tr('method')} {h.method?.replace(/^sha256:/,'').slice(0,10)}</span> · {tr(h.origin)} · {date(h.at)}
        <p>{h.text} {h.reason !== h.choice && h.reason}</p>
      </div>)}
    </details>
    <PairAssistant key={current.reportId+'/'+key} row={selected} pair={pair} prompt={prompt} aside={aside}/>
    {writable && <footer>
      <span>{tr('done')} {rows.filter(r => r.changed).length - pair.pending} / {rows.filter(r => r.changed).length}</span>
      {status && <b role="status" data-testid="review-status">{tr(status)}</b>}
      {(status === 'stale' || status === 'unavailable') && <button className="td-link" onClick={() => { tell(''); reload(); refresh(n => n+1); }}>{tr('refresh')}</button>}
      {!!pair.draft.length && <button className="td-link" data-testid="review-clear" disabled={busy} onClick={() => persist('draft', [])}>{tr('discardDraft')}</button>}
      <button className="td-outline" data-testid="review-draft" disabled={busy || !choices.length} onClick={() => persist('draft', choices)}>{tr('draft')}</button>
      <button className="td-primary" data-testid="review-save" disabled={busy || !choices.some(c => c.choice !== 'later')} onClick={() => persist('commit', choices)}>{tr('save')}</button>
    </footer>}
    {file?.link.ref && <Dialog open className="ta-dialog" onClose={() => inspect(undefined)}>
      <FilingViewer {...file.link.ref} inspect symbol={current.symbol} cutoffMs={file.ms} close={() => inspect(undefined)}/>
    </Dialog>}
  </div>;
}
