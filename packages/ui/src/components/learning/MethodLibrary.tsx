import { SampleLink, StartCard, WorkspaceStatus } from '../layout/desktop/WorkspaceStart';
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight, ArrowDown, BookOpenCheck, ChevronRight, CircleOff, Globe2, History, ListChecks, LockKeyhole,
  PencilLine, Plus, RefreshCw, ScanSearch, Search, ShieldCheck, Sparkles, TriangleAlert,
} from 'lucide-react';
import { isMainlandStockSymbol, matchMethod, type MethodCommand, type MethodRecipe, type MethodVersion } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { desktopPageAtom, selectDesktopSymbolAtom } from '../../atoms/workspaceAtoms';
import { selectedMethodAtom } from './selection';

const blank: MethodRecipe = { trigger: 'channel', target: 'settlement', skip: 'numeric', counter: 'timing' };
const fields = [
  ['trigger', ScanSearch, ['channel', 'demand', 'terms']],
  ['target', ListChecks, ['settlement', 'revenue']],
  ['skip', CircleOff, ['numeric', 'confirmed', 'direct']],
  ['counter', TriangleAlert, ['timing', 'mix']],
] as const;

export function ExtractMethod({ reportId, compare }: { reportId: string; compare: boolean }) {
  const { t } = useTranslation();
  const { research } = useFinagentClient();
  const select = useSetAtom(selectedMethodAtom);
  const go = useSetAtom(desktopPageAtom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!research?.methods) return null;
  async function extract() {
    setBusy(true);
    const result = await research?.methods?.({ action: 'extract', reportId, from: compare ? 'probe' : 'verdict' }).catch(() => null);
    if (result?.ok && result.data[0]) {
      select(result.data[0].id);
      go('methods');
    } else { setBusy(false); setError(true); }
  }
  return <>
    <button data-testid="method-extract" className="td-outline lm-extract" disabled={busy} onClick={extract}>
      <Sparkles size={15}/>{t('learning.extract')}
    </button>
    {error && <span role="alert">{t('learning.error')}</span>}
  </>;
}

function MethodPreview({ row, recipe, active }: { row?: MethodVersion; recipe?: MethodRecipe; active: boolean }) {
  const { t, i18n } = useTranslation();
  const helpId = useId();
  const showHelp = !i18n.language.startsWith('zh');
  const [symbol, setSymbol] = useState(row?.origin?.symbol === '000858.SZ' ? '600887.SH' : '000858.SZ');
  const [question, setQuestion] = useState(t('learning.example'));
  const result = active && recipe && isMainlandStockSymbol(symbol) && question.trim() ? matchMethod(recipe, question) : 'invalid';
  return <aside className="lm-panel" data-testid="method-panel">
    <h2><Sparkles className="td-gem" size={20}/>{t('learning.help')}</h2>
    <div className="lm-chat"><span>{t('learning.ask')}</span>
      <h3><Sparkles className="td-gem" size={18}/> {t('learning.help')}</h3>
      <p>{t('learning.explain')}</p><p>{t('learning.isolate')}</p>
      {recipe && <section className="lm-box">
        <h3><BookOpenCheck size={16}/>{t('learning.failures')}</h3>
        <p>{row?.origin?.failures.map(f => t('learning.' + f)).join(' · ') || t('learning.none')}</p>
        <ArrowDown size={16}/><h3>{t('learning.counter')}</h3><p>{t('learning.counter_' + recipe.counter)}</p>
      </section>}
      {recipe && active && <section className="lm-box">
        <h3><Globe2 size={16}/>{t('learning.preview')}</h3>
        <input aria-label={t('learning.stock')} data-testid="method-symbol" value={symbol} maxLength={10}
          onChange={e => setSymbol(e.target.value.toUpperCase())} />
        <textarea aria-label={t('learning.question')} aria-describedby={showHelp ? helpId : undefined}
          data-testid="method-question" rows={2} maxLength={500}
          value={question} onChange={e => setQuestion(e.target.value)} />
        {showHelp && <small id={helpId} data-testid="method-question-help">
          {t('learning.questionHelp')}{question.trim() === t('learning.example') && ' ' + t('learning.exampleHelp')}
        </small>}
        <p role="status" data-testid="method-match" data-match={result}>
          {result !== 'invalid' && symbol + ' · '}{t('learning.' + result)}
          {result === 'match' && <><br/>{t('learning.target_' + recipe.target)}</>}
        </p>
        <small>{t('learning.previewOnly')}</small>
      </section>}
      {row && !active && <p>{t('learning.previewOff')}</p>}
    </div>
  </aside>;
}

