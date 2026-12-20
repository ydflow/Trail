import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { atom, useAtom, useSetAtom } from 'jotai';
import { ArrowUpRight, Check, Copy, ChevronRight, Eye, EyeOff, FileUp, ScanLine, Sparkles, Undo2 } from 'lucide-react';
import { isMainlandStockSymbol, type HoldingCommand, type HoldingLine, type HoldingValuation, type HoldingView } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { openReviewAtom, selectDesktopSymbolAtom } from '../../atoms';
import { SampleLink, StartCard } from '../layout/desktop/WorkspaceStart';
import { supplementAtom } from '../layout/desktop/NewResearch';
import { Sparkline } from '../layout/desktop/Sparkline';
import { type MarketProps, useMarketText } from './MarketSide';
import { percent } from './IntervalSummary';
import { Allocation, HoldingStress, tone, tones, useHoldingText, valueText, weight } from './HoldingStress';

const focusAtom=atom('');
// The host serializes requests behind quotes. Keep a local hide request in force
// across retries and navigation until an explicit reveal succeeds.
const hideAmountsAtom=atom(false);
function redacted(valuation?:HoldingValuation): HoldingValuation | undefined {
  if (!valuation) return;
  const { total, delta, rows, ...rest } = valuation;
  return { ...rest, rows: rows.map(({ name, quantity, price, value, ...row }) => row) };
}
function Basis({v}:{v:HoldingValuation}) {
  const tr=useHoldingText();
  const currencies=[...new Set(v.rows.map(r=>r.currency+' × '+(r.fx??'—')))];
  return <div className="mh-basis">
    <small>{tr(v.source)} · {v.at.replaceAll('T',' ')||'—'} {v.fetchedOnly&&tr('fetch')} · {tr('base')} · {tr('fx')} {currencies.join(' / ')}</small>
    {v.impliedZeroCash && <small>{tr('noCash')}</small>}
    {v.issue && <p role="alert" data-testid="holding-blocked">{tr(v.issue)} · {tr('blocked')}</p>}
  </div>;
}
function ImportHelp() {
  const { t } = useTranslation();
  const header = t('holdings.sample').split(',');
  const [status, setStatus] = useState<'copyHeader' | 'copied' | 'copyFailed'>('copyHeader');
  async function copy() {
    try {
      await navigator.clipboard.writeText(header.join('\t'));
      setStatus('copied');
    } catch { setStatus('copyFailed'); }
  }
  return <div className="ws-import">
    <div className="td-row">
      <h3>{t('workspaceStart.headerTitle')}</h3>
      <button className="td-link" data-testid="holding-copy" onClick={copy}>
        {status === 'copied' ? <Check size={16}/> : <Copy size={16}/>}
        <span aria-live="polite">{t(status === 'copied' ? 'workspaceStart.copied' : 'workspaceStart.copyHeader')}</span>
      </button>
    </div>
    <p>{t('workspaceStart.headerHelp')}</p>
    <div className="ws-fields">{header.map(field => <span key={field}>{field}</span>)}</div>
    {status === 'copyFailed' && <p role="alert">{t('workspaceStart.copyFailed')}</p>}
    <Format/>
  </div>;
}

