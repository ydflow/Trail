import type { EpsForecast } from '@finagent/core';
import { median, percentile, ratio } from '../../series.ts';

const strengths = ['Wide', 'Narrow', 'None'] as const;
export function isMoatStrength(value: unknown): value is typeof strengths[number] {
  return strengths.some(s => s === value);
}

// Compare only the observed KPI, preserving absolute differences when the base is zero.
export function deviationFromEstimate(actual: number | undefined, mean: number, tolerancePct = 0) {
  if (actual === undefined || ![actual, mean, tolerancePct].every(Number.isFinite) || tolerancePct < 0) return;
  const delta = actual - mean;
  const relative = ratio(delta, Math.abs(mean));
  const pct = relative === undefined ? undefined : relative * 100;
  const band = Math.abs(mean) * tolerancePct / 100;
  const slack = Number.EPSILON * Math.max(Math.abs(actual), Math.abs(mean)) * 4;
  const direction = Math.abs(delta) <= band + slack ? 'In-Line' : delta > 0 ? 'Beat' : 'Miss';
  return { delta, pct, direction: mean === 0 && tolerancePct > 0 ? undefined : direction };
}

type Estimate = Pick<EpsForecast, 'endDate' | 'epsMean'> & { actual?: number };
export function consensus(rows: Estimate[], priorMean: number, analysts: number, targets: number[], price: number) {
  if (!rows.length) return;
  if (!Number.isInteger(analysts) || analysts < 0 || !Number.isFinite(priorMean) ||
      rows.some((r, i) => !Number.isFinite(r.epsMean) || !(r.endDate > (rows[i - 1]?.endDate ?? 0)))) {
    throw new RangeError('Check analyst count and period order');
  }
  const latest = rows.at(-1)!;
  const revision = latest.epsMean > priorMean ? 'RISING' : latest.epsMean < priorMean ? 'FALLING' : 'FLAT';
  const history = rows.map(r => deviationFromEstimate(r.actual, r.epsMean, 2));
  const recent = history.slice(0, latest.actual === undefined ? -1 : undefined).slice(-2);
  let pead = 'NEUTRAL';
  if (recent.length === 2) {
    if (revision === 'RISING' && recent.every(s => s?.direction === 'Beat')) pead = 'POSITIVE';
    if (revision === 'FALLING' && recent.every(s => s?.direction === 'Miss')) pead = 'NEGATIVE';
  }
  const gap = targets.length ? ratio(median(targets) - price, price) : undefined;
  return { history, revision, pead, indicativeOnly: analysts < 3, targetGapPct: gap === undefined ? undefined : gap * 100 };
}

export function momentum60(closes: number[]) {
  const bars = closes.slice(-61);
  if (bars.length !== 61 || !bars.every(x => Number.isFinite(x) && x > 0)) return;
  return bars[60]! / bars[0]! - 1;
}

export function improving(revenue: [number, number, number], margins: [number, number]) {
  const previous = ratio(revenue[1], revenue[0]), current = ratio(revenue[2], revenue[1]);
  return { acceleration: previous === undefined || current === undefined ? undefined : current - previous,
    expansion: margins.every(Number.isFinite) ? margins[1] - margins[0] : undefined };
}

// Descriptive buckets for the supplied sample. No direction of future price or fair value follows.
export function onChain(mvrv: number, nvt: number, past: number[], sopr: number) {
  if (![mvrv, nvt, ...past, sopr].every(x => Number.isFinite(x) && x >= 0)) throw new RangeError('Invalid on-chain ratio');
  const threshold = percentile(past, .9);
  return { mvrv: mvrv > 3 ? 'high' : mvrv < 1 ? 'low' : 'middle',
    nvtAboveP90: threshold === undefined ? undefined : nvt > threshold,
    spentOutputs: sopr > 1 ? 'profit' : sopr < 1 ? 'loss' : 'flat' };
}

interface Balance { currency: string; investment: number; cash: number; liability: number }
export function netWorth(accounts: Balance[], base: string, basePerUnit: Record<string, number>) {
  let total = 0;
  for (const { currency, investment, cash, liability } of accounts) {
    const fx = currency === base ? 1 : basePerUnit[currency];
    if (!Number.isFinite(fx) || !(fx! > 0) || ![investment, cash, liability].every(Number.isFinite)) return;
    total += (investment + cash - liability) * fx!;
  }
  return total;
}

// Effective annual rate, monthly payments in arrears. Amounts are already in the same currency.
export function plan(current: number, target: number, monthly: number, annualRate: number, months: number,
  income: number, education: { target: number; saved: number }) {
  if (![current, target, monthly, income, education.target, education.saved, months].every(x => Number.isFinite(x) && x >= 0) ||
      !Number.isInteger(months) || !Number.isFinite(annualRate) || annualRate <= -1) throw new RangeError('Invalid planning inputs');
  const logGrowth = Math.log1p(annualRate) / 12;
  const rate = Math.expm1(logGrowth);
  const accumulated = (n: number) => current * Math.exp(n * logGrowth)
    + monthly * (rate === 0 ? n : Math.expm1(n * logGrowth) / rate);
  const future = accumulated(months);
  if (!Number.isFinite(future)) throw new RangeError('Projection overflow');
  let monthsToGoal: number | undefined;
  if (target <= current) monthsToGoal = 0;
  else if (monthly + current * rate > 0 && monthly + target * rate > 0) {
    const periods = rate === 0 ? (target - current) / monthly
      : Math.log1p((target - current) * rate / (monthly + current * rate)) / logGrowth;
    if (Number.isFinite(periods)) monthsToGoal = Math.ceil(periods - 8 * Number.EPSILON * periods);
  }
  return { retirementGap: target - future, educationGap: education.target - education.saved, savingsRate: ratio(monthly, income),
    monthsToGoal, yearsToGoal: monthsToGoal === undefined ? undefined : monthsToGoal / 12 };
}
