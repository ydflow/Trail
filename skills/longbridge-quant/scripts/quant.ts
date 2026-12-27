import { atExpiry } from '../../longbridge-derivatives/scripts/derivatives.ts';
import { deviation, mean, ratio, returns } from '../../series.ts';

function split(size: number, fractions: number[]) {
  // Assign whole-share remainders deterministically, preserving the total.
  const result = fractions.map(f => Math.floor(f * size));
  const order = fractions.map((f, i) => ({ i, rest: f * size - result[i]! })).sort((a, b) => b.rest - a.rest);
  const remainder = size - result.reduce((s, n) => s + n, 0);
  for (const { i } of order.slice(0, remainder)) result[i]!++;
  return result;
}

export function execution(data: {
  size: number; price: number; reference: number[][]; actual: number[]; participation: number;
  sigma: number; k: number; spreadBps: number; tick?: { priceChange: number; signedQuantity: number };
}) {
  const { size, price, reference, actual, participation, sigma, k, spreadBps, tick } = data;
  if (!Number.isSafeInteger(size) || size <= 0 || !(price > 0 && Number.isFinite(price))
    || !(participation >= 0 && participation <= 1) || ![sigma, k, spreadBps].every(x => x >= 0 && Number.isFinite(x))
    || !actual.length || !reference.length || reference.some(row => row.length !== actual.length)
    || [...reference.flat(), ...actual].some(n => !Number.isSafeInteger(n) || n < 0)) throw new RangeError('Invalid simulation');
  const adv = mean(reference.map(row => row.reduce((s, n) => s + n, 0)));
  if (adv <= 0) throw new RangeError('No reference volume');
  const curve = actual.map((_, i) => mean(reference.map(row => row[i]!)) / adv);
  const vwap = split(size, curve), twap = split(size, actual.map(() => 1 / actual.length));
  const filled = vwap.map((n, i) => Math.min(n, Math.floor(participation * actual[i]!)));
  const linearBps = 10000 * k * size / adv, sqrtBps = 10000 * sigma * Math.sqrt(size / adv);
  return {
    adv, curve, linearBps, sqrtBps, vwap, twap, filled, fullCost: price * size * (sqrtBps + spreadBps) / 10000,
    unfilled: size - filled.reduce((s, n) => s + n, 0),
    kyle: tick && tick.signedQuantity !== 0 && Number.isFinite(tick.priceChange / tick.signedQuantity)
      ? tick.priceChange / tick.signedQuantity : undefined,
  };
}

export function hedge(assets: { weight: number; beta: number }[], portfolio: number, future: number, multiplier: number) {
  if (Math.abs(assets.reduce((s, a) => s + a.weight, 0) - 1) > 1e-9 ||
    !assets.every(x => Number.isFinite(x.weight) && Number.isFinite(x.beta)) ||
    ![portfolio, future, multiplier].every(n => Number.isFinite(n) && n > 0)) throw new RangeError();
  const beta = assets.reduce((s, a) => s + a.weight * a.beta, 0);
  const contracts = beta * portfolio / (future * multiplier);
  return { beta, contracts, stress: [-.1, -.2].map(shock => {
    const unhedged = portfolio * (1 + beta * shock);
    return { shock, unhedged, hedged: unhedged - Math.trunc(contracts) * future * multiplier * shock };
  }) };
}

export function protection(spot: number, strike: number, premium: number, call?: { strike: number; premium: number }) {
  const put = { kind: 'put', side: 'long', strike, premium, contracts: 1, multiplier: 1 } as const;
  const legs = atExpiry(call ? [put, { ...put, ...call, side: 'short', kind: 'call' }] : [put]);
  return { floor: strike + legs.premium, netCost: -legs.premium || 0, protected: spot + legs.pnl(spot),
    efficiency: ratio(Math.max(strike - spot, 0), -legs.premium) };
}

export function volatilityBand(percentile: number) {
  return percentile < .25 ? 'low' : percentile > .75 ? 'high' : 'neutral';
}

export function volatility(price: number[]) {
  if (price.length < 61) return;
  const r = returns(price.slice(-253), 'log');
  const annual = (v: number[]) => deviation(v) * Math.sqrt(252);
  const rolling = Array.from({ length: r.length - 19 }, (_, i) => annual(r.slice(i, i + 20)));
  const hv20 = rolling.at(-1)!, hv60 = annual(r.slice(-60));
  if (r.length < 252) return { hv20, hv60, percentile: undefined, band: undefined };
  const rank = (rolling.filter(x => x < hv20).length + rolling.filter(x => x === hv20).length / 2) / rolling.length;
  return { hv20, hv60, percentile: rank, band: volatilityBand(rank) };
}
