import { cagr, deviation, mean, median, percentile, ratio } from '../../series.ts';

type Operations = {
  units: number; unitPrice: number; cogsRate: number; researchRate: number;
  otherOpex: number; tax: number; depreciation: number; capex: number; changeInWorkingCapital: number;
};

export function project(o: Operations) {
  if (!Object.values(o).every(Number.isFinite) || o.tax < 0 || o.tax > 1) throw new RangeError('Invalid inputs');
  const revenue = o.units * o.unitPrice;
  const cogs = revenue * o.cogsRate, research = revenue * o.researchRate;
  const ebit = revenue - cogs - research - o.otherOpex;
  const nopat = ebit * (1 - o.tax);
  const fcff = nopat + o.depreciation - o.capex - o.changeInWorkingCapital;
  return { revenue, cogs, research, ebit, nopat, fcff };
}

export function historicalCash(years: { operating: number; capexOutflow: number }[]) {
  const series = years.map(({ operating, capexOutflow }) => {
    if (capexOutflow < 0 || !Number.isFinite(operating - capexOutflow)) throw new RangeError('Invalid cash flows');
    return operating - capexOutflow;
  });
  return { series, growth: cagr(series[0]!, series.at(-1)!, years.length - 1) };
}

export function costOfCapital(p: {
  debt: number; marketCap: number; interest: number; riskFree: number; beta: number; premium: number; tax: number;
}) {
  if (!Object.values(p).every(Number.isFinite) || p.debt < 0 || p.marketCap <= 0 ||
      p.interest < 0 || (!p.debt && p.interest) || p.tax < 0 || p.tax > 1) throw new RangeError('Invalid capital structure');
  const wd = p.debt / (p.debt + p.marketCap);
  const rd = ratio(p.interest, p.debt);
  const re = p.riskFree + p.beta * p.premium;
  return { wd, rd, re, wacc: wd * (rd ?? 0) * (1 - p.tax) + (1 - wd) * re };
}

export function perpetuity(nextCash: number, cost: number, growth: number, cap?: number) {
  if (cap !== undefined && (!Number.isFinite(cap) || growth > cap)) return;
  if (![cost, growth].every(Number.isFinite) || growth <= -1) return;
  return ratio(nextCash, cost - growth);
}

export type Bridge = {
  debt: number; cash: number; minority?: number; otherNonOperating?: number; dilutedShares: number;
};

export function equityBridge(enterprise: number, b: Bridge) {
  if (!Number.isFinite(enterprise) || b.dilutedShares <= 0 ||
      !Object.values(b).every(x => Number.isFinite(x) && x >= 0)) throw new RangeError('Invalid equity bridge');
  const netDebt = b.debt - b.cash;
  const equity = enterprise - netDebt - (b.minority ?? 0) + (b.otherNonOperating ?? 0);
  return { netDebt, equity, price: equity / b.dilutedShares };
}

type Terminal = { growth: number; cap: number } | { ebitda: number; multiple: number };
export type Forecast = {
  fcff: readonly number[]; wacc: number; timing: 'midyear' | 'year-end'; terminal: Terminal;
};

export function dcf({ fcff, wacc, timing, terminal }: Forecast) {
  if (!fcff.length || !fcff.every(Number.isFinite) || !Number.isFinite(wacc) || wacc <= -1) return;
  const tv = 'growth' in terminal
    ? perpetuity(fcff.at(-1)! * (1 + terminal.growth), wacc, terminal.growth, terminal.cap)
    : terminal.ebitda * terminal.multiple;
  if (tv === undefined || !Number.isFinite(tv)) return;
  const discounted = fcff.map((cash, i) => cash / (1 + wacc) ** (i + (timing === 'midyear' ? 0.5 : 1)));
  const terminalPV = tv / (1 + wacc) ** fcff.length;
  const enterprise = discounted.reduce((s, x) => s + x, terminalPV);
  if (!Number.isFinite(enterprise)) return;
  return { tv, discounted, terminalPV, enterprise, terminalShare: ratio(terminalPV, enterprise) };
}

export function sensitivity(model: Omit<Forecast, 'terminal' | 'wacc'>, rates: number[], growth: number[], cap: number) {
  return rates.map(wacc => growth.map(g => dcf({ ...model, wacc, terminal: { growth: g, cap } })?.enterprise));
}

export function scenarios(baseRate: number, peers: readonly number[]) {
  return [0.25, 0.5, 0.75].map(q => ({ wacc: baseRate + (0.5 - q) * 0.02, multiple: percentile(peers, q) }));
}

export function valuationFlags(price: number, fair: number, terminalShare: number, methods: readonly number[]) {
  if (![price, fair, terminalShare, ...methods].every(Number.isFinite) || price <= 0) throw new RangeError('Invalid value');
  return {
    divergence: Math.abs(fair - price) > 0.3 * price + Number.EPSILON * price,
    outsideBand: terminalShare < 0.5 || terminalShare > 0.7,
    reviewTerminal: terminalShare > 0.75,
    mixed: methods.some(x => x > price) && methods.some(x => x < price),
    safety: ratio(fair - price, fair),
  };
}

export function comparableValues(pe: readonly number[], evToEbitda: readonly number[], eps: number, ebitda: number, b: Bridge) {
  const clean = (data: readonly number[]) => {
    const center = mean(data), sd = deviation(data, 0);
    return median(data.filter(x => Math.abs(x - center) <= 2 * sd));
  };
  return { pe: eps > 0 ? clean(pe) * eps : undefined,
    ev: ebitda > 0 ? equityBridge(clean(evToEbitda) * ebitda, b).price : undefined };
}

export function transaction(deal: {
  equity: number; debt: number; cash: number; sales: number; ebitda: number; offer: number; unaffected: number;
}) {
  const enterprise = deal.equity + deal.debt - deal.cash;
  return { enterprise, sales: ratio(enterprise, deal.sales), ebitda: ratio(enterprise, deal.ebitda),
    premium: ratio(deal.offer - deal.unaffected, deal.unaffected) };
}

export function comparableDeal(relativeSize: number, yearsAgo: number, horizon: 3 | 4 | 5) {
  return relativeSize >= 0.5 && relativeSize <= 2 && yearsAgo >= 0 && yearsAgo <= horizon;
}

export function blend(values: { dcf: number; peers: number; deals?: number }, weights: [number, number, number]) {
  const [d, p, t] = weights;
  if (!(d >= 0.4 && d <= 0.6 && p >= 0.25 && p <= 0.4 && t >= 0 && t <= 0.25) ||
      Math.abs(d + p + t - 1) > 1e-10 || (t && values.deals === undefined)) return;
  const estimate = values.dcf * d + values.peers * p + (values.deals ?? 0) * t;
  return Number.isFinite(estimate) ? estimate : undefined;
}
