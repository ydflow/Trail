import { it, expect } from 'bun:test';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import { createFullRegistry } from '../../../packages/shared/src/capabilities/index.ts';
import { CapabilityExecutor } from '../../../packages/shared/src/capabilities/executor.ts';
import type { CapabilityFetchers } from '../../../packages/shared/src/capabilities/fetchers.ts';
import type { Kline } from '@finagent/core';
import { allocation, efficiencyGap, twoAssetFrontier } from './allocation.ts';
import {
  alignDaily, attribute, betaStress, diagnose, drift, factors, momentumRank, pairRisk, risk, tilt, weighted,
} from './portfolio.ts';

it('loads account positions and requests 253 prices concurrently through the real registry and executor', async () => {
  const symbols = ['600519.SH', '000001.SZ', '300750.SZ'];
  let running = 0, peak = 0;
  const calls: unknown[] = [];
  const fetchers = {
    getAccountPositions: async () => symbols.map(symbol => ({ symbol, name: symbol, quantity: 1 })),
    getKline: async (request) => {
      calls.push(request);
      peak = Math.max(++running, peak);
      await Bun.sleep(2);
      running--;
      return Array.from({ length: request.limit! }, (_, i) => ({
        timestamp: 1_700_000_000 + i * 86400, symbol: request.symbol, close: 10 + i,
        open: 10, high: 10 + i, low: 10, volume: 100,
      }));
    },
  } satisfies Partial<CapabilityFetchers>;
  const registry = createFullRegistry(fetchers as CapabilityFetchers);
  const positions = await registry.get('portfolio.positions')!.execute({}, {});
  const cap = registry.get('market.kline')!;
  const series = await new CapabilityExecutor().runAll((positions.data as { symbol: string }[]).map(({ symbol }) =>
    ({ cap, input: { symbol, period: '1d', limit: 253 } })), { concurrency: 2 });
  expect(peak).toBe(2);
  expect(calls).toEqual(symbols.map(symbol => ({ symbol, period: '1d', limit: 253 })));
  const candles = series.map(x => x.result!.data as Kline[]);
  const daily = alignDaily(candles)!;
  expect(daily[0]).toHaveLength(252);
  expect(alignDaily(candles.map(rows => rows.slice(1)))![0]).toHaveLength(251);
  candles[1]![40]!.timestamp++;
  expect(alignDaily(candles)).toBeUndefined();
  expect(alignDaily([])).toBeUndefined();
});

it('reconstructs eight blind Brinson answers, signed sector attribution and the active return identity', () => {
  const x = attribute([
    { symbol: '消费', p: .5, b: .3, rp: 8, rb: 5 },
    { symbol: '制造', p: .3, b: .4, rp: -1, rb: 2 },
    { symbol: '公用', p: .2, b: .3, rp: 4, rb: -2 },
  ]);
  expect(scoreSkillCase('longbridge-portfolio', {
    portfolioPct: x.portfolio, benchmarkPct: x.benchmark, activePp: x.active,
    allocationPp: x.allocation, selectionPp: x.selection, interactionPp: x.interaction,
    manufacturingAllocationPp: x.detail[1]!.allocation, canFitTiming: !!factors([x.portfolio], [x.benchmark], [0]),
  }).errors).toEqual({});
  expect(x.source).toBe('Longbridge Securities');
  expect(x.selection + x.interaction + x.allocation).toBeCloseTo(x.active, 12);
  expect(() => attribute([{ symbol: 'partial', p: .5, b: 1, rp: 8, rb: 5 }])).toThrow();
});

