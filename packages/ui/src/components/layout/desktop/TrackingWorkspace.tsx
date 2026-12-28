import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSetAtom } from 'jotai';
import { ArrowRight, ArrowUp, Bell, CheckSquare, FileSearch, Pencil, Play, Sparkle } from 'lucide-react';
import type { DisclosureEvent, DisclosurePoint, Judgment, TrackingCommand, TrackingSpec, TrackingTrial } from '@finagent/core';
import { openTrackingAtom, selectDesktopSymbolAtom, trackingRouteAtom, workspaceRefreshAtom, type TrackingRoute } from '../../../atoms';
import { useFinagentClient } from '../../../client';
import { Dialog } from '../../primitives/Dialog';
import { FilingViewer } from '../../filings/FilingViewer';
import { rememberGraphNode } from './ReportWorkspace';
import { usePair, useReviewText } from './ReviewWorkspace';
import type { DesktopIndex } from './useDesktopData';

function useCopy() {
  const { t, ...rest } = useReviewText();
  return { t, ...rest, tx: (key: string) => t('tracking.'+key) };
}

export function TrackingInbox({ index, reportId }: { index: DesktopIndex; reportId?: string }) {
  const { tx, date } = useCopy();
  const open = useSetAtom(openTrackingAtom);
  const rules = index.tracking?.rules.filter(r => !reportId || r.reportId === reportId);
  if (!rules?.length) return null;
  return <section className="td-card rv-queue ft-inbox"><h2><Bell size={18}/>{tx('rules')}</h2>
    {index.tracking?.events.filter(e => !reportId || e.reportId === reportId).slice().reverse().map(e =>
      <button key={e.id} data-testid="tracking-notice" onClick={() => open({ symbol: e.symbol, reportId: e.reportId, eventId: e.id })}>
        {e.symbol} · {tx(e.field)} · {date(e.at)} <span>{tx(e.decision ? 'reviewed' : e.next ? 'notice' : 'unavailable')}</span><ArrowRight size={15}/>
      </button>)}
    {rules.map(r => <button data-testid="tracking-rule" key={r.id}
      onClick={() => open({ symbol: r.symbol, reportId: r.reportId, ruleId: r.id, key: r.key })}>
      {r.symbol} · {tx(r.field)} · {tx(r.cadence)}<span>{tx(r.unavailable ? 'unavailable' : r.state)}</span><ArrowRight size={15}/>
    </button>)}
  </section>;
}

type Props = { route: TrackingRoute; aside: HTMLDivElement | null; name?: string; index: DesktopIndex };
export function TrackingWorkspace(props: Props) {
  const { route, index } = props;
  const { t, tx } = useCopy();
  const { pair, failed, reload } = usePair(route.reportId);
  const back = useSetAtom(trackingRouteAtom);
  const event = index.tracking?.events.find(e => e.id === route.eventId && e.reportId === route.reportId && e.symbol === route.symbol);
  const rows = pair?.current.rows.filter(r => r.topic || r.key === 'field:合同负债');
  if (failed || pair?.current.blocked || (pair && (!rows?.length || pair.current.symbol !== route.symbol)) ||
    (route.eventId && !event && index.tracking)) return <div className="td-content ft">
      <p role="alert">{tx('unavailable')}</p><button className="td-link" onClick={reload}>{t('common.retry')}</button>
      <button onClick={() => back(null)}>{t('decisions.back')}</button></div>;
  if (!pair || !rows || !index.tracking) return <div role="status" className="td-content ft">
    {index.incomplete ? tx('error') : t('navigation.pending')}<button onClick={() => back(null)}>{t('decisions.back')}</button></div>;
  if (event) return <Signal {...props} event={event} row={rows.find(r => r.key === event.key)!}/>;
  return <Editor {...props} rows={rows}/>;
}

function useCommand() {
  const { research } = useFinagentClient();
  const refresh = useSetAtom(workspaceRefreshAtom);
  const [busy, working] = useState(false);
  const [status, tell] = useState('');
  async function run(input: TrackingCommand) {
    if (!research?.tracking || busy) return;
    working(true);
    tell('');
    try {
      const res = await research.tracking(input);
      if (!res.ok) throw Error();
      if (input.action !== 'trial' && input.action !== 'parse') {
        refresh(n => n+1);
        tell('saved');
      }
      return res.data;
    } catch { tell('error'); }
    finally { working(false); }
  }
  return { run, busy, status, tell };
}

