// Deterministic calculations for the offline skill fixtures. Missing data stays missing.
export function mean(values: readonly number[]) {
  if (!values.length || !values.every(Number.isFinite)) throw new RangeError('Incomplete series');
  return values.reduce((sum, x) => sum + x, 0) / values.length;
}

export function deviation(values: readonly number[], ddof: 0 | 1 = 1) {
  if (values.length <= ddof) throw new RangeError('Insufficient observations');
  const center = mean(values);
  return Math.sqrt(values.reduce((sum, x) => sum + (x - center) ** 2, 0) / (values.length - ddof));
}

export function ratio(numerator: number, denominator: number) {
  const result = numerator / denominator;
  return denominator > 0 && Number.isFinite(denominator) && Number.isFinite(result) ? result : undefined;
}

export function returns(prices: readonly number[], method: 'log' | 'simple') {
  if (prices.length < 2 || !prices.every(p => Number.isFinite(p) && p > 0)) throw new RangeError('Invalid prices');
  return prices.slice(1).map((price, i) =>
    method === 'log' ? Math.log(price / prices[i]!) : price / prices[i]! - 1);
}

export function median(values: readonly number[]) {
  const data = [...values].sort((a, b) => a - b);
  if (!data.every(Number.isFinite)) throw new RangeError('Incomplete series');
  return mean(data.slice(Math.floor((data.length - 1) / 2), Math.floor(data.length / 2) + 1));
}

export function fitLine(x: readonly number[], y: readonly number[]) {
  if (x.length !== y.length || x.length < 2) return;
  const mx = mean(x), my = mean(y);
  const variance = x.reduce((s, t) => s + (t - mx) ** 2, 0);
  const slope = ratio(x.reduce((s, t, i) => s + (t - mx) * (y[i]! - my), 0), variance);
  if (slope === undefined) return;
  return { slope, intercept: my - slope * mx };
}

export function cagr(start: number, end: number, years: number) {
  if (![start, end, years].every(Number.isFinite) || start <= 0 || end < 0 || years <= 0) return;
  return (end / start) ** (1 / years) - 1;
}

export function percentile(values: readonly number[], q: number) {
  if (!values.length || !values.every(Number.isFinite) || !(q >= 0 && q <= 1)) return;
  const sorted = [...values].sort((a, b) => a - b);
  const index = q * (sorted.length - 1);
  const left = sorted[Math.floor(index)]!;
  return left + (index % 1) * (sorted[Math.ceil(index)]! - left);
}
