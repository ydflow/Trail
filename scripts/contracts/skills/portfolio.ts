import { valueHoldings, type HoldingSnapshot } from '../../../packages/shared/src/portfolio-import/holdings.ts';
import { deviation, fitLine, mean, percentile, ratio, returns } from '../../../skills/series.ts';

const sum = (values: number[]) => values.reduce((s, x) => s + x, 0);

export function weighted(series: number[][], weights = series.map(() => 1 / series.length)) {
  if (!series.length || series.some(r => !r.length || r.length !== series[0]!.length || !r.every(Number.isFinite))
    || weights.length !== series.length || !weights.every(Number.isFinite) || Math.abs(sum(weights) - 1) > 1e-8) {
    throw new RangeError('Misaligned returns or weights');
  }
  return series[0]!.map((_, i) => sum(series.map((r, j) => r[i]! * weights[j]!)));
}

export function risk(daily: number[], rf: number) {
  const values = daily.slice(-252);
  if (values.length < 2 || !Number.isFinite(rf) || values.some(r => r < -1)) return;
  const center = mean(values), sd = deviation(values), volatility = sd * Math.sqrt(252);
  const base = { observations: values.length, limited: values.length < 252, volatility };
  if (values.length < 60) return base;
  let nav = 1, peak = 1, drawdown = 0;
  for (const r of values) {
    nav *= 1 + r;
    peak = Math.max(peak, nav);
    drawdown = Math.max(drawdown, 1 - nav / peak);
  }
  const expected = center * 252, v95 = percentile(values, .05)!, tail = values.filter(v => v < v95);
  return { ...base, expected, v95, v99: percentile(values, .01), normal95: center - 1.645 * sd,
    shortfall: tail.length ? mean(tail) : undefined, drawdown, sharpe: ratio(expected - rf, volatility),
    calmar: ratio(expected, drawdown) };
}

export function covariance(x: number[], y: number[]) {
  if (x.length !== y.length || x.length < 2) throw new RangeError('Misaligned data');
  const mx = mean(x), my = mean(y);
  return sum(x.map((r, i) => (r - mx) * (y[i]! - my))) / (x.length - 1);
}

export function correlation(x: number[], y: number[]) {
  return ratio(covariance(x, y), deviation(x) * deviation(y));
}

export function pairRisk(series: number[][]) {
  if (series.some(r => r.length < 60)) return;
  return series.map(x => series.map(y => {
    const r = correlation(x.slice(-60), y.slice(-60));
    return { r, high: r !== undefined && r > .8 + 1e-12 };
  }));
}

export function betaStress(daily: number[], market: number[], shock: number, sectorBeta?: number) {
  if (sectorBeta !== undefined && Number.isFinite(sectorBeta)) return shock * sectorBeta;
  if (daily.length < 60 || market.length < 60) return;
  const beta = fitLine(market.slice(-60), daily.slice(-60))?.slope;
  return beta === undefined ? undefined : beta * shock;
}

// Return series use common dated closes. Never stitch across a missing session for only one security.
export function alignDaily(series: { timestamp: number; close: number }[][]) {
  if (!series.length) return;
  const last = series.map(rows => rows.slice(-253));
  const calendar = last[0]!;
  if (calendar.length < 3 || last.some(rows => rows.length !== calendar.length ||
    rows.some(({ timestamp }, i) => timestamp !== calendar[i]!.timestamp ||
      !(timestamp > 0) || (i && timestamp <= rows[i - 1]!.timestamp)))) return;
  return last.map(rows => returns(rows.map(r => r.close), 'simple'));
}

export function diagnose(snapshot: HoldingSnapshot, sectors: Map<string, string>) {
  const valuation = valueHoldings(snapshot, {}, false);
  if (valuation.issue) return;
  const industry = new Map<string, number>(), currencies = new Map<string, number>(), positions = new Map<string, number>();
  function add(map: Map<string, number>, k: string, v: number) { map.set(k, (map.get(k) ?? 0) + v); }
  for (const row of valuation.rows) {
    add(currencies, row.currency, row.weight!);
    if (row.symbol !== 'CASH') {
      add(industry, sectors.get(row.symbol) ?? 'unknown', row.weight!);
      add(positions, row.symbol, row.weight!);
    }
  }
  const ordered = [...positions].sort((a, b) => b[1] - a[1]);
  return { topFivePct: sum(ordered.slice(0, 5).map(([, pct]) => pct)), industry, currencies,
    topTen: ordered.slice(0, 10), omitted: Math.max(0, positions.size - 10), cashPct: valuation.cashWeight };
}

