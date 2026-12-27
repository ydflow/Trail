import { expect, it } from 'bun:test';
import { fitLine } from '../../../skills/series.ts';
import {
  blend, comparableDeal, comparableValues, costOfCapital, dcf, equityBridge, historicalCash, perpetuity,
  project, scenarios, sensitivity, transaction, valuationFlags, type Forecast,
} from '../../../skills/longbridge-fundamentals/scripts/valuation.ts';

const model: Forecast = { fcff: [100, 110], wacc: 0.1, timing: 'midyear', terminal: { growth: 0.02, cap: 0.03 } };
const bridge = { debt: 300, cash: 100, dilutedShares: 10 };

it('separates operating cash less capex from a bottom-up unlevered forecast with working capital', () => {
  const cash = historicalCash([120, 130, 141].map(operating => ({ operating, capexOutflow: 20 })));
  expect(cash.series).toEqual([100, 110, 121]);
  expect(cash.growth).toBeCloseTo(0.1);
  expect(historicalCash([{ operating: 1, capexOutflow: 2 }, { operating: 3, capexOutflow: 1 }]).growth).toBeUndefined();
  expect(() => historicalCash([{ operating: 2, capexOutflow: -1 }])).toThrow();
  const activity = { units: 50, unitPrice: 20, cogsRate: 0.4, researchRate: 0.12, otherOpex: 80,
    tax: 0.25, depreciation: 30, capex: 50, changeInWorkingCapital: 20 };
  expect(project(activity)).toEqual({ revenue: 1000, cogs: 400, research: 120, ebit: 400, nopat: 300, fcff: 260 });
  expect(project({ ...activity, changeInWorkingCapital: -20 }).fcff).toBe(300);
});

it('estimates beta from aligned observations and applies the debt tax shield exactly once', () => {
  const index = Array.from({ length: 250 }, (_, i) => (i % 11 - 5) / 100);
  const beta = fitLine(index, index.map(x => 0.003 + x * 1.2))!.slope;
  expect(beta).toBeCloseTo(1.2);
  expect(fitLine([0, 0], [1, 2])).toBeUndefined();
  const p = { debt: 200, marketCap: 800, interest: 10, riskFree: 0.04, beta, premium: 0.05, tax: 0.25 };
  const k = costOfCapital(p);
  expect(k.wd).toBe(0.2);
  expect(k.rd).toBe(0.05);
  expect(k.re).toBeCloseTo(0.1);
  expect(k.wacc).toBeCloseTo(0.0875);
  expect(costOfCapital({ ...p, debt: 0, interest: 0 }).wacc).toBeCloseTo(0.1);
  expect(() => costOfCapital({ ...p, debt: 0 })).toThrow();
});

it('discounts the terminal once at year end under both timing conventions and crosses the equity bridge once', () => {
  const mid = dcf(model)!;
  expect(mid.tv).toBeCloseTo(1402.5);
  expect(mid.terminalPV).toBeCloseTo(1402.5 / 1.21);
  expect(mid.enterprise).toBeCloseTo(100 / Math.sqrt(1.1) + 110 / 1.1 ** 1.5 + 1402.5 / 1.21);
  expect(mid.terminalShare).toBeCloseTo(mid.terminalPV / mid.enterprise);
  const annual = dcf({ ...model, timing: 'year-end', terminal: { ebitda: 120, multiple: 8 } })!;
  expect(annual.tv).toBe(960);
  expect(annual.enterprise).toBeCloseTo(100 / 1.1 + (110 + 960) / 1.21);
  expect(equityBridge(1200, bridge)).toEqual({ equity: 1000, price: 100, netDebt: 200 });
  expect(equityBridge(1200, { ...bridge, minority: 50, otherNonOperating: 30 }).price).toBe(98);
  expect(() => equityBridge(1200, { ...bridge, dilutedShares: 0 })).toThrow();
  expect(dcf({ ...model, wacc: 0.02 })).toBeUndefined();
  expect(dcf({ ...model, terminal: { growth: 0.04, cap: 0.03 } })).toBeUndefined();
  expect(perpetuity(4, 0.1, 0.02)).toBe(50);
  expect(perpetuity(4, 0.02, 0.02)).toBeUndefined();
  // @ts-expect-error An equity discount rate is not a WACC field on an FCFF model.
  const wrongRate: Forecast = { fcff: [100], costOfEquity: 0.08, terminal: { growth: 0, cap: 0.03 }, timing: 'year-end' };
  expect(dcf(wrongRate)).toBeUndefined();
});