it('recovers known excess-return coefficients and t statistics with orthogonal noise and rejects singular fits', () => {
  const xs = [-2, -1, 0, 1, 2].map(x => x / 100);
  const noise = [.001, -.002, 0, .002, -.001];
  const portfolio = xs.map((x, i) => .004 + 1.3 * x + 3 * x ** 2 + noise[i]!);
  const market = xs.map(x => x + .001);
  const rf = xs.map(() => .001);
  for (const z of [undefined, xs.map(x => x ** 2 * 100)]) {
    const model = factors(portfolio, market, rf, z)!;
    expect(model.alpha).toBeCloseTo(.003, 10);
    expect(model.beta).toBeCloseTo(1.3, 10);
    expect(model.second).toBeCloseTo(z ? .03 : 3, 10);
    expect(model.betaT).toBeCloseTo(1.3 / Math.sqrt(.005), 8);
    expect(model.alphaT).toBeCloseTo(.003 / Math.sqrt(.000005 * (.2 + 4 / 14)), 8);
    expect(model.secondT).toBeCloseTo(3 / Math.sqrt(.000005 / 1.4e-7), 8);
  }
  expect(factors(portfolio, market, rf, xs)).toBeUndefined();
  const window = (end: number) => [...Array(60).fill(10), end];
  expect(momentumRank(window(12), [window(14), window(12), window(8)])).toBe(2);
  expect(momentumRank(window(12).slice(1), [])).toBeUndefined();
});

it('tests weighted and equal returns, historical and normal left tails, drawdown, Sharpe and Calmar', () => {
  expect(weighted([[1, 2], [3, 1]])).toEqual([2, 1.5]);
  expect(weighted([[1, 2], [3, 1]], [.25, .75])).toEqual([2.5, 1.25]);
  expect(() => weighted([[1], [1, 2]])).toThrow();
  const series = Array.from({ length: 100 }, (_, i) => i / 1000 - .05);
  const r = risk(series, .04)!;
  if (!('expected' in r)) throw new Error('unexpected short history');
  expect(r.limited).toBe(true);
  expect(r.v95).toBeCloseTo(-.04505, 9);
  expect(r.v99).toBeCloseTo(-.04901, 9);
  expect(r.shortfall).toBeCloseTo(-.048);
  const sd = Math.sqrt(100 * 101 / 12) / 1000;
  expect(r.normal95).toBeCloseTo(-.0005 - 1.645 * sd);
  expect(r.volatility).toBeCloseTo(sd * Math.sqrt(252));
  expect(r.sharpe).toBeCloseTo((-.126 - .04) / r.volatility);
  expect(r.calmar).toBeCloseTo(-.126 / r.drawdown);
  expect(risk([.5, -.2, -.1, ...Array(249).fill(0)], .04)).toMatchObject({
    limited: false, observations: 252, drawdown: expect.closeTo(.28, 10),
  });
  expect(risk(Array(59).fill(.01), 0)).not.toHaveProperty('expected');
  expect(risk(Array(60).fill(0), 0)).toMatchObject({ sharpe: undefined, calmar: undefined, shortfall: undefined });
});

it('uses the trailing 60 returns for correlations and beta shocks and avoids zero-variance results', () => {
  const x = Array.from({ length: 60 }, (_, i) => (i % 2 ? 1 : -1) / 100);
  const y = x.map((v, i) => .8 * v + (i % 4 < 2 ? .006 : -.006));
  const z = x.map(v => 1.5 * v - .001);
  const matrix = pairRisk([x, y, z, Array(60).fill(0)])!;
  expect(matrix[0]![1]!.r).toBeCloseTo(.8, 10);
  expect(matrix[0]![1]!.high).toBe(false);
  expect(matrix[0]![2]!.high).toBe(true);
  expect(matrix[0]![3]!.r).toBeUndefined();
  expect(pairRisk([x.slice(1), z])).toBeUndefined();
  expect(betaStress([.4, ...z], [.03, ...x], -.2)).toBeCloseTo(-.3);
  expect(betaStress(z, x, -.2, .6)).toBeCloseTo(-.12);
  expect(betaStress([], x, -.2)).toBeUndefined();
});

