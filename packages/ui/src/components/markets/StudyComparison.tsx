import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { useAtom, useSetAtom } from 'jotai';
import { ArrowRight, BookOpenText, FolderPlus, Plus, X } from 'lucide-react';
import { isMainlandStockSymbol, studyFields, type StudyField, type StudyPoint, type StudyValue } from '@finagent/core';
import { desktopPageAtom, openTrackingAtom, selectDesktopSymbolAtom } from '../../atoms';
import { compareSymbolsAtom, withComparisonSymbols } from '../../atoms/compareAtoms';
import { normalizeListing } from '../layout/desktop/EntryTools';
import { usePair } from '../layout/desktop/ReviewWorkspace';
import { supplementAtom } from '../layout/desktop/NewResearch';
import { FilingManager } from '../filings/FilingManager';
import { FilingViewer } from '../filings/FilingViewer';
import { Dialog } from '../primitives/Dialog';
import { CompareWorkspace } from '../compare/CompareWorkspace';
import { MarketSide, type MarketProps, useMarketText } from './MarketSide';
import { end, palette, rate, spread, Trend } from './StudyCharts';
import { StudyDates, useStudy } from './StatementStudy';
import { comparisonsAtom, comparingAtom, prepend, screenAtom, validStudyCutoff } from './studyState';

function Track({symbol,reportId}: {symbol:string; reportId?:string}) {
  const { pair } = usePair(reportId);
  const track = useSetAtom(openTrackingAtom);
  const tr = useMarketText();
  return pair?.current.symbol===symbol && !pair.current.blocked &&
    pair.current.rows.some(row=>row.topic || row.key==='field:合同负债')
    ? <button className="td-link" data-testid="study-track" onClick={()=>track({symbol,reportId:pair.current.reportId})}>{tr('follow')}</button>
    : <small>{tr('need')}</small>;
}

export function ComparisonArchive() {
  const tr = useMarketText();
  const [list,save] = useAtom(comparisonsAtom);
  const change = useSetAtom(screenAtom);
  const pick = useSetAtom(compareSymbolsAtom);
  const setComparison = useSetAtom(comparingAtom);
  const navigate = useSetAtom(desktopPageAtom);
  return list.length ? <details className="mk-card mk-archive"><summary>{tr('archives')} · {list.length}</summary>
    {list.map((v,i)=><div className="td-row mk-divider" key={i}>
      <button data-testid="study-reopen" title={tr('restore')} onClick={()=>{
        change(s=>({...s,period:v.period,cutoff:v.cutoff})); pick(v.symbols);
        // Legacy fields can match a preset by coincidence. Show the saved pair explicitly.
        setComparison({tab:v.tab ?? 'custom',fields:v.fields}); navigate('compare');
      }}>{v.period} · {v.symbols.join(' / ')} · {v.fields.map(tr).join(' / ')} · {v.cutoff}</button>
      <button aria-label={tr('clear')} onClick={()=>save(list.filter(item=>item!==v))}><X size={15}/></button>
    </div>)}</details> : null;
}