it('varies WACC and terminal growth independently, leaving invalid sensitivity cells blank', () => {
  const grid = sensitivity(model, [0.08, 0.09, 0.1], [0.02, 0.025, 0.03], 0.03);
  expect(grid.map(row => row.length)).toEqual([3, 3, 3]);
  for (const row of grid) {
    expect(row[0]!).toBeLessThan(row[1]!);
    expect(row[1]!).toBeLessThan(row[2]!);
  }
  for (const column of [0, 1, 2]) {
    expect(grid[0]![column]!).toBeGreaterThan(grid[1]![column]!);
    expect(grid[1]![column]!).toBeGreaterThan(grid[2]![column]!);
  }
  expect(sensitivity(model, [0.02], [0.02, 0.05], 0.03)).toEqual([[undefined, undefined]]);
});

it('pairs the 50 bp steps with ordered peer quartiles and checks method divergence without forcing a price', () => {
  const scenario = scenarios(0.1, [12, 8, 14, 10, 16]);
  expect(scenario.map(x => x.multiple)).toEqual([10, 12, 14]);
  [0.105, 0.1, 0.095].forEach((w, i) => expect(scenario[i]!.wacc).toBeCloseTo(w));
  for (const price of [70, 130]) expect(valuationFlags(100, price, 0.5, [105, 108]).divergence).toBe(false);
  expect(valuationFlags(100, 130.01, 0.751, [120, 80])).toMatchObject({
    divergence: true, reviewTerminal: true, outsideBand: true, mixed: true,
  });
  expect(valuationFlags(80, 100, 0.7, [100, 90])).toMatchObject({ outsideBand: false, safety: 0.2, mixed: false });
  expect(valuationFlags(100, 0, 0.75, [])).toMatchObject({ safety: undefined, reviewTerminal: false });
});

it('computes comparable multiples after the two-sigma screen and derives transaction EV and premium', () => {
  const peer = comparableValues([8, 9, 10, 11, 12, 1000], [8, 9, 10], 4, 100, bridge);
  expect(peer).toEqual({ pe: 40, ev: 70 });
  expect(comparableValues([10], [5], -2, 0, bridge)).toEqual({ pe: undefined, ev: undefined });
  expect(transaction({ equity: 1000, cash: 100, debt: 300, sales: 600, ebitda: 120, offer: 25, unaffected: 20 }))
    .toEqual({ enterprise: 1200, sales: 2, ebitda: 10, premium: 0.25 });
  expect(comparableDeal(0.5, 3, 3)).toBe(true);
  expect(comparableDeal(2, 5, 5)).toBe(true);
  for (const [size, age] of [[0.49, 1], [2.01, 5], [1, 5.1], [1, -1]]) {
    expect(comparableDeal(size!, age!, 5)).toBe(false);
  }
});

it('requires weights to reconcile and excludes unavailable transaction evidence', () => {
  const estimates = { dcf: 120, peers: 100 };
  expect(blend(estimates, [0.6, 0.4, 0])).toBe(112);
  expect(blend(estimates, [0.5, 0.3, 0.2])).toBeUndefined();
  const all = { ...estimates, deals: 80 };
  expect(blend(all, [0.5, 0.25, 0.25])).toBe(105);
  expect(blend(all, [0.4, 0.4, 0.2])).toBe(104);
  for (const weights of [[0.61, 0.39, 0], [0.4, 0.41, 0.19], [0.4, 0.34, 0.26], [0.5, 0.3, 0.1]] as const) {
    expect(blend(all, [...weights])).toBeUndefined();
  }
});

it('preserves the calculated cost of capital outside sample discount-rate ranges', () => {
  const unlevered = { debt: 0, marketCap: 900, interest: 0, tax: 0.25, premium: 0.05 };
  expect(costOfCapital({ ...unlevered, riskFree: 0.02, beta: 0.8 }).wacc).toBeCloseTo(0.06);
  expect(costOfCapital({ ...unlevered, riskFree: 0.05, beta: 1.8 }).wacc).toBeCloseTo(0.14);
});
