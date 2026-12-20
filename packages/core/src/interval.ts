import type { Kline } from './index.ts';

export type PriceBasis = 'none' | 'forward' | 'backward';
export type ChartPeriod = 'minute' | 'day' | 'week' | 'month';
export type ReferenceSeries = Record<string,number>;
export function shanghaiTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 253402214399) return '';
  return new Date((seconds + 28800)*1000).toISOString().slice(0,16);
}
export const sessionDay = (b: Kline) => shanghaiTime(b.timestamp).slice(0,10);

export function sessionBars(symbol: string, input: Kline[], basis: PriceBasis, factors?: ReferenceSeries, minute=false) {
  const rows = new Map<string,Kline>();
  const duplicate = new Set<string>();
  for (const b of input) {
    const time = shanghaiTime(b.timestamp);
    const day = time.slice(0,10), hm = time.slice(11);
    if (!day || [0,6].includes(new Date(day).getUTCDay()) || b.timestampUnverified || b.symbol!==symbol ||
      ![b.open,b.close,b.high,b.low].every(v=>Number.isFinite(v)&&v>0) ||
      b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close) ||
      !Number.isFinite(b.volume) || b.volume<0) continue;
    if (minute && (hm<'09:30'||hm>'15:00'||(hm>'11:30'&&hm<'13:00'))) continue;
    const key = minute ? time : day;
    if (rows.has(key)) duplicate.add(key);
    rows.set(key,b);
  }
  for (const key of duplicate) rows.delete(key);
  const ordered = [...rows.values()].sort((a,b)=>a.timestamp-b.timestamp);
  const bars = minute ? ordered.filter(b=>sessionDay(b)===sessionDay(ordered[ordered.length-1])) : ordered;
  const partial = ordered.length!==input.length;
  const reject = { bars: [] as Kline[], partial:true, issue:'incompatible' };
  if (new Set(bars.map(b=>b.source)).size>1 || new Set(bars.map(b=>b.adjustment)).size>1) return reject;
  const raw = bars.every(b=>b.source==='tushare'||b.adjustment==='none');
  if (!bars.length || basis==='none') return { bars, partial, issue:raw ? '' : 'unknownBasis' };
  if (!raw || minute) return reject;
  const values = bars.map(b=>factors ? factors[sessionDay(b)] : b.adjFactor);
  if (values.some(v=>v==null||!Number.isFinite(v)||v<=0)) return reject;
  const anchor = values[basis==='forward'?bars.length-1:0]!;
  const adjusted = bars.map((b,i)=>{
    const ratio=values[i]!/anchor;
    return {...b, adjustment:undefined, open:b.open*ratio, close:b.close*ratio, high:b.high*ratio, low:b.low*ratio};
  });
  if (adjusted.some(b=>!Number.isFinite(b.high)||b.low<=0)) return reject;
  return { bars:adjusted, partial, issue:'' };
}

// Keep the final session timestamp on each candle. The actual range analysis
// always uses daily closes, even when the display groups months or weeks.
export function aggregates(bars:Kline[], period:ChartPeriod) {
  if (period==='day'||period==='minute') return bars;
  const buckets = new Map<string,Kline>();
  for (const bar of bars) {
    const day = sessionDay(bar);
    const ms = Date.parse(day);
    const key = period==='month' ? day.slice(0,7) : String(ms - (new Date(ms).getUTCDay()+6)%7*86400000);
    const previous = buckets.get(key);
    buckets.set(key,previous ? {...bar,open:previous.open,high:Math.max(bar.high,previous.high),
      low:Math.min(bar.low,previous.low),volume:previous.volume+bar.volume} : bar);
  }
  return [...buckets.values()];
}

function change(start?:number,end?:number) {
  if (start && end && start>0 && end>0 && Number.isFinite(end/start)) return (end/start-1)*100;
}
export function benchmarkReturn(bars:Kline[], closes:ReferenceSeries) {
  if (bars.length<2) return;
  return change(closes[sessionDay(bars[0])],closes[sessionDay(bars[bars.length-1])]);
}

export function splitRange(bars:Kline[], published?:string) {
  const first = bars[0], last = bars.at(-1);
  const total = bars.length>=2 ? change(first.close,last?.close) : undefined;
  const day = published?.slice(0,10);
  const time = published?.slice(11,16);
  // A date-only filing is known by day end. Do not credit an earlier close.
  const afterClose = !time || time>='15:00';
  const at = !day ? -1 : bars.findIndex(b=>sessionDay(b)>day || (!afterClose && sessionDay(b)===day));
  const prior = bars[at-1];
  const intraday = !!time && time>='09:30' && !afterClose && at>=0 && sessionDay(bars[at])===day;
  return { total, afterClose, intraday, effective:at>=0 ? sessionDay(bars[at]) : undefined,
    pivot:prior && sessionDay(prior), before:change(first?.close,prior?.close), after:change(prior?.close,last?.close) };
}
