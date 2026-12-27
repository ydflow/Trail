import { deviation, fitLine, mean, median, ratio } from '../../series.ts';

export function financialChecks(x: {
  netIncome: number; sales: number; avgAssets: number; avgEquity: number; operatingCash: number;
  retainedChange: number; dividends: number; otherRetained: number; nonCash: number;
  workingCapitalIncrease: number; cashFlowChange: number; cashChange: number; tolerance: number;
}) {
  if (!Object.values(x).every(Number.isFinite) || x.tolerance < 0) throw new RangeError('Invalid statements');
  const margin = ratio(x.netIncome, x.sales);
  const turnover = ratio(x.sales, x.avgAssets);
  const leverage = ratio(x.avgAssets, x.avgEquity);
  const same = (a: number, b: number) => Math.abs(a - b) <= x.tolerance;
  return {
    retained: same(x.retainedChange, x.netIncome - x.dividends + x.otherRetained),
    operating: same(x.operatingCash, x.netIncome + x.nonCash - x.workingCapitalIncrease),
    cash: same(x.cashFlowChange, x.cashChange),
    roe: margin !== undefined && turnover !== undefined && leverage !== undefined ? margin * turnover * leverage : undefined,
    accrual: ratio(x.netIncome - x.operatingCash, x.avgAssets),
  };
}

export function shareholders(rows: { holding: number; changePct?: number }[], range: 'all' | 'recent') {
  if (rows.some(r => !Number.isFinite(r.holding) || r.holding < 0)) throw new Error('Invalid holding');
  if (!rows.length) return;
  return { top: [...rows].sort((a, b) => b.holding - a.holding).slice(0, 3),
    changes: range === 'all' ? rows.filter(r => Math.abs(r.changePct ?? 0) > 10) : [] };
}

export function behavioralCues(returnPct: number, sector: number[], temp: number, dominant: boolean,
  turnoverRate?: number, spikeLevel?: number) {
  const bottom = ratio(sector.filter(x => x <= returnPct).length, sector.length);
  return {
    reversal: bottom !== undefined && bottom <= 0.1,
    herding: temp > 80 && dominant,
    spike: turnoverRate !== undefined && spikeLevel !== undefined ? turnoverRate > spikeLevel : undefined,
  };
}

type Market = 'CN' | 'HK' | 'US';
export function smallCap(market: Market | undefined, amount: number, currency: string, growth: number, roe: number) {
  if (!market || currency !== (market === 'CN' ? 'CNY' : 'USD')) return;
  return [amount, growth, roe].every(Number.isFinite) && amount > 0 && amount < (market === 'CN' ? 50e9 : 10e9) &&
    growth > 30 && roe > 15;
}

type Candidate = { symbol: string; pe: number; pb: number; roe: number; yieldPct: number; peRank?: number; margin?: number };
export function screen(c: Candidate, market: Market, filterYield = false) {
  return [c.pe, c.pb, c.roe, c.yieldPct].every(Number.isFinite) &&
    c.pe > 0 && c.pe < (market === 'US' ? 25 : 20) && c.pb > 0 && c.pb < 2 && c.roe > 10 &&
    (!filterYield || c.yieldPct > 2) && (c.peRank === undefined || (c.peRank >= 0 && c.peRank < 50)) &&
    (c.margin === undefined || c.margin > 20);
}

export function scoreUniverse(candidates: Candidate[]) {
  const metrics = ['pe', 'pb', 'roe', 'yieldPct'] as const;
  return candidates.map(c => {
    if (!metrics.every(k => Number.isFinite(c[k]))) throw new Error('Incomplete candidate');
    const score = mean(metrics.map(k => 1 + candidates.filter(other =>
      k === 'pe' || k === 'pb' ? other[k] > c[k] : other[k] < c[k]).length));
    return { symbol: c.symbol, score };
  }).sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
}

