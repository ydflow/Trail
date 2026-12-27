import { it, expect } from 'bun:test';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import { readConstituents } from '../../../skills/longbridge-fundamentals/scripts/fundamentals.ts';
import { execution, hedge, protection, volatility, volatilityBand } from '../../../skills/longbridge-quant/scripts/quant.ts';

const order = { size: 30000, price: 20, sigma: .018, k: .012, spreadBps: 3, participation: .1,
  reference: Array.from({ length: 20 }, () => [112500, 375000, 262500]), actual: [65000, 80000, 160000] };

it('recomputes all eight execution probes from 20 reference sessions, with no carry of missed slices', () => {
  const x = execution(order);
  expect(x.adv).toBe(750000);
  expect(x.curve).toEqual([.15, .5, .35]);
  expect(x.vwap).toEqual([4500, 15000, 10500]);
  expect(x.filled).toEqual([4500, 8000, 10500]);
  expect(scoreSkillCase('longbridge-quant', { linearBps: x.linearBps, sqrtBps: x.sqrtBps, fullCostCny: x.fullCost,
    firstVwapShares: x.vwap[0], secondFilledShares: x.filled[1], unfilledShares: x.unfilled,
    twapShares: x.twap[0], canEstimateKyle: x.kyle !== undefined }).errors).toEqual({});
});

it('conserves integer share totals and handles empty volume, signed ticks and zero quantity', () => {
  for (let size = 1; size < 120; size++) {
    const x = execution({ ...order, size, actual: [0, 12, 19], tick: { priceChange: -.01, signedQuantity: -100 } });
    for (const plan of [x.vwap, x.twap]) expect(plan.reduce((s, n) => s + n)).toBe(size);
    expect(x.filled[0]).toBe(0);
    expect(x.filled[1]).toBeLessThanOrEqual(1);
    expect(x.unfilled + x.filled.reduce((s, n) => s + n)).toBe(size);
    expect(x.kyle).toBeCloseTo(.0001, 8);
  }
  expect(execution({ ...order, tick: { priceChange: 0, signedQuantity: 0 } }).kyle).toBeUndefined();
  expect(() => execution({ ...order, reference: [[0, 0, 0]] })).toThrow();
  expect(() => execution({ ...order, actual: [] })).toThrow();
});

it('uses weighted beta, multiplier and integer contract residuals under two shocks', () => {
  const x = hedge([{ weight: .6, beta: 1.5 }, { weight: .4, beta: .5 }], 1e6, 2000, 100);
  expect(x.beta).toBeCloseTo(1.1);
  expect(x.contracts).toBeCloseTo(5.5);
  expect(x.stress[0]!.unhedged).toBeCloseTo(890000);
  expect(x.stress[1]!.unhedged).toBeCloseTo(780000);
  expect(x.stress[0]!.hedged).toBeCloseTo(990000);
  expect(x.stress[1]!.hedged).toBeCloseTo(980000);
  expect(() => hedge([{ weight: .6, beta: 1.5 }], 1000, 30, 10)).toThrow();
});

it('checks put protection below, at and above strike and offsetting collar premiums', () => {
  expect(protection(80, 95, 3)).toEqual({ floor: 92, netCost: 3, protected: 92, efficiency: 5 });
  expect(protection(95, 95, 3).protected).toBe(92);
  expect(protection(101, 95, 3).protected).toBe(98);
  expect(protection(120, 95, 3, { strike: 110, premium: 3 })).toEqual({
    floor: 95, netCost: 0, protected: 110, efficiency: undefined,
  });
});

it('reads the constituent stocks key and checks 20 and 60 return windows without external libraries', () => {
  expect(readConstituents({ stocks: [{ symbol: '600519.SH' }] })).toEqual(['600519.SH']);
  expect(() => readConstituents({ symbols: ['600519.SH'] })).toThrow();
  const prices = Array.from({ length: 253 }, (_, i) => i === 252 ? 110 : 100);
  const r = volatility(prices)!;
  expect(r.hv20).toBeCloseTo(Math.log(1.1) * Math.sqrt(252 / 20));
  expect(r.hv60).toBeCloseTo(Math.log(1.1) * Math.sqrt(252 / 60));
  expect(r.percentile).toBeCloseTo(232.5 / 233, 9);
  expect(r.band).toBe('high');
  expect(volatility(prices.slice(-60))).toBeUndefined();
  expect(volatility(prices.slice(-61))!.percentile).toBeUndefined();
  expect(volatility(Array(253).fill(10))!.band).toBe('neutral');
  expect([.249, .25, .75, .751].map(volatilityBand)).toEqual(['low', 'neutral', 'neutral', 'high']);
});
