import React from 'react';
import { Bookmark, ChartNoAxesCombined } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { benchmarkReturn, sessionDay, splitRange, type Kline } from '@finagent/core';
import { MarketSide, type MarketProps } from './MarketSide';
import type { BenchmarkState, MarketEvent } from './useSessions';

export function percent(n?:number) {
  return n==null?'—':(n>0?'+':'')+n.toFixed(2)+'%';
}
function signedPoints(n:number) {
  const rounded=Number(n.toFixed(2));
  return (rounded>0?'+':'')+rounded.toFixed(2);
}
export function money(n?:number) {
  return n && Number.isFinite(n) ? n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3}) : '—';
}
export function IntervalSummary({canSelect,aside,context,range,event,benchmark,compare,retryBenchmark,save}:{
  canSelect:boolean; aside:MarketProps['aside']; context:string; range:Kline[]; event?:MarketEvent; benchmark?:BenchmarkState;
  compare():void; retryBenchmark():void; save():void;
}) {
  const {t}=useTranslation();
  const tr=(k:string)=>t('interval.'+k);
  const split=splitRange(range,event?.published);
  const first=range[0], last=range.at(-1);
  const series=benchmark?.status==='ready' ? benchmark.data : undefined;
  const index=series && benchmarkReturn(range,series);
  const difference=split.total!=null && index!=null ? split.total-index : undefined;
  const gap=series && Object.keys(series).some(day=>first && last && day>=sessionDay(first) && day<=sessionDay(last) &&
    !range.some(b=>sessionDay(b)===day));
  function row(label:string,n?:number) {
    return <div className="mi-segment"><div className="td-row">{label}<strong className={!n?'':n>0?'mi-up':'mi-down'}>{percent(n)}</strong></div>
      {n!=null && <div><div style={{width:Math.min(100,100*Math.abs(n)/Math.max(0.01,Math.abs(split.before??0),Math.abs(split.after??0)))+'%'}}/></div>}</div>;
  }
  return <MarketSide aside={aside} collapsible={!canSelect} context={context} question={range.length?tr('earnings'):undefined} actions={range.length>1 &&
    <button className="td-outline" title={tr('indexHint')} data-testid="interval-index" onClick={compare}>{benchmark ? tr('clear')+' · ' : ''}{tr('reference')} <ChartNoAxesCombined size={17}/></button>}>
    {!last ? <p>{canSelect ? tr('drag')+' · '+tr('daily') : t('workspaceStart.chartNote')}</p> : <div data-testid="interval-answer" className="mi-results">
      <p>{sessionDay(first)} → {sessionDay(last)}<br/>{money(first.close)} → {money(last.close)} CNY</p>
      <div className="td-row">{tr('price')} <b className={!split.total?'':split.total>0?'mi-up':'mi-down'}>{percent(split.total)}</b></div>
      {benchmark && <div className="td-row" data-testid="interval-reference" aria-busy={benchmark.status==='loading'}>
        {tr('reference')} {benchmark.status==='loading'
          ? <b>{t('common.loading')}</b>
          : benchmark.status==='error'
            ? <><b role="alert">{tr('referenceFailed')}</b> <button className="td-link" data-testid="interval-reference-retry" onClick={retryBenchmark}>{t('common.retry')}</button></>
            : <b>{index==null?tr('unmatched'):percent(index)}</b>}
      </div>}
      {difference!=null && <div className="td-row" data-testid="interval-difference">{tr('difference')} <b>{signedPoints(difference)} {t('markets.points')}</b></div>}
      {gap && <small>{tr('partial')}</small>}
      {event && <section className="mk-card">
        <b>{tr('parts')}</b>
        <small>{event.published.replace('T',' ')} · {event.period || event.title} {event.published.length===10 ? tr('dateOnly') : split.afterClose ? tr('afterClose') : ''}</small>
        {split.effective ? <>
          {row(tr('prior')+' · '+(split.pivot??'—'),split.before)}
          {row(tr('after')+' · '+split.effective,split.after)}
          <small>{tr('effect')} · {split.effective}<br/>{split.intraday && tr('intraday')}{tr('caveat')}</small>
        </>:tr('pending')}
      </section>}
      <p>{tr('timing')}</p>
      <button className="td-link td-actions" data-testid="interval-save" onClick={save}><Bookmark size={16}/>{tr('bookmark')}</button>
    </div>}
  </MarketSide>;
}
