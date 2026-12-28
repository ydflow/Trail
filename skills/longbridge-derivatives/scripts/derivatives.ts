import { deviation, ratio, returns } from '../../series.ts';

export function parseOption(code: string) {
  const m = /^([A-Z]{1,6})(\d{2})(\d{2})(\d{2})([CP])(\d{1,8})$/.exec(code);
  if (!m || !Number(m[6])) return;
  const expiry = '20' + m[2] + '-' + m[3] + '-' + m[4];
  const t = Date.parse(expiry);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== expiry) return;
  return { ticker: m[1], expiry, kind: m[5] === 'C' ? 'call' : 'put', strike: Number(m[6]) / 1000 };
}

export interface Leg {
  kind: 'call' | 'put';
  side: 'long' | 'short';
  strike: number;
  premium: number;
  contracts: number;
  multiplier: number;
  delta?: number;
  theta?: number;
  vega?: number;
}

// Same underlying and expiry. Strike intervals and the final unbounded ray are affine.
export function atExpiry(legs: readonly Leg[]) {
  if (!legs.length || legs.some(l =>
    ![l.strike, l.multiplier, l.contracts].every(v => Number.isFinite(v) && v > 0) ||
    !Number.isInteger(l.contracts) || !Number.isFinite(l.premium) || l.premium < 0)) throw new RangeError('Invalid leg');
  const net = (value: (leg: Leg) => number) => legs.reduce((s, l) =>
    s + value(l) * (l.side === 'long' ? 1 : -1) * l.contracts * l.multiplier, 0);
  const pnl = (spot: number) => {
    if (!Number.isFinite(spot) || spot < 0) throw new RangeError('Invalid spot');
    return net(l => Math.max(0, (spot - l.strike) * (l.kind === 'call' ? 1 : -1)) - l.premium);
  };
  const greek = (key: 'delta' | 'theta' | 'vega') =>
    legs.every(l => Number.isFinite(l[key])) ? net(l => l[key]!) : undefined;
  const knots = [...new Set([0, ...legs.map(l => l.strike)])].sort((a, b) => a - b);
  const values = knots.map(pnl);
  const tail = net(l => Number(l.kind === 'call'));
  const zeros: number[] = [];
  const flat: [number, number][] = [];
  knots.forEach((x, i) => {
    const y = values[i]!;
    const end = knots[i + 1] ?? Infinity;
    const slope = end === Infinity ? tail : (values[i + 1]! - y) / (end - x);
    if (Math.abs(y) < 1e-9) {
      zeros.push(x);
      if (!slope) flat.push([x, end]);
    } else if (slope) {
      const root = x - y / slope;
      if (root > x && root < end) zeros.push(root);
    }
  });
  return {
    pnl, greek, zeros, flat, premium: -net(l => l.premium),
    maxLoss: tail < 0 ? Infinity : Math.max(0, -Math.min(...values)),
    maxGain: tail > 0 ? Infinity : Math.max(0, ...values),
  };
}

export function historicalVolatility(prices: readonly number[]) {
  if (prices.length < 20) return;
  return { annual: deviation(returns(prices, 'log')) * Math.sqrt(252), indicative: prices.length < 60 };
}

export function volChecks(near: number, far: number, historical: number, drift: number, limit = 0.05) {
  if (![near, far, historical, limit].every(x => Number.isFinite(x) && x >= 0) || !Number.isFinite(drift)) {
    throw new RangeError('Invalid volatility inputs');
  }
  const term = ratio(near, far);
  const relative = ratio(near, historical);
  return {
    term: term === undefined ? undefined : term > 1.1,
    deltaOutside: Math.abs(drift) > limit,
    relative: relative === undefined ? undefined : relative > 1.3 ? 'high' : relative < 0.8 ? 'low' : 'inside',
  };
}

export function smile(rows: readonly { strike: number; call: number; put: number }[]) {
  if (rows.some(r => !Number.isFinite(r.strike) || r.strike <= 0 ||
    ![r.call, r.put].every(v => Number.isFinite(v) && v >= 0))) return;
  if (new Set(rows.map(r => r.strike)).size < 5 || new Set(rows.map(r => r.strike)).size !== rows.length) return;
  return [...rows].sort((a, b) => a.strike - b.strike);
}

export function putSkew(putIv: number, comparisonIv: number) {
  if (![putIv, comparisonIv].every(x => Number.isFinite(x) && x >= 0)) return;
  return putIv - comparisonIv;
}

type Quote = { delta: number; iv: number; expiry: string };

export function skew25(put: Quote, call: Quote) {
  if (put.expiry !== call.expiry || put.delta !== -0.25 || call.delta !== 0.25) return;
  return putSkew(put.iv, call.iv);
}