function Editor({ index, route, name, aside, rows }: Props & { rows: Judgment[] }) {
  const { t, tr, tx, label, date } = useCopy();
  const { run, busy, status, tell } = useCommand();
  const { research } = useFinagentClient();
  const open = useSetAtom(openTrackingAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const back = useSetAtom(trackingRouteAtom);
  const key = rows.find(r => r.key === route.key)?.key ?? rows[0]!.key;
  const [id, setId] = useState(route.ruleId === 'new' ? undefined : route.ruleId ?? index.tracking?.rules.find(r => r.reportId === route.reportId &&
    r.key === key && r.state !== 'cancelled' && r.state !== 'expired')?.id);
  const rule = index.tracking?.rules.find(r => r.id === id);
  const [spec, set] = useState<TrackingSpec>(() => ({
    reportId: route.reportId, key: rule?.key ?? key, field: rule?.field ?? (key === 'terms' ? 'advance' : 'balance'),
    direction: rule?.direction ?? 'changed', threshold: rule?.threshold ?? 0, days: rule?.days ?? 90,
    scope: rule?.scope ?? 'local', desktop: rule?.desktop ?? false, cadence: rule?.cadence ?? 'arrival',
  }));
  const [editing, edit] = useState(false);
  const [cancelling, cancel] = useState(false);
  const [text, write] = useState('');
  const [trial, show] = useState<TrackingTrial[]>([]);
  const row = rows.find(r => r.key === spec.key)!;
  const closed = rule?.state === 'cancelled' || rule?.state === 'expired';
  const unit = tx(spec.field === 'balance' ? 'amount' : spec.field === 'deadline' ? 'daysUnit' : 'points');
  const deltaUnit = spec.field === 'balance' ? '%' : unit;
  const valueUnit = spec.field === 'method' ? '' : spec.field === 'advance' ? '%' : unit;
  const action = rule?.state === 'active' ? 'pause' : 'resume';
  const [attempt, rerun] = useState(0);
  const [failed, fail] = useState(false);
  const { threshold } = spec;
  const invalid = !(threshold >= 0 && threshold <= 10000 && Number(threshold.toFixed(2)) === threshold);
  useEffect(() => {
    let current = true;
    show([]);
    fail(false);
    if (invalid) return;
    research?.tracking?.({ action: 'trial', spec }).then(res => {
      if (!res.ok || !res.data.trial?.length) throw Error();
      if (current) show(res.data.trial);
    }).catch(() => { if (current) fail(true); });
    return () => { current = false; };
  }, [attempt, spec, invalid, research]);
  function patch(p: Partial<TrackingSpec>) { set(old => ({ ...old, ...p })); tell(''); }
  async function parse() {
    const result = await run({ action: 'parse', text });
    if (!result?.parsed || (result.parsed.field !== 'balance' && !rows.some(r => r.key === 'terms'))) return tell('unsupported');
    patch({ ...result.parsed, key: result.parsed.field === 'balance' ? spec.key : 'terms' });
    edit(true);
  }
  async function save(action: 'activate' | 'draft') {
    const result = await run({ action, spec, id });
    const saved = result?.rules.find(r => r.reportId === spec.reportId && r.key === spec.key && r.field === spec.field &&
      r.state === (action === 'activate' ? 'active' : 'draft'));
    if (saved) { setId(saved.id); edit(false); }
  }
  function option(k: 'field' | 'direction' | 'cadence' | 'scope', options: string[]) {
    return <select aria-label={tx(k === 'field' ? 'label' : k === 'cadence' ? 'schedule' : k)} value={spec[k]} data-testid={'track-'+k}
      onChange={e => patch({ [k]: e.target.value,
        ...(e.target.value === 'method' && { threshold: 0, direction: 'changed' as const }) })}>{options.map(o => <option value={o} key={o}>{tx(o)}</option>)}</select>;
  }
  const preview = trial[0];
  const right = <section className="rv-aside ft-aside">
    <h3><Sparkle className="td-gem" size={20}/>{tr('assistant')}</h3>
    <div className="rv-context">{tx('note')}</div><p>{tx('limits')}</p>
    {preview && <div className="rv-card ft-preview">
      <h3><Bell size={17}/>{tx('preview')} <small>{tx('simulation')}</small></h3>
      <strong>{route.symbol} · {tx(spec.field)}</strong>
      <b>{preview.from}{valueUnit} → {preview.to}{valueUnit}</b>
      <p>{tx(preview.result)}</p>
      <button className="td-link" onClick={() => { rememberGraphNode(route.reportId, row.key); select(route.symbol,'graph',route.reportId); }}>{tx('review')}<ArrowRight size={15}/></button>
    </div>}
    <p>{tx('policy')}</p><p>{tx('delivery')}</p>
    {!closed && <form onSubmit={e => { e.preventDefault(); parse(); }}><strong>@ {label(row)}</strong>
      <input data-testid="track-language" maxLength={600} value={text} onChange={e => write(e.target.value)}
        placeholder={tx('describe')} aria-label={tx('describe')}/>
      <button className="td-primary" data-testid="track-parse" disabled={busy || !text.trim()} aria-label={tx('parse')}><ArrowUp size={16}/></button></form>}
  </section>;
  return <div className="td-content rv ft" data-testid="tracking-editor">
    <header><div><h1>{tx(spec.field)} · {tx('watch')}</h1>
      <p>{name} {route.symbol}　·　{label(row)} · {route.reportId.slice(-6)}　<small data-testid="track-state">{tx(rule?.state ?? 'draft')}</small>
        {rule && rule.state !== 'draft' && '　'+tx('end')+' '+date(rule.expires)}</p></div>
      <button className="td-link" onClick={() => back(null)}>{tx('rules')}</button></header>
    <section className="ft-banner"><Bell size={21}/><div><strong>{tx('summary')}</strong>
      <p>{tx(spec.field)} · {tx(spec.direction)} {spec.threshold > 0 && '≥ '+spec.threshold+deltaUnit} · {tx(spec.scope)}</p></div>
      {!closed && <button className="td-outline" data-testid="track-edit" onClick={() => edit(!editing)}>
        <Pencil size={14}/>{tx(editing ? 'confirm' : 'edit')}</button>}</section>
    {editing && !closed && <div className="rv-actions ft-conditions">
      <select data-testid="track-key" aria-label={tx('review')} value={spec.key} onChange={e => patch({ key: e.target.value,
        field: e.target.value === 'terms' ? 'advance' : 'balance' })}>{rows.map(r => <option key={r.key} value={r.key}>{label(r)}</option>)}</select>
      {option('field', spec.key === 'terms' ? ['advance','deadline','method','balance'] : ['balance'])}
      {spec.field !== 'method' && <>{option('direction',['changed','up','down'])}
      <label>{tx('threshold')} <input data-testid="track-threshold" type="number" min={0} max={10000} step={0.01}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? 'track-threshold-hint' : undefined}
        value={Number.isNaN(threshold) ? '' : threshold}
        onChange={e => patch({ threshold: e.target.value ? Number(e.target.value) : NaN })}/>{deltaUnit}</label></>}
      {option('scope',['local','authorized'])}
    </div>}
    {invalid && <p className="ft-error" id="track-threshold-hint" role="alert">{tx('thresholdInvalid')}</p>}
    <div className="td-row"><h2>{tx('flow')}</h2>{option('cadence',['arrival','day','week'])}</div>
    <div className="ft-steps">{[FileSearch, CheckSquare, Bell].map((Icon,i) => <React.Fragment key={i}>
      {!!i && <ArrowRight size={17}/>}<article><strong><Icon size={19}/>{tx(['check','compare','ask'][i]!)}</strong>
        <p>{tx(['find','unique','keep'][i]!)}</p></article></React.Fragment>)}</div>
    <div className="td-row"><h2>{tx('try')}　<small>{tx('simulation')}</small></h2>
      <button className="td-link" disabled={invalid} onClick={() => rerun(n => n+1)} data-testid="track-trial"><Play size={15}/>{tx('trial')}</button></div>
    {failed && <p className="ft-error" role="alert">{tx('trialFailed')}</p>}
    {!!trial.length && <><div className="ft-trials">{trial.map((item,i) => <div key={i} data-testid="track-sample">
      <span>{tx(['sample','copy','other'][i]!)}</span>
      <span>{i ? tx(i === 1 ? 'copied' : 'unrelatedText') : tx(spec.field)+'　'+item.from+valueUnit+' → '+item.to+valueUnit}</span>
      <b data-kind={item.result}>{tx(item.result)}</b></div>)}</div>
    <p>{tx('isolated')}</p></>}
    {aside ? createPortal(right, aside) : right}
    <TrackingInbox index={index} reportId={route.reportId}/>
    <div className="rv-actions">
      <button className="td-link" data-testid="track-scan" disabled={busy} onClick={() => run({ action: 'scan' })}>{tx('scan')}</button>
      {rule && !closed && rule.state !== 'draft' && <button data-testid="track-pause" className="td-link" disabled={busy}
        onClick={() => run({ action, id: rule.id })}>{tx(action)}</button>}
      {rule && !closed && <button className="td-link" data-testid="track-cancel" disabled={busy} onClick={() => cancelling
        ? run({ action: 'cancel', id: rule.id }) : cancel(true)}>{tx(cancelling ? 'cancelAsk' : 'cancel')}</button>}
      {rule && <button className="td-link" onClick={() => open({ symbol: route.symbol, reportId: route.reportId, key: 'new', ruleId: 'new' })}>{tx('create')}</button>}
    </div>
    {rule?.unavailable && <p role="alert">{tx('unavailable')}</p>}
    <footer>{!closed && <>
      <select aria-label={tx('end')} value={spec.days} data-testid="track-days" onChange={e => patch({ days: Number(e.target.value) })}>
        {[...new Set([30,90,180,365,spec.days])].sort((a,b) => a-b).map(days => <option key={days} value={days}>{t('tracking.days',{days})}</option>)}</select>
      <label><input data-testid="track-desktop" type="checkbox" checked={spec.desktop}
        onChange={e => patch({ desktop: e.target.checked })}/> {tx('desktop')}</label></>}
      {status && <b data-testid="track-status" role="status">{tx(status)}</b>}
      {!closed && (!rule || rule.state === 'draft') && <button className="td-outline" disabled={busy || invalid} data-testid="track-draft"
        onClick={() => save('draft')}>{tx('draftSave')}</button>}
      {!closed && <button className="td-primary" disabled={busy || !trial.length} data-testid="track-activate"
        onClick={() => save('activate')}>{tx(!rule || rule.state === 'draft' ? 'activate' : 'apply')}</button>}
    </footer>
  </div>;
}