function Format() {
  const tr=useHoldingText();
  return <details className="mh-format"><summary>{tr('format')}</summary>
    <p>{tr('help')}</p><code>{tr('sample')}</code><p>{tr('fxHelp')}</p>
  </details>;
}
function Preview({view,v,send,busy}:{view:HoldingView;v:HoldingValuation;send:(c:HoldingCommand)=>void;busy:boolean}) {
  const tr=useHoldingText();
  return <section className="mk-card" data-testid="holding-preview">
    <h2>{tr('preview')}</h2>
    <small>{tr('fields')} · {view.fields?.map(tr).join(' / ')} · {tr('dedup')} {view.duplicates}</small>
    <Basis v={v}/>
    <div className="mk-scroll"><table><thead><tr>
      <th>{tr('symbol')}</th><th>{tr('currency')}</th><th>{tr('fx')}</th>
      {!view.hidden && <><th>{tr('quantity')}</th><th>{tr('price')}</th><th>{tr('value')} CNY</th></>}
      <th>{tr('weight')}</th></tr></thead>
      <tbody>{v.rows.map(r=><tr key={r.symbol+r.currency}>
        <td>{r.symbol} {r.name} {r.issue&&<em className="mk-warning">{tr(r.issue)}</em>}</td><td>{r.currency}</td><td>{r.fx??'—'}</td>
        {!view.hidden && <><td>{r.quantity}</td><td>{r.symbol==='CASH'?'—':r.price??'—'}</td><td>{valueText(r.value)}</td></>}
        <td>{weight(r.weight)}</td>
      </tr>)}</tbody></table></div>
    <p>{tr('local')}</p>
    <div className="td-actions">
      <button className="td-primary" data-testid="holding-confirm" disabled={busy} onClick={()=>send({action:'confirm'})}>{tr('confirm')}</button>
      <button className="td-outline" data-testid="holding-cancel" disabled={busy} onClick={()=>send({action:'cancel'})}>{tr('cancel')}</button>
    </div>
  </section>;
}