export function MethodLibrary({ aside, toolbar }: { aside: HTMLElement | null; toolbar: HTMLElement | null }) {
  const { t, i18n } = useTranslation();
  const { research } = useFinagentClient();
  const go = useSetAtom(desktopPageAtom);
  const open = useSetAtom(selectDesktopSymbolAtom);
  const [selected, select] = useAtom(selectedMethodAtom);
  const [rows, setRows] = useState<MethodVersion[]>([]);
  const [editing, edit] = useState<MethodRecipe>();
  const [tab, setTab] = useState('methods');
  const [query, search] = useState('');
  const [filter, setFilter] = useState('');
  const [history, setHistory] = useState(false);
  const [pending, setPending] = useState<'archive' | 'delete' | 'revoke'>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  const list = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const row = rows.find(r => r.id === selected);
  const rule = editing ?? row?.recipe;
  const active = !row || row.state === 'draft' || row.state === 'approved';
  const origin = row?.origin;
  const visible = rows.filter(r => (!history || r.family === row?.family) && (!filter || r.state === filter) &&
    [t('learning.' + (r.recipe.target === 'revenue' ? 'revenueTitle' : r.recipe.trigger)), t('learning.' + (r.origin?.kind ?? 'manual')), r.origin?.symbol,
      t('learning.target_' + r.recipe.target), 'v' + r.version].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  async function run(cmd: MethodCommand) {
    const n = ++seq.current;
    setBusy(true);
    const result = await research?.methods?.(cmd).catch(() => null);
    if (n !== seq.current) return;
    setBusy(false);
    const failed = !result?.ok;
    const manualSave = cmd.action === 'save' && !cmd.parent;
    setError(failed);
    setPending(undefined);
    setHistory(false);
    // Keeping the draft on a failed manual save lets the user retry without
    // re-entering the recipe; other commands still reset the view on failure.
    if (!failed || !manualSave) edit(undefined);
    if (failed) {
      if (!manualSave) { setRows([]); select(null); }
      return;
    }
    setRows(result.data);
    const keep = cmd.action === 'list' || cmd.action === 'archive' || cmd.action === 'revoke';
    select(keep && result.data.some(r => r.id === selected) ? selected : result.data[0]?.id ?? null);
    if (!keep) { search(''); setFilter(''); }
  }
  useEffect(() => {
    void run({ action: 'list' });
    return () => { ++seq.current; };
  }, [research]);
  function choose(id: string | null) {
    if (editing && !window.confirm(t('learning.unsaved'))) return;
    setError(false);
    setPending(undefined);
    select(id);
    edit(id ? undefined : { ...blank });
    if (!id) { setHistory(false); setTab('methods'); }
    top.current?.scrollIntoView({ block: 'start' });
  }
  const preview = <MethodPreview key={selected ?? 'new'} row={row} recipe={rule} active={active}/>;
  const opening = !rows.length && !editing;
  const newMethod = <button data-testid="method-new" className={opening ? 'td-primary' : 'td-outline'}
    disabled={busy || error} onClick={() => choose(null)}>
    <Plus size={16}/>{t('learning.fresh')}
  </button>;
  const controls = <div className="td-run-toolbar">
    <button data-testid="method-rollout" disabled={!!editing} onClick={() => go('rollout')}>
      <BookOpenCheck size={15}/>{t('navigation.rollout')}</button>
    {row && <button data-testid="method-history" aria-pressed={history} onClick={() => {
      setHistory(!history); search(''); setFilter(''); list.current?.scrollIntoView({ block: 'nearest' });
    }}><History size={15}/>{t('learning.history')}</button>}
    {!opening && newMethod}
  </div>;
  return <div className="lm" data-testid="desktop-methods" ref={top} aria-busy={busy}>
    {toolbar ? createPortal(controls, toolbar) : controls}
    <nav className="lm-tabs">{['methods', 'routing', 'strategy'].map(key =>
      <button key={key} aria-pressed={key === tab} onClick={() => setTab(key)}>{t('learning.' + key)}</button>)}
      <span className="td-flex"/><small><LockKeyhole size={14}/>{t('learning.privacy')}</small>
    </nav>
    {tab !== 'methods' && <p className="lm-hint">{t(tab === 'routing' ? 'learning.routeHelp' : 'learning.strategyHelp')}</p>}
    {opening && (busy || error
      ? <WorkspaceStatus error={error ? t('learning.error') : undefined} retry={() => void run({ action: 'list' })}/>
      : <StartCard kind="methods">
        {newMethod}<SampleLink/>
        <button className="td-link" data-testid="method-refresh" onClick={() => void run({ action: 'list' })}>
          <RefreshCw size={15}/>{t('learning.refresh')}
        </button>
      </StartCard>)}
    {rule && <section className="lm-box lm-rule" data-testid="method-card">
      <header><Sparkles size={20} className="td-gem"/><h2>{t('learning.' + (rule.target === 'revenue' ? 'revenueTitle' : rule.trigger))}</h2>
        <span className="lm-status" data-testid="method-state">{t('learning.' + (editing ? 'draft' : row?.state))}</span>
        <div className="td-flex"/>
        {!editing && active && <button aria-label={t('learning.edit')} className="td-icon" data-testid="method-edit"
          onClick={() => { setPending(undefined); setTab('methods'); edit({ ...rule }); }}><PencilLine size={16}/></button>}
      </header>
      <div className="lm-meta">
        {origin && <button className="td-link" data-testid="method-source" title={origin.reportId}
          onClick={() => open(origin.symbol, 'research', origin.reportId)}>{origin.symbol} ↗</button>}
        <span>{t('learning.' + (origin?.kind ?? 'manual'))}</span>
        {row && <><b data-testid="method-version">v{row.version}</b>
          {row.parent && <button className="td-link" onClick={() => choose(row.parent!)}>{t('learning.parent')} v{row.version - 1}</button>}
          <time>{new Date(row.createdAt).toLocaleString(i18n.language)}</time></>}
      </div>
      <div className="lm-fields">
        {fields.map(([field, Icon, options]) => {
          if (!editing && (tab === 'routing' && field === 'target' || tab === 'strategy' && field !== 'target')) return null;
          return <label key={field}><Icon size={17}/><b>{t('learning.' + field)}</b>
            {editing ? <select data-testid={'method-' + field} value={editing[field]}
              onChange={e => edit({ ...editing, [field]: e.target.value })}>
              {options.map(key => <option key={key} value={key}>{t('learning.' + field + '_' + key)}</option>)}
            </select> : <span>{t('learning.' + field + '_' + rule[field])}</span>}</label>;
        })}
        <div><ShieldCheck size={17}/><b>{t('learning.weak')}</b><span>{t('learning.defer')}</span></div>
      </div>
      {editing && error && <p role="alert" className="mt-2 text-xs text-destructive">{t('learning.error')}</p>}
      <footer><small><Globe2 size={15}/>{t('learning.scope')}</small><div className="td-flex"/>
        {editing ? <>
          <button className="td-outline" onClick={() => {
            setError(false); edit(undefined); if (!row) select(rows[0]?.id ?? null);
          }}>{t('learning.cancel')}</button>
          <button className="td-primary" data-testid="method-save" disabled={busy} onClick={() =>
            void run({ action: 'save', recipe: editing, ...(row && { parent: row.id }) })}>{t('learning.save')}</button>
        </> : <>
          <button className="td-outline" disabled={!active || busy} data-testid="method-trial"
            onClick={() => go('methodTrial')}>{t('navigation.methodTrial')}</button>
          <button className="td-primary" disabled={!active || busy} data-testid="method-lab"
            onClick={() => go('lab')}>{t('lab.link')}<ArrowRight size={15}/></button>
        </>}
      </footer>
    </section>}
    {!!rows.length && <section className="lm-box lm-list" ref={list}>
      <header><h2>{t(history ? 'learning.historyFor' : 'learning.inventory')}</h2><small>{visible.length}</small>
        <div className="td-flex"/>
        <select aria-label={t('learning.all')} value={filter} onChange={e => setFilter(e.target.value)}>
          {['', 'draft', 'approved', 'superseded', 'archived', 'expired'].map(s => <option key={s} value={s}>{t('learning.' + (s || 'all'))}</option>)}
        </select>
        <label><Search size={15}/><input type="search" data-testid="method-search" aria-label={t('learning.search')}
          placeholder={t('learning.search')} value={query} onChange={e => search(e.target.value)}/></label>
        <button className="td-icon" aria-label={t('learning.refresh')} data-testid="method-refresh" disabled={busy || !!editing}
          onClick={() => void run({ action: 'list' })}><RefreshCw size={15}/></button>
      </header>
      {!visible.length && !busy && !error && <div className="ws-filter">
        <p role="status">{t('workspaceStart.methodsNone')}</p>
        <button className="td-outline" onClick={() => { search(''); setFilter(''); setHistory(false); }}>
          {t('workspaceStart.reset')}
        </button>
      </div>}
      {visible.map(r => <button className="lm-row" key={r.id} data-testid="method-row" disabled={busy}
        aria-pressed={r.id === selected} onClick={() => choose(r.id)}>
        <BookOpenCheck size={32}/><b>{t('learning.' + (r.recipe.target === 'revenue' ? 'revenueTitle' : r.recipe.trigger))}</b>
        <span>{r.origin?.symbol ?? t('learning.manual')}</span><small>v{r.version}</small>
        <span>{t('learning.' + r.state)}</span><ChevronRight size={15}/>
      </button>)}
    </section>}
    <div className="lm-admin"><button className="td-link" onClick={() => go('skills')}>{t('navigation.viewSkills')}</button>
      <div className="td-flex"/>
      {row && !editing && (pending ? <><span>{t('learning.confirm', { action: t('learning.' + pending) })}</span>
        <button className="td-outline" onClick={() => setPending(undefined)}>{t('learning.cancel')}</button>
        <button data-testid="method-confirm" className="td-outline" disabled={busy} onClick={() =>
          void run({ action: pending, id: row.id })}>{t('learning.' + pending)}</button></>
        : (['archive', 'revoke', 'delete'] as const).map(action => (active || action === 'delete') &&
          <button key={action} disabled={busy} data-testid={'method-' + action} onClick={() => setPending(action)}>
            {t('learning.' + action)}</button>))}
    </div>
    {aside ? createPortal(preview, aside) : opening ?
      <details className="ws-inline-assistant">
        <summary><Sparkles className="td-gem" size={19}/>{t('learning.help')}<ChevronRight size={17}/></summary>
        {preview}
      </details> : preview}
  </div>;
}
