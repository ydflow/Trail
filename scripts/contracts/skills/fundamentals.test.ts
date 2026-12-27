import { expect, it } from 'bun:test';
import { parseCalcIndexResponse, parseMarketTemperatureResponse } from '../../../packages/longbridge-tools/src/parser.ts';
import {
  behavioralCues, enterpriseMultiples, financialChecks, pbResidual, rankSeries, readConstituents,
  relativeBucket, relativeValuation, scoreUniverse, screen, shareholders, smallCap, sumOfParts, valuationReportIssues,
} from '../../../skills/longbridge-fundamentals/scripts/fundamentals.ts';

it('uses actual calc-index turnover and market temperature, with independent behavioral flags', () => {
  const q = parseCalcIndexResponse('[{"symbol":"600519.SH","turnover_rate":"3.5"}]');
  const { temperature } = parseMarketTemperatureResponse('[{"field":"Temperature","value":"81"}]');
  const sector = [-9, -8, -5, -2, 0, 1, 2, 3, 4, 9];
  expect(behavioralCues(-9, sector, temperature, true, q.turnoverRate, 3)).toEqual({
    reversal: true, herding: true, spike: true,
  });
  expect(behavioralCues(-8, sector, 80, true, q.turnoverRate, 3.5)).toEqual({
    reversal: false, herding: false, spike: false,
  });
  expect(behavioralCues(-8, [], 90, false)).toEqual({ reversal: false, herding: false, spike: undefined });
});

it('keeps empty shareholder lists empty, selects the top three and flags both directions outside ten percent', () => {
  const records = [2, 3, 10, 12, 6].map((holding, i) => ({ holding, changePct: [-10.1, 10, -10, 10.2, 0][i] }));
  expect(shareholders([], 'all')).toBeUndefined();
  expect(shareholders(records, 'all')!.top.map(x => x.holding)).toEqual([12, 10, 6]);
  expect(shareholders(records, 'all')!.changes.map(x => x.holding)).toEqual([2, 12]);
  expect(shareholders(records, 'recent')!.changes).toEqual([]);
});

it('reconciles dividends, noncash costs, working capital and closing cash before computing DuPont and accruals', () => {
  const x = { sales: 1000, netIncome: 100, avgAssets: 800, avgEquity: 500, dividends: 20, otherRetained: -2,
    retainedChange: 78, nonCash: 30, workingCapitalIncrease: 50, operatingCash: 80, cashChange: -20,
    cashFlowChange: -20.01, tolerance: 0.02 };
  expect(financialChecks(x)).toEqual({ retained: true, operating: true, cash: true, roe: 0.2, accrual: 0.025 });
  expect(financialChecks({ ...x, retainedChange: 100, operatingCash: 130, cashFlowChange: 20, avgAssets: 0 }))
    .toEqual({ retained: false, operating: false, cash: false, roe: undefined, accrual: undefined });
});

it('separates A-share and USD thresholds and refuses an unconverted HK market cap', () => {
  expect(smallCap(undefined, 1e9, 'USD', 31, 16)).toBeUndefined();
  expect(smallCap('HK', 8e9, 'HKD', 31, 16)).toBeUndefined();
  for (const market of ['CN', 'HK', 'US'] as const) {
    const [limit, currency] = market === 'CN' ? [50e9, 'CNY'] as const : [10e9, 'USD'] as const;
    expect(smallCap(market, limit - 1, currency, 31, 16)).toBe(true);
    expect(smallCap(market, limit, currency, 31, 16)).toBe(false);
    expect(smallCap(market, 1e9, currency, 30, 16)).toBe(false);
    expect(smallCap(market, 1e9, currency, 31, 15)).toBe(false);
  }
});

