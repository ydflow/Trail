import { validateSymbol } from '../../../packages/longbridge-tools/src/validator.ts';
import { cagr, ratio } from '../../../skills/series.ts';

export type Segment = { name: string; value: number; percent?: number; yoy?: number; isNew?: boolean };
export interface SegmentPeriod {
  symbol: string; year: number; unit: string; currency: string;
  dimension: 'product' | 'region' | 'customer' | 'division';
  source: 'business-segments' | 'provided'; sourceId: string; basis: string;
  total: number; revenue?: number; yoy?: number; business: Segment[];
}

export function concentration(weights: readonly number[]) {
  if (!weights.length || !weights.every(x => Number.isFinite(x) && x >= 0) ||
      Math.abs(weights.reduce((s, x) => s + x, 0) - 100) > 0.1) throw new RangeError('Unreconciled shares');
  const sorted = [...weights].sort((a, b) => b - a);
  const cr1 = sorted[0]!, cr3 = sorted.slice(0, 3).reduce((s, x) => s + x, 0);
  const hhi = sorted.reduce((s, x) => s + x * x, 0);
  return { cr1, cr3, hhi, cr1Band: cr1 > 70 ? 'HIGH' : cr1 < 40 ? 'LOW' : 'MEDIUM',
    hhiBand: hhi > 2500 ? 'HIGH' : hhi < 1500 ? 'LOW' : 'MEDIUM' };
}

export function shareBand(pct: number) {
  if (!(pct >= 0 && pct <= 100)) throw new RangeError('Invalid share');
  return {
    material: pct >= 30,
    size: pct > 70 ? 'leader' : pct >= 30 ? 'first' : pct >= 10 ? 'second' : 'tail',
    focus: pct > 95 ? 'high' : pct >= 80 ? 'normal' : pct >= 60 ? 'mixed' : 'review',
    industryCR3: pct > 60 ? 'high' : pct < 30 ? 'low' : 'medium',
  };
}

export function collectAnnual(input: readonly SegmentPeriod[], offline = false) {
  if (!input.length) throw new RangeError('Missing input');
  const periods = [...input].sort((a, b) => a.year - b.year);
  const rows = periods.map((p, i) => {
    if (p.source !== 'business-segments' && !(offline && p.source === 'provided')) throw new Error('Invalid segment source');
    if (!p.sourceId.trim() || !validateSymbol(p.symbol) || !Number.isInteger(p.year) || p.year <= 0 ||
        !p.basis.trim() || !p.unit.trim() || !p.currency.trim() || !p.dimension ||
        (i > 0 && periods[i - 1]!.year === p.year)) throw new Error('Missing or duplicate period metadata');
    if ((['dimension', 'symbol', 'currency', 'unit', 'basis'] as const).some(key =>
      p[key] !== periods[0]![key])) throw new Error('Incompatible series');
    if (!p.business.length || !(p.total > 0) || !Number.isFinite(p.total) ||
        (p.revenue !== undefined && (!Number.isFinite(p.revenue) || p.revenue <= 0))) throw new Error('Missing total');
    const byName = new Map<string, Segment & { share: number }>();
    for (const segment of p.business) {
      const name = segment.name.trim();
      const share = segment.value / p.total * 100;
      if (!name || byName.has(name) || !Number.isFinite(share) ||
          (segment.percent !== undefined && !(Math.abs(share - segment.percent) <= 0.1))) throw new Error('Invalid segment');
      byName.set(name, { ...segment, share });
    }
    const shares = [...byName.values()].map(s => s.share);
    if (Math.abs(shares.reduce((s, x) => s + x, 0) - 100) > 0.1) throw new Error('Unreconciled total');
    return { ...p, byName, mix: shares.some(x => x < 0) ? undefined : concentration(shares),
      mainShare: p.revenue === undefined ? undefined : 100 * p.total / p.revenue };
  });
  const last = rows.at(-1)!;
  const byYear = new Map(rows.map(p => [p.year, p]));
  const previous = byYear.get(last.year - 1);
  const rate = (years: number) => cagr(byYear.get(last.year - years)?.total ?? NaN, last.total, years);
  const growth = previous ? last.total - previous.total : undefined;
  const changes = [...last.byName].map(([name, s]) => {
    const prior = previous?.byName.get(name);
    const oldShare = byYear.get(last.year - 3)?.byName.get(name)?.share;
    const change = prior ? s.value - prior.value : undefined;
    const computed = prior && prior.value > 0 ? (s.value / prior.value - 1) * 100 : undefined;
    return { name, reportedYoY: s.yoy, computed,
      type: computed !== undefined ? 'RATE' : s.isNew && s.value > 0 && prior?.value === 0 ? 'NEW' : 'MISSING',
      contribution: growth && change !== undefined ? 100 * change / growth : undefined,
      shiftPp: oldShare === undefined ? undefined : s.share - oldShare };
  });
  const replaced = !!previous && [...previous.byName.keys()].some(x => !last.byName.has(x)) &&
    [...last.byName.keys()].some(x => !previous.byName.has(x));
  const sameSet = byYear.get(last.year - 3)?.byName.size === last.byName.size &&
    changes.every(c => c.shiftPp !== undefined);
  const recent = rows.slice(-3);
  const consecutive = recent.every((p, i) => !i || recent[i - 1]!.year + 1 === p.year);
  return { last, rows, changes, replaced, cagr3: rate(3), cagr5: rate(5), scaleReady: recent.length >= 3 && consecutive,
    computedYoY: previous ? 100 * growth! / previous.total : undefined,
    stable: sameSet && changes.every(c => Math.abs(c.shiftPp!) < 5),
    expanding: recent.length >= 3 && consecutive && recent.every((p, i) => !i || recent[i - 1]!.byName.size < p.byName.size) };
}

type Peer = { symbol: string; amount: number };
export function rankIndustry(peers: readonly Peer[], industryTotal?: number) {
  if (!peers.length || new Set(peers.map(p => p.symbol)).size !== peers.length ||
      peers.some(p => !validateSymbol(p.symbol) || !(p.amount >= 0) || !Number.isFinite(p.amount))) throw new Error('Invalid peer');
  const sorted = [...peers].sort((a, b) => b.amount - a.amount || a.symbol.localeCompare(b.symbol));
  const leader = sorted[0]!.amount;
  const top3 = sorted.slice(0, 3).reduce((s, p) => s + p.amount, 0);
  if (industryTotal !== undefined && (!Number.isFinite(industryTotal) || industryTotal <= 0 ||
    industryTotal < peers.reduce((s, p) => s + p.amount, 0))) throw new Error('Invalid market denominator');
  return {
    cr3: industryTotal ? top3 / industryTotal * 100 : undefined,
    ranking: sorted.map(p => {
      const relative = ratio(p.amount, leader);
      return { ...p, rank: sorted.findIndex(other => other.amount === p.amount) + 1, relative,
        distance: relative === undefined ? undefined : relative > 0.7 ? 'near' : relative < 0.3 ? 'far' : 'middle',
        marketPct: industryTotal ? p.amount / industryTotal * 100 : undefined };
    }),
  };
}
