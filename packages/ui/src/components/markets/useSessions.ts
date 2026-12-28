import { useEffect, useMemo, useState } from 'react';
import { sessionBars, sessionDay, shanghaiTime, type Kline, type PriceBasis, type ReferenceSeries } from '@finagent/core';
import { useFinagentClient } from '../../client';

export type MarketEvent = { id:string; published:string; title:string; documentId?:string; period?:string };
export type BenchmarkState =
  | { scope:string; attempt:number; status:'loading'|'error' }
  | { scope:string; attempt:number; status:'ready'; data:ReferenceSeries };
const indexSymbol = '000300.SH';

export function useSessions(symbol:string, minute:boolean, basis:PriceBasis, compare:boolean) {
  const client = useFinagentClient();
  const [revision, reload] = useState(0);
  const [daily, days] = useState<Kline[]>();
  const [minutes, ticks] = useState<Kline[]>();
  const [minuteStatus, setMinuteStatus] = useState<'idle'|'loading'|'unsupported'|'empty'|'error'>('idle');
  const [events, collect] = useState<MarketEvent[]>();
  const [incomplete, warn] = useState(false);
  const [factors, adjust] = useState<ReferenceSeries>();
  const [benchmark, index] = useState<BenchmarkState>();
  // Invalidate only the fetched data. The study keeps its draft and date anchors.
  function refreshSessions() {
    days(undefined);
    ticks(undefined);
    setMinuteStatus('idle');
    collect(undefined);
    warn(false);
    adjust(undefined);
    index(undefined);
    reload(n => n + 1);
  }
  function retryMinute() {
    ticks(undefined);
    setMinuteStatus('idle');
  }
  useEffect(()=>{
    let current = true;
    void client.market.getKline({symbol,period:'1d',limit:500}).then(r=>{
      if (current) days(r.ok?r.data:[]);
    }).catch(()=>current && days([]));
    const files = client.filings?.disclosures?.(symbol).catch(()=>undefined);
    const feed = client.market.getNews(symbol).catch(()=>undefined);
    void Promise.all([files,feed]).then(([docs,news])=>{
      if (!current) return;
      warn(!docs?.ok || !news?.ok);
      const notices = docs?.ok ? docs.data.map(d=>({id:d.id,published:d.published,documentId:d.id,period:d.period,title:d.name})) : [];
      const items = news?.ok ? news.data.filter(n=>!n.timestampUnverified && n.timestamp<=Date.now()/1000 &&
        (!n.symbols.length || n.symbols.includes(symbol))).map(n=>({id:'news:'+n.id,title:n.title,published:shanghaiTime(n.timestamp)})) : [];
      collect([...notices,...items].filter(e=>e.published).sort((a,b)=>a.published.localeCompare(b.published)));
    });
    return ()=>{current=false;};
  },[symbol,client,revision]);
  useEffect(()=>{
    if (!minute || minutes) return;
    let current=true;
    setMinuteStatus('loading');
    void client.market.getKline({symbol,period:'1m',limit:300}).then(r=>{
      if (!current) return;
      if (r.ok) {
        if (r.data.length === 0) { ticks([]); setMinuteStatus('empty'); }
        else { ticks(r.data); setMinuteStatus('idle'); }
      } else if (r.error?.code === 'UNSUPPORTED_CAPABILITY') {
        ticks([]); setMinuteStatus('unsupported');
      } else {
        ticks([]); setMinuteStatus('error');
      }
    }).catch(()=>{ if (current) { ticks([]); setMinuteStatus('error'); } });
    return ()=>{current=false;};
  },[client,symbol,minute,minutes,revision]);
  const tushare = daily?.[0]?.source==='tushare';
  const scope = `${symbol}:${tushare ? 'tushare' : 'longbridge'}`;
  const [benchmarkAttempt, retryBenchmark] = useState(0);
  useEffect(()=>{
    if (!tushare || basis==='none' || factors) return;
    let current=true;
    void (async()=>{
      const r = await client.tushare?.reference?.(symbol).catch(()=>undefined);
      if (current) adjust(r?.ok?r.data:{});
    })();
    return ()=>{current=false;};
  },[tushare,symbol,client,basis,factors]);
  useEffect(()=>{
    if (!compare) { index(undefined); return; }
    if (!daily?.length) return;
    if (daily[0]?.symbol!==symbol) return;
    let current=true;
    index({scope,attempt:benchmarkAttempt,status:'loading'});
    void (async()=>{
      if (tushare) {
        const result = await client.tushare?.reference?.(indexSymbol);
        if (current) {
          index(result?.ok
            ? {scope,attempt:benchmarkAttempt,status:'ready',data:result.data}
            : {scope,attempt:benchmarkAttempt,status:'error'});
        }
      } else {
        const result = await client.market.getKline({symbol:indexSymbol,period:'1d',limit:500});
        if (!current) return;
        if (!result.ok) {
          index({scope,attempt:benchmarkAttempt,status:'error'});
          return;
        }
        const aligned = sessionBars(indexSymbol,result.data,'none');
        if (current) {
          index({scope,attempt:benchmarkAttempt,status:'ready',data:aligned.issue
            ? {}
            : Object.fromEntries(aligned.bars.map(b=>[sessionDay(b),b.close]))});
        }
      }
    })().catch(()=>{
      if (current) index({scope,attempt:benchmarkAttempt,status:'error'});
    });
    return ()=>{current=false;};
  },[tushare,client,daily,compare,scope,benchmarkAttempt]);
  const data = useMemo(()=>sessionBars(symbol, (minute ? minutes : daily) ?? [], minute ? 'none' : basis, minute ? undefined : factors, minute),
    [symbol,minute,minutes,daily,basis,factors]);
  const loading = minute ? !minutes : !daily || (tushare && basis!=='none' && !factors);
  const activeBenchmark = compare && benchmark?.scope===scope && benchmark?.attempt===benchmarkAttempt ? benchmark : undefined;
  return { ...data, events: events ?? [], eventsLoading: !events, incomplete, benchmark:activeBenchmark, retryBenchmark: () => retryBenchmark(n => n + 1), loading, tushare, minuteStatus, refreshSessions, retryMinute };
}
