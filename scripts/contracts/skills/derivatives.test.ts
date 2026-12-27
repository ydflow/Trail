import { expect, it } from 'bun:test';
import type { Kline } from '@finagent/core';
import { dailyVolatility } from '../../../packages/shared/src/agent/answer-block-emitter.ts';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import { atExpiry, historicalVolatility, parseOption, putSkew, skew25, smile, volChecks, type Leg } from '../../../skills/longbridge-derivatives/scripts/derivatives.ts';

it('parses the compact Longbridge strike and a padded strike without assuming an eight digit suffix', () => {
  for (const code of ['AAPL240119C190000', 'AAPL240119C00190000']) {
    expect(parseOption(code)).toEqual({ ticker: 'AAPL', expiry: '2024-01-19', kind: 'call', strike: 190 });
  }
  expect(parseOption('TSLA240229P0051250')?.strike).toBe(51.25);
  for (const code of ['AAPL230229C5000', 'AAPL240119X190000', 'AAPL240119P0', 'AAPL.US']) {
    expect(parseOption(code)).toBeUndefined();
  }
});

const leg: Leg = { side: 'long', kind: 'call', strike: 100, premium: 2, contracts: 1, multiplier: 1 };

it('checks all four signed payoffs at, through and outside the strike, including unbounded tails', () => {
  for (const kind of ['call', 'put'] as const) {
    const buy = atExpiry([{ ...leg, kind }]);
    const sell = atExpiry([{ ...leg, kind, side: 'short' }]);
    expect([90, 100, 110].map(buy.pnl)).toEqual(kind === 'call' ? [-2, -2, 8] : [8, -2, -2]);
    for (const spot of [0, 1, 99, 101, 250]) expect(buy.pnl(spot)).toBe(-sell.pnl(spot));
    expect(sell.zeros).toEqual(kind === 'call' ? [102] : [98]);
    expect(sell.maxLoss).toBe(kind === 'call' ? Infinity : 98);
  }
  expect(atExpiry([{ ...leg, premium: 0 }]).flat).toEqual([[0, 100]]);
  expect(() => atExpiry([{ ...leg, contracts: 0 }])).toThrow('Invalid leg');
  expect(() => atExpiry([leg]).pnl(-1)).toThrow('Invalid spot');
});

it('recomputes all eight answers for the asymmetric four-leg stress case with missing vega', () => {
  const scaled = { ...leg, contracts: 2, multiplier: 100, vega: 0.1 };
  const result = atExpiry([
    { ...scaled, kind: 'put', strike: 86, premium: 0.6, delta: -0.08, theta: -0.01 },
    { ...scaled, kind: 'put', side: 'short', strike: 95, premium: 2.1, delta: -0.30, theta: -0.04 },
    { ...scaled, side: 'short', strike: 105, premium: 1.8, delta: 0.27, theta: -0.035 },
    { ...scaled, strike: 111, premium: 0.5, delta: 0.09, theta: -0.015, vega: undefined },
  ]);
  expect(result.greek('vega')).toBeUndefined();
  expect(result.zeros).toHaveLength(2);
  expect(scoreSkillCase('longbridge-derivatives', {
    netPremium: result.premium, lowerBreakEven: result.zeros[0], upperBreakEven: result.zeros[1],
    pnlAt90: result.pnl(90), pnlAt115: result.pnl(115), maxLoss: result.maxLoss,
    netDelta: result.greek('delta'), netTheta: result.greek('theta'),
  }).errors).toEqual({});
  for (const p of result.zeros) expect(result.pnl(p)).toBeCloseTo(0);
  expect(result.pnl(0)).toBeCloseTo(result.pnl(86));
  expect(result.pnl(111)).toBeCloseTo(result.pnl(200));
  for (const p of [95, 100, 105]) expect(result.pnl(p)).toBeCloseTo(result.maxGain);
});

it('keeps daily simple-return risk separate from annualized sample log volatility and skips short histories', () => {
  const prices = Array.from({ length: 61 }, (_, i) => i % 2 ? 110 : 100);
  const bars: Kline[] = prices.map((close, i) =>
    ({ symbol: '600519.SH', timestamp: i + 1, close, high: close, low: close, open: close, volume: 10 }));
  expect(dailyVolatility(bars.reverse())).toBeCloseTo((0.1 + 1 / 11) / 2, 10);
  expect(historicalVolatility(prices)?.annual).toBeCloseTo(Math.log(1.1) * Math.sqrt(252 * 60 / 59), 10);
  expect(historicalVolatility(prices.slice(0, 19))).toBeUndefined();
  for (const n of [20, 59, 60]) expect(historicalVolatility(prices.slice(0, n))?.indicative).toBe(n < 60);
  expect(() => historicalVolatility([0, ...prices])).toThrow('Invalid prices');
});

it('tests the illustrative vol and hedge thresholds on both sides without fabricating zero ratios', () => {
  expect(volChecks(22, 20, 20, -0.05)).toEqual({ term: false, relative: 'inside', deltaOutside: false });
  expect(volChecks(26, 20, 20, 0.05)).toEqual({ term: true, relative: 'inside', deltaOutside: false });
  expect(volChecks(26.1, 20, 20, -0.051)).toEqual({ term: true, relative: 'high', deltaOutside: true });
  expect(volChecks(16, 20, 20, 0).relative).toBe('inside');
  expect(volChecks(15.9, 20, 20, 0).relative).toBe('low');
  expect(volChecks(20, 0, 0, 0, 0.1)).toEqual({ term: undefined, relative: undefined, deltaOutside: false });
});

it('keeps both sides of a single expiry aligned and distinguishes ATM skew from 25-delta skew', () => {
  const rows = [105, 90, 95, 110, 100].map(strike => ({ strike, call: strike / 5, put: 120 - strike }));
  const chain = smile(rows)!;
  expect(chain.map(r => r.strike)).toEqual([90, 95, 100, 105, 110]);
  expect(chain[0]).toEqual({ strike: 90, put: 30, call: 18 });
  expect(putSkew(chain[0]!.put, chain[2]!.put)).toBe(10);
  const put25 = { delta: -0.25, iv: 24, expiry: '2026-01-16' };
  const call25 = { delta: 0.25, iv: 21, expiry: '2026-01-16' };
  expect(skew25(put25, call25)).toBe(3);
  expect(skew25(put25, { ...call25, expiry: '2026-02-20' })).toBeUndefined();
  expect(skew25({ ...put25, delta: -0.5 }, call25)).toBeUndefined();
  expect(putSkew(NaN, 0.25)).toBeUndefined();
  expect(smile(rows.slice(1))).toBeUndefined();
  expect(smile([...rows.slice(1), rows[2]!])).toBeUndefined();
});