export function StudyComparison({ aside, toolbar, watchlist, names, index }: MarketProps) {
  const tr = useMarketText();
  const { t } = useTranslation();
  const [files, manage] = useState(false);
  const [value,update] = useAtom(screenAtom);
  const [companies,pick] = useAtom(compareSymbolsAtom);
  const [{tab,fields},setComparison] = useAtom(comparingAtom);
  const [add,showAdd] = useState(false);
  const [input,write] = useState('');
  const [message,say] = useState('');
  const [original,inspect] = useState<{symbol:string; value:StudyValue}>();
  const [focus,choose] = useState<{symbol:string; point:StudyPoint}>();
  const [details,show] = useState(false);
  const save = useSetAtom(comparisonsAtom);
  const navigate = useSetAtom(desktopPageAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const entry = useSetAtom(supplementAtom);
  const { period,cutoff } = value;
  const symbols = companies.filter(isMainlandStockSymbol);
  const { rows,issue,cutoffMs,refresh,filings } = useStudy(symbols,period,cutoff);
  const cutoffValid = validStudyCutoff(period,cutoff);
  const foreign = companies.length!==symbols.length;
  const valuation = tab==='value'||foreign;
  const metricTab = valuation || tab==='policy' ? undefined : tab;
  const context = companies.join(' + ')+' · '+(valuation ? tr('value') :
    period+' / '+cutoff+' · '+(metricTab ? fields.map(tr).join(' / ') : tr('policy')));
  function change(symbol:string, insert:boolean) {
    if (!isMainlandStockSymbol(symbol) && insert) { say(tr('pick')); return; }
    if (insert && companies.includes(symbol)) { say(t('workspaceStart.compareAdded')); return; }
    pick(withComparisonSymbols(companies,symbol,insert));
    say('');showAdd(false);write('');choose(undefined);
  }
  function start(symbol:string) {
    if (!validStudyCutoff(period,cutoff)) return;
    const row = rows.find(r=>r.symbol===symbol);
    const refs = metricTab && row && fields.flatMap(k => {
      const cell = end(row)[k];
      return [cell.current,cell.previous].flatMap(v=>v?.ref ?? []);
    });
    if (!entry(symbol, context+' · '+tr('reason'), {
      // A date-only disclosure becomes visible at local end-of-day.
      cutoff: cutoffMs && cutoffMs < Date.parse(cutoff+'T23:59:59.999+08:00') ? undefined :
        new Date(Date.parse(cutoff+'T00:00Z')+86400000).toISOString().slice(0,16),
      filingRefs: refs?.length ? refs : undefined,
    })) say(tr('occupied'));
  }
  const subject = focus && rows.find(r=>r.symbol===focus.symbol)?.series.find(p=>p.period===focus.point.period);
  const actions = (symbol:string) => {
    const report = index.reports?.find(r=>r.symbol===symbol);
    return <div className="mk-divider" key={symbol}><b>{names[symbol]||symbol}</b>
      <div className="td-row"><button className="td-link" data-testid="study-start" disabled={!cutoffValid} onClick={()=>start(symbol)}>{tr('start')}</button>
        <Track symbol={symbol} reportId={report?.id}/></div></div>;
  };
  const choices = watchlist.filter(s=>isMainlandStockSymbol(s)&&!companies.includes(s));
  const hasTrend = rows.some(row=>row.series.some(point=>fields.some(field=>point[field].rate!=null)));
  const picker = <form className="ws-picker" onSubmit={e=>{e.preventDefault();change(normalizeListing(input),true);}}>
    <div className="td-actions">
      <input aria-label={tr('more')} value={input} placeholder={t('workspaceStart.compareInput')} onChange={e=>write(e.target.value)}/>
      <button className="td-primary" disabled={!input.trim()}><Plus size={15}/>{tr('more')}</button>
    </div>
    {!!choices.length && <div className="td-actions">
      <small>{t('workspaceStart.compareWatch')}</small>
      {choices.map(s=><button className="td-outline" data-testid="study-add-symbol" key={s} type="button"
        onClick={()=>change(s,true)}>{names[s]||s}</button>)}
    </div>}
  </form>;
  return <div className="mk mk-compare" data-testid="compare-workspace">
    {toolbar && createPortal(<div className="td-run-toolbar">
      <button data-testid="study-back" onClick={()=>navigate('discover')}>{tr('back')}</button>
      <button className="td-outline" data-testid="study-archive" disabled={!metricTab||!!issue||companies.length<2}
        onClick={()=>{if(!metricTab)return;save(list=>prepend(list,{tab:metricTab,period,cutoff,symbols,fields}));say(tr('saved'));}}><FolderPlus size={16}/>{tr('archive')}</button>
    </div>,toolbar)}
    {!companies.length ? <section className="ws-compare" data-testid="compare-start">
      <h1>{t('workspaceStart.compareTitle')}</h1>
      <p>{t('workspaceStart.compareHint')}</p>
      {picker}
      {message && <p role="status">{message}</p>}
      <button className="td-link" onClick={()=>navigate('discover')}>{t('workspaceStart.compareFind')}<ArrowRight size={15}/></button>
    </section> : <>
    <h1>{tr('title')}</h1>
    <div className="td-actions">{companies.map((s,i)=><div key={s} className="td-outline">
      <i style={{background:palette[i]}}/><button onClick={()=>select(s)}>{names[s]||s}</button>
      {names[s]&&<small>{s}</small>}<button aria-label={tr('clear')+s} onClick={()=>change(s,false)}><X size={14}/></button></div>)}
      {companies.length<4 && <button data-testid="study-add" className="td-outline" aria-expanded={add}
        onClick={()=>showAdd(!add)}><Plus size={15}/>{tr('more')}</button>}
      {companies.length===1 && <small>{t('workspaceStart.compareMore')}</small>}
    </div>
    {add && picker}
    {message && <p role="status">{message}</p>}
    <nav className="mk-tabs">{(['trend','earn','value','policy','custom'] as const).map(k=><button key={k} data-testid={'study-'+k}
      aria-pressed={tab===k} onClick={()=>setComparison({
        tab:k, fields:k==='trend'?['balance','cash']:k==='earn'?['revenue','profit']:fields,
      })}>{tr(k)}</button>)}</nav>
    {valuation ? <><p>{tr('latest')}</p><CompareWorkspace/></> : <>
      <div className="td-actions"><StudyDates value={value} change={v=>{update({...value,...v});say('');choose(undefined);}}/>
        <small>{tr('source')} {cutoff}</small></div>
      {tab==='custom'&&<div className="td-actions">{fields.map((field,i)=><select key={i} value={field} aria-label={tr('custom')+(i+1)}
        onChange={e=>{const v=e.target.value as StudyField;setComparison({tab,fields:i===0?[v,fields[1]]:[fields[0],v]});}}>
        {studyFields.map(k=><option key={k} disabled={fields[1-i]===k} value={k}>{tr(k)}</option>)}</select>)}</div>}
      {issue ? <div role="status">{tr(issue)} {issue==='unavailable'&&<button onClick={refresh}>{tr('retry')}</button>}</div> :
        tab==='policy' ? <section className="mk-card"><h2>{tr('terms')} · {tr('unknown')}</h2><p>{tr('caution')}</p>
          {symbols.map(actions)}</section> : <>
        {hasTrend ? <div className="mk-twins">{fields.map(field=><Trend key={field} rows={rows} field={field}
          choose={(point,symbol)=>{choose({symbol,point});show(true);}}/>)}</div> :
          <section className="mk-card ws-gap" data-testid="compare-missing">
            <h2>{t('workspaceStart.compareMissing')}</h2>
            <p>{t('workspaceStart.compareNote')}</p>
            {filings && <button className="td-outline" onClick={()=>manage(true)}><BookOpenText size={16}/>{t('workspaceStart.missingFiles')}</button>}
          </section>}
        <div className="td-row"><h2>{tr('check')}</h2>
          <button className="td-link" data-testid="study-originals" onClick={()=>{choose(undefined);show(!details);}}>
            <BookOpenText size={16}/> {tr('original')}</button></div>
        <section className="mk-grid mk-scroll"><table><thead><tr><th>{tr('rules')}</th>
          {rows.map(r=><th key={r.symbol}>{names[r.symbol]||r.symbol}</th>)}<th>{tr('comparable')}</th></tr></thead>
          <tbody>{fields.map(k=>{
            const aligned = rows.length>=2 && rows.every(r=>end(r)[k].rate!=null);
            return <tr key={k}><td>{tr(k)}</td>{rows.map(r=>{
              const cell = end(r)[k];
              return <td key={r.symbol}><button onClick={()=>{choose({symbol:r.symbol,point:end(r)});show(true);}}>
                {cell.issue ? tr(cell.issue) : rate(cell.rate)}</button></td>;})}
              <td><small className={aligned?'mk-down':'mk-warning'}>{tr(aligned?'aligned':'limited')}</small></td></tr>;
          })}
          {fields[0]==='balance'&&fields[1]==='cash'&&rows.some(r=>spread(end(r))!=='—')&&<tr data-picked="true"><td>{tr('gap')}</td>
            {rows.map(r=><td key={r.symbol}>{spread(end(r))} {spread(end(r))!=='—'&&tr('points')}</td>)}<td>{tr('gap')}</td></tr>}
          <tr><td>{tr('terms')}</td>{rows.map(r=><td key={r.symbol}>{tr('unknown')}</td>)}<td className="mk-warning">{tr('limited')}</td></tr>
          </tbody></table></section>
        {details && <section className="mk-card">{rows.filter(r=>!subject||r.symbol===focus?.symbol).map(r=><div key={r.symbol}>
          <b>{names[r.symbol]||r.symbol}</b>{fields.map(k=>{
            const cell=(subject??end(r))[k];
            return <div key={k} className="td-actions mk-divider">{tr(k)}
              {[cell.current,cell.previous].map((v,i)=>v?<button className="td-link" data-testid="study-source"
                key={i} onClick={()=>inspect({symbol:r.symbol,value:v})} title={v.published+' · '+v.version}>
                  {v.period} · {v.value} {v.unit} · CNY · p.{v.page}</button>:<small key={i}>{tr(cell.issue??'missing')}</small>)}
            </div>;
          })}</div>)}</section>}
        {hasTrend && <small>{tr('hint')}</small>}
      </>}
    </>}
    </>}
    {files && filings && <FilingManager api={filings} symbol={symbols[0]??''} refs={[]} change={()=>{}} company={false}
      close={()=>{manage(false); refresh();}}/>}
    {original && <Dialog open onClose={()=>inspect(undefined)} className="ta-dialog"><FilingViewer inspect symbol={original.symbol}
      cutoffMs={cutoffMs} {...original.value.ref} close={()=>inspect(undefined)}/></Dialog>}
    {!companies.length ? <MarketSide collapsible key="choose" aside={aside} context="" compose={false}>
      <p>{t('workspaceStart.comparePick')}</p>
      <p>{t('workspaceStart.compareCaution')}</p>
    </MarketSide> : <MarketSide key={context} aside={aside} context={context} question={valuation ? tr('latest') : tr('reason')}
      actions={<button className="td-outline" onClick={()=>setComparison({tab:'policy',fields})}>{tr('policy')} <ArrowRight size={14}/></button>}>
      <p>{tr('caution')}</p>
      {!valuation && <section className="mk-card"><b>{tr('inspect')}</b>{symbols.map(actions)}</section>}
      {metricTab && rows.filter(r=>fields.some(k=>end(r)[k].rate!=null)).map(r=><small key={r.symbol}>{names[r.symbol]||r.symbol} · {fields.map(k=>tr(k)+' '+rate(end(r)[k].rate)).join(' / ')}</small>)}
    </MarketSide>}
  </div>;
}