export function relativeValuation(pe: number, history: number[], peers: number[], historyMonths: number) {
  if (!Number.isFinite(pe) || pe <= 0) return;
  const middle = peers.length ? median(peers) : undefined;
  const premium = middle === undefined ? undefined : ratio(pe - middle, middle);
  const sparse = peers.length < 5;
  const band = historyMonths >= 12 && history.length > 1 ? { mean: mean(history), sd: deviation(history) } : undefined;
  const pct = !sparse && band ? 100 * peers.filter(p => p <= pe).length / peers.length : undefined;
  return { premium, sparse, pct, band, snapshot: pe,
    position: !band ? undefined : pe < band.mean - band.sd ? 'below' : pe > band.mean + band.sd ? 'above' : 'inside' };
}

export function relativeBucket(pct: number) {
  if (!(pct >= 0 && pct <= 100)) return;
  return pct < 33 ? 'low' : pct > 67 ? 'high' : 'mid';
}

export function pbResidual(roe: number[], pb: number[], target: { roe: number; pb: number }) {
  const line = fitLine(roe, pb);
  if (!line) return;
  return target.pb - (target.roe * line.slope + line.intercept);
}

export function enterpriseMultiples(marketCap: number, debt: number, cash: number, minority: number,
  ebit: number, depreciation: number, grossProfit: number) {
  const ev = marketCap + debt - cash + minority;
  return { ev, evToEbitda: ratio(ev, ebit + depreciation), evToGrossProfit: ratio(ev, grossProfit) };
}

export function sumOfParts(parts: { value: number; includesCash: boolean }[], holdingDiscount: number, cash: number) {
  if (!parts.length || ![holdingDiscount, cash, ...parts.map(p => p.value)].every(Number.isFinite)) return;
  if (cash !== 0 && parts.some(p => p.includesCash)) throw new Error('Check duplicate cash');
  return parts.reduce((s, p) => s + p.value, 0) + cash - holdingDiscount;
}

type Rank = { rank: number; total: number };
type RankPoint = { timestamp: number } & Record<'pe' | 'pb' | 'ps' | 'dvd', Rank | null>;
export function rankSeries(points: RankPoint[]) {
  const seen = new Set<number>();
  return [...points].sort((a, b) => a.timestamp - b.timestamp).map(row => {
    if (!Number.isFinite(row.timestamp) || seen.has(row.timestamp)) throw new Error('Invalid timestamp');
    seen.add(row.timestamp);
    const entries = (['pe', 'pb', 'ps', 'dvd'] as const).map(key => {
      const pair = row[key];
      if (pair === null) return [key, undefined];
      if (!pair || !Number.isInteger(pair.rank) || !Number.isInteger(pair.total) ||
          pair.rank < 1 || pair.rank > pair.total) throw new RangeError('Invalid rank');
      return [key, (pair.total - pair.rank + 1) / pair.total * 100];
    });
    return { timestamp: row.timestamp, ...Object.fromEntries(entries) };
  });
}

export function valuationReportIssues(report: {
  snapshot: string; history: string; industry: string; source: string; disclaimer: string;
  cyclic?: boolean; caveat?: string;
}) {
  const issues: string[] = [];
  for (const key of ['snapshot', 'history', 'industry'] as const) {
    if (!report[key]?.trim()) issues.push(key);
  }
  if (report.cyclic && !/周期|週期|cycl/i.test(report.caveat ?? '')) issues.push('cycle');
  if (!/Longbridge Securities|长桥证券|長橋證券/i.test(report.source)) issues.push('attribution');
  if (!/不构成投资建议|不構成投資建議|not investment advice/i.test(report.disclaimer)) issues.push('disclaimer');
  return issues;
}

export function readConstituents(payload: unknown): readonly string[] {
  if (!payload || typeof payload !== 'object' || !('stocks' in payload) || !Array.isArray(payload.stocks)) {
    throw new TypeError('Expected index constituents');
  }
  return payload.stocks.map(row => {
    if (!row || typeof row.symbol !== 'string' || !row.symbol.trim()) throw new TypeError('Missing constituent symbol');
    return row.symbol;
  });
}
