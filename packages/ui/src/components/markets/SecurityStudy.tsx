import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ChartLine, ListFilter, RefreshCw, ScanLine, Search, Sparkles, Star, X, ZoomIn, ZoomOut } from 'lucide-react';
import { aggregates, sessionDay, shanghaiTime, splitRange, type ChartPeriod, type PriceBasis } from '@finagent/core';
import { activeViewAtom, desktopPageAtom, fetchQuoteAtom, selectDesktopSymbolAtom } from '../../atoms';
import { addToWatchlistAtom, mainlandSourceRevisionAtom, removeFromWatchlistAtom } from '../../atoms/quoteAtoms';
import { compareSymbolsAtom } from '../../atoms/compareAtoms';
import { openStockSearchAtom } from '../../atoms/commandPaletteAtoms';
import { useFinagentClient } from '../../client';
import { FinancialKLineChart } from '../chart/FinancialKLineChart';
import { normalizeKlines } from '../chart/klineAdapter';
import { useOpenSettings } from '../layout/desktop/DeskMode';
import { useQuote } from '../layout/desktop/useDesktopData';
import { supplementAtom } from '../layout/desktop/NewResearch';
import { OverviewView } from '../workspace/OverviewView';
import { FinancialsView } from '../workspace/FinancialsView';
import { Dialog } from '../primitives/Dialog';
import { FilingViewer } from '../filings/FilingViewer';
import { type MarketProps, useMarketText } from './MarketSide';
import { bookmarksAtom, returnRangeAtom, type Anchor } from './intervalState';
import { IntervalSummary, money, percent } from './IntervalSummary';
import { prepend, validStudyCutoff } from './studyState';
import { useSessions } from './useSessions';

type Props = MarketProps & {symbol:string};
const periods = { minute:'1m', day:'1d', week:'1w', month:'1M' } as const;

export function SecurityStudy(props:Props) {
  const revision = useAtomValue(mainlandSourceRevisionAtom);
  return <Study key={revision+':'+props.symbol} {...props}/>;
}