export function HoldingsDesk({aside,toolbar,index,names,series}:MarketProps) {
  const tr=useHoldingText(), m=useMarketText();
  const market=useFinagentClient().market;
  const [snapshot,update]=useState<HoldingView>();
  const [hideAmounts,hide]=useAtom(hideAmountsAtom);
  const view=useMemo(()=>snapshot && (hideAmounts || snapshot.hidden) ? {
    ...snapshot, hidden:true, current:redacted(snapshot.current), preview:redacted(snapshot.preview),
  } : snapshot,[snapshot,hideAmounts]);
  const [focus,choose]=useAtom(focusAtom);
  const [busy,wait]=useState(false);
  const [error,warn]=useState('');
  const [consent,ask]=useState(false);
  const serial=useRef(0);
  const select=useSetAtom(selectDesktopSymbolAtom);
  const review=useSetAtom(openReviewAtom);
  const start=useSetAtom(supplementAtom);
  const send=useCallback(async (command:HoldingCommand)=>{
    const token=++serial.current;
    if(command.action==='privacy' && command.hidden) hide(true);
    wait(true);warn('');ask(false);
    const reply=await market.holdings?.(command).catch(()=>null);
    if(token!==serial.current) return;
    if(reply?.ok) {
      update(reply.data);
      if(command.action==='privacy' && !command.hidden && !reply.data.hidden) hide(false);
    } else warn('storage');
    wait(false);
  },[market,hide]);
  useEffect(()=>{void send({action:'read'});return ()=>{serial.current++;};},[send]);
  const v=view?.current;
  useEffect(()=>{
    if(busy || v?.source!=='quotes' || v.issue || view?.preview) return;
    const handle=setTimeout(()=>void send({action:'read'}),30000);
    return ()=>clearTimeout(handle);
  },[view,v,busy,send]);
  const stocks=v?.rows.filter(r=>r.symbol!=='CASH')??[];
  const first=stocks[0];
  const active=stocks.find(r=>r.symbol===focus)??first;
  const visible=view && !view.hidden;
  const name=(r:HoldingLine)=>names[r.symbol]||r.name||r.symbol;
  function destination(symbol:string) {
    const records=index.archive?.filter(r=>r.symbol===symbol&&!r.unavailable)
      .sort((a,b)=>b.generatedAt-a.generatedAt)??[];
    const todo=records.map(r=>({id:r.id,pending:Math.max(0,r.pending-(index.tracking?.events.filter(e=>e.reportId===r.id&&e.next&&!e.decision).length??0))}))
      .find(r=>r.pending);
    return {todo,report:records[0]?.id};
  }
  const target=stocks.map(r=>({symbol:r.symbol,...destination(r.symbol)})).find(r=>r.todo);
  const latest=first && destination(first.symbol).report;
  const pick=<button className={v ? undefined : 'td-primary'} data-testid="holding-pick" disabled={busy} onClick={()=>send({action:'pick'})}><FileUp size={16}/>{tr('pick')}</button>;
  return <div className="mk mh" data-testid="portfolio-view" data-hidden={view?.hidden??true} data-source={v?.source}>
    {toolbar && createPortal(<div className="td-run-toolbar">
      <span>{tr('readOnly')}</span>
      {v && view && !view.preview && pick}
      {view && (v || view.preview) && <button data-testid="holding-privacy" onClick={()=>send({action:'privacy',hidden:!view.hidden})}>
        {visible?<EyeOff size={16}/>:<Eye size={16}/>}{tr(visible?'private':'reveal')}</button>}
    </div>,toolbar)}
    {(error||view?.notice) && <div role="status" data-testid="holding-notice">
      {error==='occupied'?m('occupied'):tr(error||view!.notice!)} {error==='storage'&&<button className="td-link" onClick={()=>send({action:'read'})}>{m('retry')}</button>}
    </div>}
    {view?.preview ? <Preview view={view} v={view.preview} busy={busy} send={send}/> :
    view && !v ? <StartCard kind="portfolio" footer={<ImportHelp/>}>
      {pick}
      <button className="td-outline" data-testid="holding-account" disabled={busy} onClick={()=>send({action:'account'})}>{tr('load')}</button>
      <SampleLink/>
    </StartCard> : v && view ? <>
      {!v.issue && v.cashWeight!=null && <div className="mk-twins">
        <Allocation stocks={stocks} active={active?.symbol} name={name} choose={choose} cash={v.cashWeight}/>
        <section className="mk-card mh-observe">
          <h2 className="td-actions"><Sparkles className="td-gem" size={20}/>{tr('summary')}</h2>
          {first ? <><h3>{tr('top')} {Math.min(3,stocks.length)} {tr('topTail')} <strong data-testid="holding-top">{weight(v.top)}</strong></h3>
          <p>{name(first)} {tr('largest')} · {weight(first.weight)}
          {target?.todo && <><br/>{names[target.symbol]||target.symbol} · {tr('pending')} {target.todo.pending}</>}</p>
          {latest && <button className="td-link" data-testid="holding-report" onClick={()=>select(first.symbol,'research',latest)}>
            {name(first)} · {tr('report')}<ArrowUpRight size={15}/></button>}
          <div className="td-actions">
            <button className="td-outline" onClick={()=>document.querySelector<HTMLElement>('[data-testid=holding-shock]')?.focus()}><ScanLine size={15}/>{tr('stress')}</button>
            {target?.todo && <button className="td-outline" onClick={()=>review({symbol:target.symbol,reportId:target.todo!.id})}>
              {tr('review')}<ChevronRight size={16}/></button>}
          </div></>:<h3>{tr('cash')} 100%</h3>}
        </section>
      </div>}
      <section className="mk-card">
        <div className="td-row"><h2>{tr('detail')} <small>{stocks.length} {tr('symbol')}</small></h2>
          {v.total!=null&&<strong data-testid="holding-total">{tr('total')} CNY {valueText(v.total)}</strong>}
          <small>{tr(v.source)} · {v.at.replaceAll('T',' ')||'—'} {v.fetchedOnly && tr('fetch')}</small>
        </div>
        <div className="mk-scroll"><table data-testid="holding-table"><thead><tr>
          <th>{tr('symbol')}</th><th>{tr('trend')}</th><th>{tr(v.source==='manual'?'snapshotChange':'change')}</th>
          {visible&&<><th>{tr('quantity')}</th><th>{tr(v.source==='quotes'?'current':'price')}</th><th>{tr('value')} CNY</th></>}
          <th>{tr('weight')} ↓</th><th>{tr('pending')}</th><th>{tr('research')}</th>
        </tr></thead><tbody>{stocks.map((r,i)=>{
          const {todo,report}=destination(r.symbol);
          const mainland=isMainlandStockSymbol(r.symbol);
          const closes=series[r.symbol];
          return <tr key={r.symbol}>
            <td><button className="mh-stock" disabled={!mainland} onClick={()=>select(r.symbol)}>
              <i style={{background:tones[i%tones.length]}}/><strong>{name(r)}</strong><small>{name(r)!==r.symbol && r.symbol+' · '}{r.currency}</small></button></td>
            <td className={closes?tone(closes.at(-1)!-closes[0]):''}>{closes?.length>1?<Sparkline closes={closes}/>:'—'}</td>
            <td className={tone(r.change)}>{r.issue?<span className="mk-warning">{tr(r.issue)}</span>:percent(r.change)}</td>
            {visible&&<><td>{r.quantity}</td><td>{r.price??'—'}</td><td>{valueText(r.value)}</td></>}
            <td><button className="mh-weight" disabled={!r.weight} onClick={()=>choose(r.symbol)}>
              <span><i style={{width:Math.min(100,(r.weight??0)/(first.weight||100)*100)+'%'}}/></span>{weight(r.weight)}</button></td>
            <td>{todo?<button className="mh-count" data-testid="holding-review" onClick={()=>review({symbol:r.symbol,reportId:todo.id})}>
              {todo.pending}</button>:index.archive?'—':'…'}</td>
            <td>{mainland?<button className="td-link" data-testid="holding-research" onClick={()=>{
              if(report) select(r.symbol,'research',report);
              else if(!start(r.symbol,r.symbol+' · '+m('reason'))) warn('occupied');
            }}>{report?tr('report'):m('start')}<ChevronRight size={14}/></button>:'—'}</td>
          </tr>;
        })}
        {visible && v.rows.filter(r=>r.symbol==='CASH').map(r=><tr key={r.currency}><td colSpan={3}>{tr('cash')} · {r.currency}</td>
          <td>{r.quantity}</td><td>—</td><td>{valueText(r.value)}</td><td colSpan={3}>{weight(r.weight)}</td></tr>)}
        </tbody></table></div>
        <Basis v={v}/>
        {!index.archive && !index.loading && <small>{tr('reviewGap')}</small>}
        <div className="td-actions">
          {view.undo&&<button className="td-link" data-testid="holding-undo" disabled={busy} onClick={()=>send({action:'undo'})}><Undo2 size={15}/>{tr('undo')}</button>}
          <button className="td-link" data-testid="holding-account" disabled={busy} onClick={()=>send({action:view.manual?'account':'manual'})}>
            {tr(view.manual?'load':'manual')}</button>
          {v.source==='quotes' && <button className="td-link" data-testid="holding-snapshot" disabled={busy} onClick={()=>send({action:'snapshot'})}>{tr('snapshot')}</button>}
          {stocks.length>0&&<button className="td-link" data-testid="holding-refresh" disabled={busy} onClick={()=>ask(!consent)}>{tr('refresh')}</button>}
        </div>
        {consent?<div className="td-actions"><small>{tr('refreshHelp')}</small>
          <button className="td-outline" data-testid="holding-reprice" disabled={busy} onClick={()=>send({action:'refresh'})}>{tr('refresh')}</button>
          <button onClick={()=>ask(false)}>{tr('cancel')}</button></div>:
          <small>{tr(v.source==='manual'?'closed':v.source==='quotes'?'refreshHelp':'noQuote')}</small>}
        <Format/>
      </section>
    </> : busy && <small>…</small>}
    <HoldingStress aside={aside} current={view?.preview?undefined:v} active={active} stocks={stocks} name={name} choose={choose} send={send}/>
  </div>;
}