export function tilt(marketCapUsd?: number, pe?: number, dividendYield?: number) {
  const low = pe !== undefined && pe > 0 ? pe < 15 : undefined;
  const high = dividendYield === undefined ? undefined : dividendYield > .03;
  return { large: marketCapUsd === undefined ? undefined : marketCapUsd > 10e9,
    value: low || high ? true : low === undefined || high === undefined ? undefined : false };
}

export function drift(total: number, value: number, target: number, unitPrice: number, lot: number, costRate = .0005) {
  if (![total, value, target, unitPrice, lot, costRate].every(Number.isFinite) || total <= 0 || value < 0
    || target < 0 || target > 1 || unitPrice <= 0 || !Number.isInteger(lot) || lot < 1 || costRate < 0) {
    throw new RangeError('Invalid rebalance data');
  }
  const current = value / total, goal = total * target, difference = goal - value;
  const quantity = Math.trunc(difference / unitPrice / lot) * lot || 0;
  return { current, goal, difference, quantity, estimatedCost: Math.abs(quantity * unitPrice) * costRate,
    residual: difference - quantity * unitPrice, flagged: Math.abs(current - target) > .05 + 1e-12 };
}

export function attribute(rows: { symbol: string; p: number; b: number; rp: number; rb: number }[]) {
  const w = (key: 'p' | 'b') => rows.map(row => row[key]);
  const portfolio = weighted(rows.map(row => [row.rp]), w('p'))[0]!;
  const benchmark = weighted(rows.map(row => [row.rb]), w('b'))[0]!;
  const detail = rows.map(({ symbol, p, b, rp, rb }) => ({
    symbol, allocation: (p - b) * (rb - benchmark), selection: b * (rp - rb), interaction: (p - b) * (rp - rb),
  }));
  return { portfolio, benchmark, active: portfolio - benchmark, detail, source: 'Longbridge Securities',
    allocation: sum(detail.map(x => x.allocation)), selection: sum(detail.map(x => x.selection)),
    interaction: sum(detail.map(x => x.interaction)) };
}

export function momentumRank(window: number[], peers: number[][]) {
  if (window.length < 61 || peers.some(p => p.length < 61)) return;
  const score = (r: number[]) => ratio(r.at(-1)!, r.at(-61)!);
  const self = score(window), others = peers.map(score);
  if (self === undefined || others.some(y => y === undefined)) return;
  return 1 + others.filter(y => y! > self).length;
}

// Two factors plus intercept. x and y are daily excess returns. z is a second factor or squared x.
export function factors(portfolio: number[], market: number[], rf: number[], momentum?: number[]) {
  const n = portfolio.length;
  if (n <= 3 || market.length !== n || rf.length !== n || (momentum && momentum.length !== n)) return;
  const x = market.map((r, i) => r - rf[i]!);
  const y = portfolio.map((r, i) => r - rf[i]!);
  const z = momentum ?? x.map(r => r * r);
  const xx = covariance(x, x), zz = covariance(z, z), xz = covariance(x, z);
  const xy = covariance(x, y), yz = covariance(y, z), det = xx * zz - xz ** 2;
  if (!(det > xx * zz * 1e-12)) return;
  const beta = (xy * zz - yz * xz) / det, second = (yz * xx - xy * xz) / det;
  const mx = mean(x), mz = mean(z), alpha = mean(y) - beta * mx - second * mz;
  const variance = sum(y.map((r, i) => (r - alpha - beta * x[i]! - second * z[i]!) ** 2)) / (n - 3);
  const scale = variance / ((n - 1) * det);
  const alphaVar = variance / n + scale * (zz * mx ** 2 - 2 * xz * mx * mz + xx * mz ** 2);
  return { alpha, beta, second, alphaT: ratio(alpha, Math.sqrt(alphaVar)), betaT: ratio(beta, Math.sqrt(zz * scale)),
    secondT: ratio(second, Math.sqrt(xx * scale)) };
}