function Study({aside,toolbar,symbol,watchlist,names}:Props) {
  const {t,i18n} = useTranslation();
  const tr = (s:string)=>t('interval.'+s);
  const m = useMarketText();
  const client = useFinagentClient();
  const fetchQuote = useSetAtom(fetchQuoteAtom);
  const {quote,direction,change,stale} = useQuote(symbol);
  const favorite = watchlist.includes(symbol);
  const star = useSetAtom(favorite ? removeFromWatchlistAtom : addToWatchlistAtom);
  const search = useSetAtom(openStockSearchAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const settings = useOpenSettings();
  const start = useSetAtom(supplementAtom);
  const navigate = useSetAtom(desktopPageAtom);
  const compare = useSetAtom(compareSymbolsAtom);
  const [view,setView] = useAtom(activeViewAtom);
  const [tab,setTab] = useState('security');
  const [pending,restore] = useAtom(returnRangeAtom);
  const save = useSetAtom(bookmarksAtom);
  const [anchor,set] = useState<Anchor|undefined>(()=>pending?.symbol===symbol ? pending : undefined);
  const [basis,adjust] = useState<PriceBasis>(anchor?.basis??'none');
  const [period,chart] = useState<ChartPeriod>('day');
  const [returning,setReturning] = useState(false);
  const [recheck,setRecheck] = useState(false);
  const [indicator,show] = useState('MA');
  const [limit,zoom] = useState(76);
  const [selecting,brush] = useState(false);
  const [only,filter] = useState(false);
  const [message,say] = useState('');
  const [original,open] = useState<string>();
  const [requested,request] = useState(false);
  const minute = period==='minute';
  const {bars,issue,partial,events,eventsLoading,incomplete,benchmark,retryBenchmark,loading,tushare,minuteStatus,refreshSessions,retryMinute}=useSessions(symbol,minute,basis,requested);
  function refresh() {
    say('');
    refreshSessions();
    void fetchQuote({client,symbol});
  }
  useEffect(()=>{ restore(null); void fetchQuote({client,symbol}); },[symbol,client,restore,fetchQuote]);
  useEffect(()=>{
    if (view==='financials') setTab('fundamentals');
    else if (view==='news') setTab('news');
    else if (view==='chart') setTab('security');
  },[view]);

  const dates = useMemo(()=>bars.map(sessionDay),[bars]);
  const from = anchor ? dates.indexOf(anchor.start) : -1;
  const to = anchor ? dates.indexOf(anchor.end) : -1;
  const range = !issue && !minute && from>=0 && to>from ? bars.slice(from,to+1) : [];
  const grouped = useMemo(()=>aggregates(bars,period),[bars,period]);
  const visible = useMemo(()=>{
    if (minute || grouped.length<=limit) return grouped;
    const edge=anchor && range.length ? grouped.findIndex(b=>sessionDay(b)>=anchor.end) : -1;
    const end=edge<0 || edge>=grouped.length-limit ? grouped.length : Math.min(grouped.length,Math.max(limit,edge+4));
    return grouped.slice(end-limit,end);
  },[grouped,minute,limit,anchor,range.length]);
  const candles = useMemo(()=>normalizeKlines(visible),[visible]);
  const offset=grouped.length ? grouped.indexOf(visible[0]) : 0;
  const leftDate = (i:number)=>offset+i>0 ? dates[dates.indexOf(sessionDay(grouped[offset+i-1]))+1] : dates[0];
  const rightDate = (i:number)=>sessionDay(visible[i]);
  const left = visible.findIndex((_,i)=>rightDate(i)>=(anchor?.start??''));
  const right = visible.findIndex((_,i)=>rightDate(i)>=(anchor?.end??''));
  const items = events.filter(e=>{
    if (tab==='notices') return !!e.documentId;
    if (tab==='news') return !e.documentId;
    const day=e.published.slice(0,10);
    return (!only||e.documentId) && day>=(range.length?anchor!.start:dates[0]) && day<=(range.length?anchor!.end:dates.at(-1)!);
  });
  const within = (a:Anchor)=>events.find(e=>e.id===a.event && e.published.slice(0,10)>=a.start &&
    e.published.slice(0,10)<=a.end);
  const event = range.length ? within(anchor!) : undefined;
  function choose(a:string,b:string,id=anchor?.event) {
    say('');
    if (!a || !b || a>=b) { say(tr('missing')); return; }
    const next={symbol,start:a,end:b,basis,event:id};
    set(eventsLoading || within(next) ? next : {...next,event:undefined}); setRecheck(eventsLoading); brush(false);
  }
  useEffect(()=>{
    if (!recheck || eventsLoading) return;
    setRecheck(false);
    if (anchor && !within(anchor)) set({...anchor,event:undefined});
  },[recheck,eventsLoading,events,anchor]);
  function clear() { set(undefined);brush(false);say(''); }
  function changePeriod(next:ChartPeriod) {
    if (next==='minute') {
      if (tushare) return;
      brush(false);
    }
    if (minute && next!=='minute' && anchor) setReturning(true);
    chart(next);
  }
  // Only validate a return against the loaded daily sessions, never minute timestamps.
  useEffect(()=>{
    if (!returning || minute || loading) return;
    setReturning(false);
    if (anchor && !issue && (from<0 || to<=from)) {
      clear();
      say(t('interval.reset'));
    }
  },[returning,minute,loading,anchor,issue,from,to,t]);
  function focus(id:string,day:string) {
    setTab('security'); setView('chart');
    if (minute || issue || day<dates[0] || day>dates.at(-1)!) {say(tr('reset'));return;}
    if (anchor && day>=anchor.start && day<=anchor.end) choose(anchor.start,anchor.end,id);
    else {
      const i=dates.findIndex(d=>d>=day);
      choose(dates[Math.max(0,i-9)],dates[Math.min(dates.length-1,i+2)],id);
    }
  }
  const price = range[0];
  const blocked = !!anchor && (loading || !price || (!!anchor.event && !event) || !validStudyCutoff(anchor.start, anchor.end));
  const context = [names[symbol],symbol,price && [anchor!.start,anchor!.end,tr(basis),tushare?'Tushare':'Longbridge',
    money(price.close)+' → '+money(range.at(-1)?.close)+' CNY',percent(splitRange(range).total),
    event && [event.published,event.documentId ? tr('event')+' '+(event.period??'') : event.title.slice(0,90),
      splitRange(range,event.published).effective || tr('pending')].join(' '),tr('timing')].filter(Boolean).join(' · ')].filter(Boolean).join(' · ');
  const switches = ['security','fundamentals','notices','news','overview'];
  const named = names[symbol] && names[symbol] !== symbol;
  const noChart = !loading && !issue && !visible.length;
  const [emptyTitle,emptyHelp] = !minute ? ['chartMissing','chartHelp']
    : minuteStatus==='unsupported' ? ['minuteUnsupported','minuteUnsupportedHelp']
    : minuteStatus==='empty' ? ['minuteEmpty','minuteEmptyHelp']
    : minuteStatus==='error' ? ['minuteFailed','minuteFailedHelp']
    : ['minuteMissing','minuteHelp'];
  const timeline = <section className="mk-divider">
    <div className="td-row"><h2>{tr(tab==='security'?'events':tab)}</h2>
      {tab==='security' && <button className="td-actions" onClick={()=>{filter(!only);if(!only && event && !event.documentId)set({...anchor!,event:undefined});}}
        data-testid="interval-only"><ListFilter size={15}/>{tr(only?'all':'only')}</button>}</div>
    {items.map((e,i)=><div key={e.id} className="mi-event" data-selected={e.id===event?.id}>
      <button data-testid={e.documentId?'interval-filing':'interval-news'} onClick={()=>focus(e.id,e.published.slice(0,10))}>
        <span>{i+1}</span><small>{e.published.replace('T',' ')}</small><em>{tr(e.documentId?'notices':'news')}</em>
        <strong>{e.title}</strong>{e.published.slice(11)>='15:00' && <small>{tr('afterClose')}</small>}
      </button>
      {e.documentId && <button className="td-link" onClick={()=>open(e.documentId)} data-testid="interval-open">{tr('next')}</button>}
    </div>)}
    {!items.length && <small>{tr('empty')} </small>}
    <small>{incomplete && tr('sources')}{tr('unknown')}</small>
  </section>;
  return <div className="mk mi" data-testid="security-study">
    {toolbar && createPortal(<div className="td-run-toolbar">
      <button aria-label={tr('search')} onClick={()=>search()}><Search size={16}/><span>{tr('search')}</span></button>
      <button className="td-outline" onClick={()=>{compare([symbol]);navigate('compare');}}><ChartLine size={15}/>{m('compare')}</button>
      <button aria-label={tr('star')} aria-pressed={favorite} onClick={()=>star(symbol)}>
        <Star size={18} color={favorite?'#ebb545':undefined} fill={favorite?'#ebb545':'none'}/></button>
      <button aria-label={tr('refresh')} onClick={refresh}><RefreshCw size={15}/></button>
    </div>,toolbar)}
    <div className="td-row"><div className="td-actions"><h1 data-testid={named ? undefined : 'security-header-symbol'}>{names[symbol]||symbol}</h1>
      {named && <small data-testid="security-header-symbol">{symbol}</small>}</div>
      <small>{quote && !quote.timestampUnverified && tr('period')+' '+shanghaiTime(quote.timestamp).replace('T',' ')} {stale && tr('noData')}</small></div>
    {quote && <div className="td-row mi-stats">
      <div className={'td-actions mk-'+direction}><b>{money(quote?.lastPrice)}</b>{change}</div>
      <div className="td-actions">{(['open','high','low','volume'] as const).map(k=><div key={k}><small>{tr(k)}</small><br/>{k==='volume' ? quote?.volume?.toLocaleString()??'—' : money(quote?.[k])}</div>)}</div>
    </div>}
    <nav className="mk-tabs">{switches.map(k=><button key={k} data-testid={'stock-'+k} aria-pressed={tab===k}
      onClick={()=>{setTab(k);setView(k==='fundamentals'?'financials':k==='news'?'news':k==='security'?'chart':'overview');}}>{tr(k)}</button>)}
      <button onClick={()=>select(symbol,'archive')}>{t('navigation.archive')}</button>
      <button className="td-link" data-testid="interval-start" disabled={blocked} onClick={()=>{
        if (blocked) return;
        const cutoff = anchor ? Date.parse(anchor.end+'T00:00Z')+86400000 : undefined;
        if (!start(symbol,context+' · '+tr('earnings'),{cutoff:cutoff && cutoff-28800000<Date.now()?new Date(cutoff).toISOString().slice(0,16):undefined})) say(m('occupied'));
      }}><Sparkles size={15}/>{m('start')}</button></nav>
    {message && <small role="status">{message}</small>}
    {tab==='security' ? <>
      <div className="td-actions mi-controls">
        {(Object.keys(periods) as ChartPeriod[]).map(k=><button data-testid={'chart-'+k} key={k} aria-pressed={period===k} disabled={k==='minute' && tushare}
          onClick={()=>changePeriod(k)}>{tr(k)}</button>)}
        {!minute && !noChart && <><select aria-label={tr('indicator')} value={indicator} data-testid="interval-indicator" onChange={e=>show(e.target.value)}>
          <option value="">{tr('indicator')}</option><option>MA</option><option>EMA</option></select>
          <select aria-label={tr('adjust')} data-testid="interval-basis" title={tr('referenceSource')} value={basis} onChange={e=>{
            const next=e.target.value as PriceBasis;adjust(next);say('');if(anchor)set({...anchor,basis:next});
          }}>{['none','forward','backward'].map(b=><option key={b} value={b}>{tr(issue==='unknownBasis'&&b==='none'?'raw':b)}</option>)}</select>
          <div className="td-flex"/>
          <button data-testid="interval-select" disabled={loading||!!issue||bars.length<2} aria-pressed={selecting||!!range.length}
            onClick={()=>brush(!selecting)}><ScanLine size={16}/>{tr('study')}</button>
          <button aria-label={tr('zoomIn')} data-testid="interval-in" disabled={limit<=12} onClick={()=>zoom(Math.max(12,Math.floor(limit/2)))}><ZoomIn size={16}/></button>
          <button aria-label={tr('zoomOut')} data-testid="interval-out" disabled={limit>=grouped.length} onClick={()=>zoom(limit*2)}><ZoomOut size={16}/></button></>}
      </div>
      {tushare && <small role="note">{t('workspaceStart.minuteUnsupported')}</small>}
      {loading ? <div className="mk-blank" role="status">{t('navigation.pending')}</div> : <>
        {issue && <small role="alert">{tr(issue)}</small>}
        {!issue && partial && <small role="alert" data-testid="interval-partial">{tr('partial')}</small>}
        {!minute && !issue && anchor && (!price || (anchor.event&&!event)) && <small role="alert">{tr('reset')}</small>}
        {!minute && (anchor||selecting) && <div className="td-actions mi-selection" data-testid="interval-selected">
          {price ? tr('selected')+' '+range.length+' '+tr('sessions') : tr('drag')}
          {(['start','end'] as const).map(k=><select data-testid={'range-'+k} aria-label={tr(k)} key={k}
            value={anchor?.[k]??(k==='start'?dates[0]:dates.at(-1))}
            onChange={e=>choose(k==='start'?e.target.value:anchor?.start??dates[0],k==='end'?e.target.value:anchor?.end??dates.at(-1)!)}>
            {dates.map(day=><option key={day}>{day}</option>)}</select>)}
          <button aria-label={tr('clear')} data-testid="interval-clear" onClick={clear}><X size={16}/></button>
        </div>}
        {visible.length ? <>
          <FinancialKLineChart bars={candles} symbol={symbol} period={periods[period]}
            showMA={!minute && indicator==='MA'} showEMA={!minute && indicator==='EMA'}
            study={{locale:i18n.language.startsWith('zh')?'zh-CN':'en-US',selecting,selection:price && left>=0 && right>=0 ? [left,right] : undefined,
              choose:([a,b])=>choose(leftDate(a),rightDate(b)),
              events:minute ? [] : items.flatMap((e,i)=>{
                const day=e.published.slice(0,10);
                const idx=visible.findIndex((_,j)=>rightDate(j)>=day);
                return idx<0 || day<leftDate(0) ? [] : [{index:idx,label:e.title,number:i+1,open:()=>focus(e.id,day)}];
              })}}/>
          <small>{tushare?'Tushare':'Longbridge'} · {minute ? dates[0] : leftDate(0)+' – '+rightDate(visible.length-1)} · {visible.length} {tr('points')} · {tr('daily')}</small>
        </> : noChart && <section className="ws-market" data-testid="interval-empty">
          <ChartLine size={34}/>
          <h2>{t('workspaceStart.'+emptyTitle)}</h2>
          <p>{t('workspaceStart.'+emptyHelp)}</p>
          <div className="td-actions">
            {minute && <button className="td-primary" onClick={()=>changePeriod('day')}>{tr('day')}</button>}
            {minute && (minuteStatus==='empty' || minuteStatus==='error') && <button className="td-outline" onClick={retryMinute}>{tr('refresh')}</button>}
            <button className={minute ? 'td-outline' : 'td-primary'} data-testid="interval-connect" onClick={()=>settings('connections')}>
              {t('workspaceStart.connect')}
            </button>
            {!minute && <button className="td-outline" onClick={refresh}><RefreshCw size={15}/>{tr('refresh')}</button>}
            <button className="td-link" onClick={()=>select(symbol,'graph')}>{t('navigation.graph')}</button>
          </div>
        </section>}
      </>}
      {!!dates.length && timeline}
    </> : tab==='fundamentals' ? <div className="mk-legacy"><FinancialsView/></div> : tab==='overview' ? <div className="mk-legacy"><OverviewView/></div> : timeline}
    {original && <Dialog open className="ta-dialog" onClose={()=>open(undefined)}><FilingViewer inspect symbol={symbol} documentId={original} close={()=>open(undefined)}/></Dialog>}
    <IntervalSummary canSelect={!minute && !issue && bars.length >= 2} aside={aside} context={context} event={event} range={range} benchmark={requested?benchmark:undefined}
      compare={()=>request(v=>!v)} retryBenchmark={retryBenchmark} save={()=>{if(anchor && price){ save(items=>prepend(items,{...anchor,event:event?.id}));say(tr('saved')); }}}/>
  </div>;
}
