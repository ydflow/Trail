import { expect, it } from 'bun:test';
import { parseCapitalFlowResponse, parseDepthResponse, parseTradesResponse } from '../../../packages/longbridge-tools/src/parser.ts';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import {
  catalyst, etfBands, eventWindow, microstructure, premiumPct, rotation, scanBudget, sector,
  sectorFlowTargets, tracking, validBrief, volumeTrend,
} from '../../../skills/longbridge-intel/scripts/intel.ts';

it('recomputes the blind auction case from parsed depth, prior-session prints and separate daily amounts', () => {
  const symbol = '600519.SH';
  const side = (sign: number, sizes: number[]) => sizes.map((volume, i) =>
    ({ price: (10 + sign * (i + 1) / 100).toFixed(2), volume, position: i + 1 })).reverse();
  const book = parseDepthResponse(JSON.stringify({ symbol, bids: side(-1, [100, 100, 100, 600, 100]),
    asks: side(1, [80, 80, 80, 80, 180]) }));
  const ticks = parseTradesResponse(JSON.stringify(Array.from({ length: 10 }, (_, i) => ({
    time: '2025-06-05T14:59:00+08:00', price: 10, volume: i < 7 ? 100 : 700, direction: i < 7 ? 'Buy' : 'Sell',
  }))));
  const flow = parseCapitalFlowResponse(JSON.stringify({ symbol, capital_in: { large: '2100000' },
    capital_out: { large: '2900000' } }));
  const result = microstructure(book, ticks.map(t => t.direction === 'Buy'), 'CALL_AUCTION', flow);
  expect(result.wallPrices).toEqual([9.96]);
  expect(result.caution).toContain('auction');
  expect(scoreSkillCase('longbridge-intel', { ...result, wallPrice: result.wallPrices[0] }).errors).toEqual({});
  expect(microstructure({ ...book, asks: [], bids: [] }, [], 'CLOSED')).toMatchObject({
    spreadBps: undefined, depthImbalancePct: undefined, activeBuyPct: undefined, wallPrices: [], caution: 'last session',
  });
  expect(() => microstructure({ ...book, symbol: '700.HK' }, [], 'CONTINUOUS', flow)).toThrow();
  expect(microstructure({ ...book, symbol: '700.HK' }, [], 'CONTINUOUS').brokerQueueApplicable).toBe(true);
  const flat = parseDepthResponse(JSON.stringify({ symbol, bids: side(-1, [3, 1]), asks: side(1, [0, 0]) }));
  expect(microstructure(flat, [], 'CONTINUOUS').wallPrices).toEqual([9.99]);
});

it('aligns 60 trading dates before measuring 59 return differences and annualized sample tracking error', () => {
  const index = Array.from({ length: 60 }, (_, i) => ({ day: String(i + 10), close: 10 }));
  const fund = index.map((r, i) => ({ ...r, close: i === 59 ? 11 : 10 }));
  expect(tracking(index, index)?.error).toBe(0);
  const result = tracking(fund, index)!;
  expect(result.differences).toHaveLength(59);
  expect(result.differences.at(-1)).toBeCloseTo(.1);
  expect(result.error).toBeCloseTo(.1 / Math.sqrt(59) * Math.sqrt(252));
  expect(tracking(fund, index.slice(1))).toBeUndefined();
  expect(tracking(fund, [...index].reverse())).toBeUndefined();
  expect(tracking(fund, [...index.slice(1), index.at(-1)!])).toBeUndefined();
});

it('checks illustrative tracking, turnover, NAV and paired premium boundaries without rounding to buckets', () => {
  expect(etfBands(.002999, .501)).toEqual({ tracking: 'low', liquidity: 'liquid' });
  expect(etfBands(.003, .5)).toEqual({ tracking: 'intermediate', liquidity: 'moderate' });
  expect(etfBands(.01, .1)).toEqual({ tracking: 'intermediate', liquidity: 'moderate' });
  expect(etfBands(.0101, .099)).toEqual({ tracking: 'investigate', liquidity: 'illiquid' });
  expect(premiumPct(11, 10)).toBe(10);
  expect(premiumPct(9, 10)).toBe(-10);
  expect(premiumPct(10, 0)).toBeUndefined();
});