function Signal({ route, name, event, row, aside }: Props & { event: DisclosureEvent; row: Judgment }) {
  const { tx, tr, label, describe, date, t } = useCopy();
  const select = useSetAtom(selectDesktopSymbolAtom);
  const back = useSetAtom(trackingRouteAtom);
  const { run, busy, status } = useCommand();
  const [point, inspect] = useState<DisclosurePoint>();
  const [reason, explain] = useState('');
  const [edit, change] = useState(false);
  const [text, write] = useState('');
  const decision = event.decision;
  const right = <section className="rv-aside"><h3><Sparkle className="td-gem" size={20}/>{tr('assistant')}</h3>
    <div className="rv-context">{route.symbol} · {label(row)}</div>
    <p>{tx('gap')}</p><strong>{describe(row)}</strong><p>{tx('keep')}</p>
    {row.topic && <p>{t('judgment.'+(row.key === 'terms' ? 'askTerms' : 'askDemand'))}</p>}
    <button className="td-link" data-testid="notice-graph" onClick={() => { rememberGraphNode(route.reportId, row.key); select(route.symbol,'graph',route.reportId); }}>{t('navigation.graph')}</button>
    <button className="td-link" onClick={() => select(route.symbol,'research',route.reportId)}>{tr('open')}</button>
  </section>;
  return <div className="td-content rv ft" data-testid="tracking-event" data-key={event.key}>
    <header><h1>{name || route.symbol} · {tx(event.field)} <small>{tx(decision ? 'reviewed' : 'notice')}</small></h1>
      <button className="td-link" onClick={() => back(null)}>{tr('back')}</button></header>
    <p>{route.symbol} · {label(row)} · {route.reportId.slice(-6)}　{date(event.at)} · {tx(event.delivery)}</p>
    {!event.next || !event.previous ? <p role="alert">{tx('unavailable')}</p> : <>
      <article className="rv-card" data-active="true">
        <h2 className="rv-head">{label(row)}</h2>
        {[event.previous, event.next].map((p,i) => <div key={i} className={i ? 'rv-new' : 'rv-old'}>
          {tx(i ? 'after' : 'before')} · {p.period || p.published}　<strong>{p.value} {p.unit}</strong>
          <button className="td-link" data-testid="notice-source" onClick={() => inspect(p)}>{tr('original')} · p.{p.page}</button></div>)}
        <p>{describe(row)}</p>
        <div className="rv-edit">{decision ? <p data-testid="notice-signed">{tx('reviewed')} · v{decision.version} ·
          {tr(decision.choice)}　{decision.text}　{decision.reason}</p> : <>
          <div>{[false,true].map(v => <button key={String(v)} className={edit === v ? 'td-primary' : 'td-outline'}
            aria-pressed={edit === v} onClick={() => change(v)}>{tr(v ? 'edit' : 'keep')}</button>)}</div>
          {edit && <textarea maxLength={2000} placeholder={tx('editText')} value={text} onChange={e => write(e.target.value)}/>}
          <input data-testid="notice-reason" aria-label={tx('reason')} maxLength={1000} placeholder={tx('reason')}
            value={reason} onChange={e => explain(e.target.value)}/>
        </>}</div>
      </article>
      {!decision && <div className="rv-actions"><button className="td-outline" onClick={() => back(null)}>{tr('later')}</button>
        <button className="td-primary" data-testid="notice-save" disabled={busy || !reason.trim() || (edit && !text.trim())}
          onClick={() => run({ action: 'decide', id: event.id, reason, text: edit ? text : undefined })}>{tx('resolve')}</button>
        {status && <span role="status">{tx(status)}</span>}</div>}
      {point && <Dialog open className="ta-dialog" onClose={() => inspect(undefined)}>
        <FilingViewer {...point.ref} inspect symbol={event.symbol} cutoffMs={event.at} close={() => inspect(undefined)}/>
      </Dialog>}
    </>}
    {aside ? createPortal(right, aside) : right}
  </div>;
}