it('solves unconstrained minimum variance and tangency, inverse volatility and discrete feasible gaps', () => {
  const x = Array.from({ length: 252 }, (_, i) => .001 + (i % 2 ? .01 : -.01));
  const y = x.map((_, i) => .002 + (i % 4 < 2 ? .02 : -.02));
  const result = allocation([x, y], 0)!;
  expect(result.expected[0]).toBeCloseTo(.252, 10);
  expect(result.matrix[0]![0]).toBeCloseTo(.01 ** 2 * 252 ** 2 / 251, 10);
  expect(result.matrix[0]![1]).toBeCloseTo(0, 10);
  expect(result.minimum![0]).toBeCloseTo(.8, 10);
  expect(result.tangency![0]).toBeCloseTo(2 / 3, 10);
  expect(result.inverseVol![1]).toBeCloseTo(1 / 3, 10);
  expect(allocation([x, x], .04)!.minimum).toBeUndefined();
  expect(allocation([x.slice(0, 59)], 0)).toBeUndefined();
  const feasible = twoAssetFrontier([x, y]);
  expect(feasible[0]!.weights[0]).toBeCloseTo(.8);
  expect(efficiencyGap(feasible[0]!, feasible)).toBe(0);
  expect(efficiencyGap({ volatility: .1, expected: .1 }, [{ volatility: .4, expected: .5 }])).toBeCloseTo(.5);
  expect(efficiencyGap(feasible[0]!, [])).toBeUndefined();
});

it('uses Trail FX valuation, aggregates repeated symbols, separates cash and reports omitted holdings', () => {
  const lots = Array.from({ length: 11 }, (_, i) =>
    ({ symbol: 'T' + i + '.US', fx: 7, price: i + 1, quantity: 1, currency: 'USD' }));
  lots.push({ ...lots[0]!, price: 4 }, { symbol: 'CASH', fx: 1, currency: 'CNY', price: 1, quantity: 210 });
  const x = { source: 'manual' as const, at: '2026-01-01', lots };
  const result = diagnose(x, new Map([['T10.US', 'industry']]))!;
  expect(result.topFivePct).toBeCloseTo(45);
  expect(result.industry.get('industry')).toBeCloseTo(11);
  expect(result.industry.get('unknown')).toBeCloseTo(59);
  expect(result.currencies.get('USD')).toBeCloseTo(70);
  expect(result.cashPct).toBeCloseTo(30);
  expect(result.topTen).toHaveLength(10);
  expect(result.omitted).toBe(1);
  expect(diagnose({ ...x, lots: [{ ...lots[0]!, fx: undefined }] }, new Map())).toBeUndefined();
  expect(tilt(10e9, 15, .03)).toEqual({ large: false, value: false });
  expect(tilt(10e9 + 1, 14, .02)).toEqual({ large: true, value: true });
  expect(tilt(undefined, -1, .031)).toEqual({ large: undefined, value: true });
});

it('computes signed drift, truncates to tradable lots and reports residual and nonnegative cost', () => {
  expect(drift(100000, 35000, .3, 20, 100)).toEqual({
    current: .35, goal: 30000, difference: -5000, quantity: -200, residual: -1000, estimatedCost: 2, flagged: false,
  });
  expect(drift(100000, 24000, .3, 20, 100, .001)).toMatchObject({ quantity: 300, estimatedCost: 6, flagged: true });
  expect(drift(100000, 24000, .3, 80, 100)).toMatchObject({ quantity: 0, estimatedCost: 0, residual: 6000 });
  expect(() => drift(1000, 50, .25, 0, 100)).toThrow();
});

it('retains the prior close in packaged history commands for risk, attribution and correlation', async () => {
  const { root, exampleCommands } = await import('./cli.ts');
  for (const file of ['risk-return', 'risk-analysis', 'asset-allocation', 'performance-attribution', 'portfolio-diagnosis']) {
    const body = await Bun.file(root + '/longbridge-portfolio/references/' + file + '.md').text();
    const samples = exampleCommands(body).filter(s => s.startsWith('longbridge kline ') && !s.includes('--help'));
    expect(samples.length, file).toBe(file === 'performance-attribution' ? 2 : 1);
    for (const line of samples) expect(line).toContain('--count ' + (file === 'portfolio-diagnosis' ? 61 : 253));
  }
});
