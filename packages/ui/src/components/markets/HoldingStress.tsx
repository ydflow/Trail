import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownRight, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { HoldingCommand, HoldingLine, HoldingValuation } from '@finagent/core';
import { MarketSide, type MarketProps } from './MarketSide';
import { percent } from './IntervalSummary';

export const tones=['#8256d8','#be9aeb','#598fd8','#56b39d','#efaa69','#8cabc5','#da86a0'];
export const weight=(v?:number)=>v==null?'—':Number(v.toFixed(2))+'%';
export const valueText=(n?:number)=>n==null?'—':n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
export const tone=(n?:number)=>!n?'':n>0?'mi-up':'mi-down';
export function useHoldingText() {
  const {t}=useTranslation();
  return (key:string)=>t('holdings.'+key);
}

type FocusProps={stocks:HoldingLine[]; name:(r:HoldingLine)=>string; choose:(s:string)=>void};
export function Allocation({stocks,name,choose,cash,active}:{cash:number;active?:string}&FocusProps) {
  const tr=useHoldingText();
  const items=[...stocks.map((r,i)=>({id:r.symbol,label:name(r),weight:r.weight!,color:tones[i%tones.length]})),
    {id:'CASH',label:tr('cash'),weight:cash,color:'#dcdbe5'}];
  let edge=0;
  const colors=items.filter(r=>r.weight>0).map(r=>{
    const start=edge;edge+=r.weight;
    const gap=Number(r.weight>1 && items.length>1)*0.48;
    return r.color+' '+start+'% '+(edge-gap)+'%, var(--surface) '+(edge-gap)+'% '+edge+'%';
  });
  return <section className="mk-card">
    <div className="td-row"><h2>{tr('allocation')}</h2><small>{tr('weight')}</small></div>
    <div className="mh-distribution">
      <div className="mh-ring" style={{background:'conic-gradient('+colors.join(',')+')'}}>
        <div><small>{tr('equity')}</small><b data-testid="holding-equity">{weight(100-cash)}</b></div>
      </div>
      <div className="mh-legend">{items.map(r=><button key={r.id} className="td-row" aria-pressed={active===r.id} disabled={r.id==='CASH'} onClick={()=>choose(r.id)}>
        <i style={{background:r.color}}/><span>{r.label}</span><strong>{weight(r.weight)}</strong>
      </button>)}</div>
    </div>
  </section>;
}

export function HoldingStress({aside,current,stocks,name,active,choose,send}:FocusProps & {
  aside:MarketProps['aside']; current?:HoldingValuation; active?:HoldingLine; send:(input:HoldingCommand)=>void;
}) {
  const tr=useHoldingText();
  const enabled=current && !current.issue && active && current.impact!=null;
  const changed=stocks.filter(r=>r.shock!==0);
  const multiple=changed.length>1;
  function move(symbol:string,value:number) {send({action:'shock',symbol,value});}
  return <MarketSide aside={aside} context="" collapsible={!current} compose={false} question={enabled?tr('ask'):undefined}>
    {!enabled ? <><p>{current?.issue?tr(current.issue):tr('local')}</p><small>{tr('privacy')}</small></> : <>
      <p>{tr('assume')}</p>
      <section className="mk-card" data-testid="holding-stress">
        <div className="td-row"><b>{tr(multiple?'many':'single')}</b><SlidersHorizontal size={16}/></div>
        <div className="td-row"><select value={active.symbol} data-testid="holding-focus" aria-label={tr('focus')}
          onChange={e=>choose(e.target.value)}>{stocks.map(r=><option key={r.symbol} value={r.symbol}>{name(r)}</option>)}</select>
          <strong className="td-link">{weight(active.shock)}</strong></div>
        <div>
          <input type="range" aria-label={name(active)} data-testid="holding-shock" min={-20} max={20} step={1}
            value={active.shock} onChange={e=>move(active.symbol,e.target.valueAsNumber)}/>
          <small className="td-row"><span>−20%</span>0%<span>+20%</span></small>
        </div>
        <div className="td-row"><button className="td-link" data-testid="holding-down" onClick={()=>move(active.symbol,-10)}>
          <ArrowDownRight size={16}/>{tr('down')}</button>
          <button className="td-link" data-testid="holding-reset" onClick={()=>send({action:'reset'})}><RotateCcw size={14}/>{tr('reset')}</button></div>
        <div className="mk-divider">
          <div className="td-row">{tr('impact')}<strong className={'mh-impact '+tone(current.impact)} data-testid="holding-impact">{percent(current.impact)}</strong></div>
          {current.delta!=null && <div className="td-row"><small>CNY</small>{valueText(current.delta)}</div>}
          {changed.map(r=><button className="mh-formula" key={r.symbol} onClick={()=>choose(r.symbol)}>
            {multiple && name(r)+' · '}{weight(r.weight)} × ({weight(r.shock)}) ≈ {percent(r.impact)}</button>)}
        </div>
      </section>
      <small>{tr('info')}</small>
      {stocks.length>1 && <button className="td-outline" onClick={()=>choose((stocks.find(r=>r!==active&&!r.shock)??stocks.find(r=>r!==active)!).symbol)}>
        {tr('more')}<SlidersHorizontal size={16}/></button>}
      <small>{tr('privacy')}</small>
    </>}
  </MarketSide>;
}
