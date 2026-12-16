import { expect, test } from 'bun:test';
import { sessionBars, aggregates, splitRange, benchmarkReturn, shanghaiTime } from './interval.ts';

const symbol = '600519.SH';
const bar = (at:string,close:number,adjFactor = 1) => ({
  symbol, timestamp: Date.parse(at+'+08:00')/1000, open:close, high:close, low:close, close, volume:5,
  adjFactor, adjustment:'none' as const,
});
const raw = [bar('2026-10-29T15:00',100),bar('2026-10-30T15:00',110),bar('2026-11-02T15:00',121)];
const bars = sessionBars(symbol,raw,'none').bars;
test('after close, weekend, date-only, market open and missing next session',()=>{
  const part=splitRange(bars,'2026-10-30T15:02');
  expect(part.before).toBeCloseTo(10);
  expect(part.after).toBeCloseTo(10);
  expect(part.total).toBeCloseTo(21);
  expect(part.effective).toBe('2026-11-02');
  expect(splitRange(bars,'2026-10-31').effective).toBe('2026-11-02');
  expect(splitRange(bars,'2026-10-30').effective).toBe('2026-11-02');
  expect(splitRange(bars,'2026-10-30T09:20').effective).toBe('2026-10-30');
  expect(splitRange(bars,'2026-10-30T11:00').intraday).toBe(true);
  expect(splitRange(bars,'2026-11-02T15:00').after).toBeUndefined();
  expect(shanghaiTime(Date.parse('2026-10-29T17:05Z')/1000)).toBe('2026-10-30T01:05');
});
test('use observed sessions across a closure, aggregate first open and last close',()=>{
  const holiday = [bar('2026-09-30T15:00',50),bar('2026-10-09T15:00',51)];
  expect(splitRange(holiday,'2026-10-02').effective).toBe('2026-10-09');
  for(const p of ['week','month'] as const) {
    const result=aggregates(bars,p);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({open:100,close:110,volume:10,high:110,low:100});
  }
});
test('factor series rebases OHLC, never volume, and rejects missing and mixed inputs',()=>{
  const ex=[raw[0],{...raw[1],close:55,high:55,open:55,low:55,adjFactor:2}];
  const q=sessionBars(symbol,ex,'forward').bars, h=sessionBars(symbol,ex,'backward').bars;
  expect(q[0]).toMatchObject({open:50,close:50,volume:5});
  expect(h[1].close).toBe(110);
  expect(splitRange(q).total).toBeCloseTo(splitRange(h).total!);
  expect(sessionBars(symbol,[ex[0],{...ex[1],adjFactor:undefined}],'forward').bars).toEqual([]);
  expect(sessionBars(symbol,[ex[0],{...ex[1],adjustment:undefined}],'none').bars).toEqual([]);
  expect(sessionBars(symbol,[ex[0],{...ex[1],symbol:'300750.SZ'}],'none').partial).toBe(true);
});
test('empty, unverifiable, duplicate, weekend and partial history; exact benchmark endpoints',()=>{
  expect(splitRange([]).total).toBeUndefined();
  expect(sessionBars(symbol,[...raw,{...raw[0],close:88},bar('2026-11-01T15:00',100)],'none').partial).toBe(true);
  expect(sessionBars(symbol,[{...raw[0],timestampUnverified:true}],'none').bars).toHaveLength(0);
  expect(benchmarkReturn(bars,{'2026-10-29':80,'2026-11-02':82})).toBeCloseTo(2.5);
  expect(benchmarkReturn(bars,{'2026-10-29':80})).toBeUndefined();
});