it('uses five and twenty volumes and rejects truncated event windows on either side', () => {
  const values = Array.from({ length: 60 }, (_, i) => i);
  expect(volumeTrend(values)).toEqual({ avg5: 57, avg20: 49.5, relative: 57 / 49.5 });
  expect(volumeTrend(values.slice(0, 19))).toBeUndefined();
  expect(eventWindow(values, 7)).toEqual(values.slice(2, 28));
  expect(eventWindow(values.slice(1), 7)).toBeUndefined();
  for (const i of [4, 40]) expect(eventWindow(values, i)).toBeUndefined();
});

it('counts observed bars in sector windows, suppresses missing MA and selects three from each tail', () => {
  const prices = Array.from({ length: 120 }, (_, i) => i + 1);
  const s = sector(prices)!;
  expect(s.trend).toBe(1);
  expect(s.r20.value).toBeCloseTo(120 / 101 - 1);
  expect(s.r60.value).toBeCloseTo(120 / 61 - 1);
  expect(s.r120.value).toBe(119);
  expect(sector([...prices].reverse())!.trend).toBe(-1);
  expect(sector([2, 3])).toMatchObject({ r60: { bars: 2, limited: true, value: .5 }, trend: undefined });
  const proxies = new Map(prices.slice(0, 8).map(p => [String(p), [...prices.slice(0, -1), p]]));
  proxies.set('short', [1, 200]);
  expect(sectorFlowTargets(proxies)).toEqual(['8', '7', '6', '3', '2', '1']);
});

it('orders comparable momentum, flow and valuation scores and names their provider', () => {
  const scores = [0, 1, 2].map(i => ({ symbol: String(i), momentum: +(i === 1), flow: +(i === 2), discount: +(i === 0) }));
  const result = rotation(scores);
  expect(result.source).toBe('Longbridge Securities');
  expect(result.ranked.map(x => [x.symbol, x.score])).toEqual([['1', .6], ['2', .25], ['0', .15]]);
});

it('filters unchanged signals across revisions, caps each priority and keeps the footer on an empty day', () => {
  const item = { id: '1', level: 'watch' as const, revision: 2, text: 'first\nline' };
  const previous = new Map([[item.id, 2]]);
  const quiet = catalyst([item], previous);
  expect(quiet.text).toBe('⚠️ 以上数据仅供参考，不构成投资建议。');
  expect(quiet.watch).toHaveLength(0);
  const update = catalyst([{ ...item, revision: 3 }, { ...item, revision: 4 }, item], previous);
  expect(update.watch).toEqual([{ ...item, revision: 4, text: 'first line' }]);
  expect(update.sparse).toBe(true);
  const busy = catalyst(Array.from({ length: 105 }, (_, i) => ({
    ...item, level: i % 2 ? 'important' : 'watch', id: String(i),
  })), previous);
  expect(busy.watch).toHaveLength(8);
  expect(busy.important).toHaveLength(3);
  expect(busy.text.endsWith(quiet.text)).toBe(true);
});

it('bounds scan estimates per priority without making a latency guarantee', () => {
  expect(scanBudget(10, 30, 60)).toEqual({ min: 230, max: 300 });
  expect(scanBudget(1, 0, 0)).toEqual({ min: 8, max: 12 });
  expect(scanBudget(0, 1, 0)).toEqual({ min: 3, max: 4 });
  expect(scanBudget(0, 0, 1)).toEqual({ min: 1, max: 1 });
});

it('requires five nonempty brief sections and fewer than 600 segmented words', () => {
  const four = ['one', 'two', 'three', 'four'];
  expect(validBrief(four, 'en')).toBe(false);
  expect(validBrief([...four, ' '], 'en')).toBe(false);
  expect(validBrief([...four, 'word '.repeat(595)], 'en')).toBe(true);
  expect(validBrief([...four, 'word '.repeat(596)], 'en')).toBe(false);
  expect(validBrief([...four, '上海市场。'.repeat(600)], 'zh')).toBe(false);
});