it('uses the stocks collection, applies strict value thresholds and respects missing optional fields', () => {
  const c = { symbol: '600519.SH', pe: 19, pb: 1.9, roe: 11, yieldPct: 2 };
  expect(readConstituents({ stocks: [{ symbol: c.symbol }] })).toEqual(['600519.SH']);
  expect(() => readConstituents({ list: [c] })).toThrow();
  expect(screen(c, 'CN')).toBe(true);
  expect(screen({ ...c, pe: 20 }, 'US')).toBe(true);
  expect(screen({ ...c, pe: 25 }, 'US')).toBe(false);
  for (const patch of [{ pe: 20 }, { pe: -2 }, { pb: 2 }, { roe: 10 }, { peRank: 50 }, { margin: 20 }]) {
    expect(screen({ ...c, ...patch }, 'HK')).toBe(false);
  }
  expect(screen(c, 'CN', true)).toBe(false);
  expect(screen({ ...c, yieldPct: 2.1, peRank: 49.99, margin: 20.01 }, 'CN', true)).toBe(true);
  const better = { symbol: '000001.SZ', pe: 9, pb: 1, roe: 15, yieldPct: 3 };
  expect(scoreUniverse([c, better])).toEqual([{ symbol: better.symbol, score: 2 }, { symbol: c.symbol, score: 1 }]);
  for (const patch of [{ pe: 10 }, { pb: 1 }, { roe: 12 }, { yieldPct: 4 }]) {
    expect(scoreUniverse([c, { ...c, symbol: '700.HK', ...patch }])[0]!.score).toBe(1.25);
  }
});

it('keeps market value and net debt on one basis and avoids duplicate holding-company cash', () => {
  expect(enterpriseMultiples(1000, 300, 100, 50, 100, 25, 250)).toEqual({ ev: 1250, evToEbitda: 10, evToGrossProfit: 5 });
  expect(enterpriseMultiples(1000, 300, 100, 0, -50, 50, 0).evToGrossProfit).toBeUndefined();
  const parts = [{ value: 150, includesCash: false }, { value: 300, includesCash: false }];
  expect(sumOfParts(parts, 40, 60)).toBe(470);
  expect(() => sumOfParts([{ value: 510, includesCash: true }], 40, 60)).toThrow('duplicate cash');
});

it('calculates comparable premiums, PE bands and PB residuals, suppressing sparse percentiles', () => {
  const history = [8, 10, 12], peers = [15, 20, 10, 30, 25];
  expect(relativeValuation(12, history, peers, 12)).toEqual({
    premium: -0.4, band: { mean: 10, sd: 2 }, position: 'inside', pct: 20, snapshot: 12, sparse: false,
  });
  expect(relativeValuation(8, history, peers, 12)?.position).toBe('inside');
  expect(relativeValuation(7.9, history, peers, 12)?.position).toBe('below');
  expect(relativeValuation(12.1, history, peers, 12)?.position).toBe('above');
  expect(relativeValuation(10, history, [], 12)).toMatchObject({ pct: undefined, premium: undefined });
  expect(relativeValuation(10, history, peers.slice(1), 12)).toMatchObject({ sparse: true, pct: undefined });
  expect(relativeValuation(10, history, peers, 11)).toMatchObject({ band: undefined, pct: undefined });
  expect([32, 33, 67, 68].map(relativeBucket)).toEqual(['low', 'mid', 'mid', 'high']);
  expect(pbResidual([1, 2, 3], [2, 4, 6], { roe: 2.5, pb: 6 })).toBeCloseTo(1);
  expect(pbResidual([1, 2, 3], [2, 4, 6], { roe: 2.5, pb: 4 })).toBeCloseTo(-1);
});

it('validates all four timestamped rank fields without inferring a buy signal from a rank direction', () => {
  const p = { timestamp: 12, pe: { rank: 1, total: 10 }, pb: { rank: 5, total: 10 }, ps: null, dvd: { rank: 10, total: 10 } };
  expect(rankSeries([p, { ...p, timestamp: 5 }])[0]).toEqual({ timestamp: 5, pe: 100, pb: 60, ps: undefined, dvd: 10 });
  for (const r of [0, 1.5, 11]) expect(() => rankSeries([{ ...p, pe: { rank: r, total: 10 } }])).toThrow();
  expect(() => rankSeries([p, p])).toThrow('timestamp');
});

it('requires disclosed gaps, cyclical caveats, attribution and a disclaimer for Longbridge valuation drafts', () => {
  const report = { snapshot: 'PE 12', history: '数据不足', industry: '缺少同业', cyclic: true,
    caveat: '注意周期位置', source: '长桥证券', disclaimer: '仅供参考，不构成投资建议。' };
  expect(valuationReportIssues(report)).toEqual([]);
  expect(valuationReportIssues({ ...report, history: '', industry: '', caveat: '', source: '', disclaimer: '' }))
    .toEqual(['history', 'industry', 'cycle', 'attribution', 'disclaimer']);
});
