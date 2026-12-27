/** Read-only, offline value-screen fixtures. No default weights for undocumented scorecards. */
import { readFileSync } from 'node:fs';
import { reconcile, type Financials } from './reconcile.ts';

type Locale = 'zh-CN' | 'zh-TW' | 'en';
const disclaimer = {
  'zh-CN': '以上内容仅供参考，不构成投资建议。',
  'zh-TW': '以上內容僅供參考，不構成投資建議。',
  en: 'For informational purposes only. Not investment advice.',
};
type Source = {
  period: string; fetched: string; fields: Record<string, number>;
  origin: { endpoint: string } | { publisher: string; url: string; published: string };
};
type Sector = 'industrial' | 'heavy' | 'utility' | 'bank' | 'insurance' | 'broker' | 'REIT' | 'financial'
  | 'airline' | 'preRevenue' | 'shell';

interface Base {
  symbol: string; sector: Sector; listed: number; risk?: boolean; suspended?: boolean;
  accounts: Financials; lag?: string; reports: Partial<Record<'IS' | 'BS' | 'CF' | 'quote', Source>>;
  additional?: Source[];
}
export interface Graham extends Base {
  pe: number; pb: number; yieldPct: number; noLossYears: number; availableYears?: number;
  warning: { quarterlyNcav: number[]; insiderSelling: boolean; persistentNegativeOcf: boolean; lowPmi: boolean; arOutpacesSales: boolean };
  horizon: 'catalyst' | 'rerating' | 'organic';
  haircut?: { receivables: number; inventory: number; other: number };
  points?: { ncav: number; pe: number; pb: number; dividend: number; debt: number; stability: number; adjustment: number };
}
interface Grade { stars: 1 | 2 | 3 | 4 | 5; evidence: string }
export interface Moat extends Base {
  history: { income: number; averageEquity: number; operating: number; capex: number; revenue: number; grossProfit: number }[];
  special?: { roa: number; nimStable: boolean; nplAcceptable: boolean; capitalAdequate: boolean; positiveProxy: boolean };
  width: 'wide' | 'narrow' | 'none'; financialsClean: boolean;
  priceTier: 'ample' | 'fair' | 'expensive' | 'overvalued'; horizonYears?: number;
  grades: Record<'moat' | 'allocation' | 'stability' | 'price' | 'runway', Grade>;
  health?: Grade;
}

function numbers(obj: object, prefix = ''): [string, number][] {
  return Object.entries(obj).flatMap(([key, v]): [string, number][] => {
    const path = prefix + key;
    return typeof v === 'number' ? [[path, v]] : v && typeof v === 'object' ? numbers(v, path + '.') : [];
  });
}

function validSource(source: Source) {
  const { origin, period, fetched } = source;
  if (!period?.trim() || !dated(fetched) || !origin || !source.fields) return false;
  if ('endpoint' in origin) return !!origin.endpoint.trim();
  const url = URL.parse(origin.url);
  return !!origin.publisher.trim() && !!url && /^https?:$/.test(url.protocol) &&
    !url.username && !url.password && dated(origin.published) && Date.parse(origin.published) <= Date.parse(fetched);
}

function dated(value: string) {
  const day = value?.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(value)) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

export function evidence(row: Base, mode: 'screen' | 'graham' | 'moat') {
  const { reports, additional, ...input } = row;
  const { failures, residuals } = reconcile(row.accounts, mode);
  const sources = [...Object.values(reports), ...(additional ?? [])].filter(Boolean);
  const missing: string[] = ['IS', 'BS', 'CF', 'quote'].filter(k => !reports[k as keyof typeof reports]);
  if (!sources.every(validSource)) missing.push('invalid source');
  for (const [key, value] of numbers(input)) {
    if (!Number.isFinite(value) || !sources.some(source => source.fields?.[key] === value)) missing.push(key);
  }
  if (!row.lag?.trim() && new Set([reports.IS?.period, reports.BS?.period, reports.CF?.period]).size > 1) {
    failures.push({ name: 'period' });
  }
  if (!(row.accounts.price > 0 && row.accounts.cap > 0 && row.accounts.shares > 0 && row.listed >= 0 &&
        /^[A-Z0-9]{1,6}\.(US|HK|SG|SH|SZ)$/.test(row.symbol))) missing.push('basis');
  const show = mode !== 'graham' || failures.length > 0;
  return { sources, missing, residuals, lag: row.lag, ...(show ? { reconciliation: { failures } } : {}) };
}

type Status = 'NORMAL' | 'NOT_APPLICABLE' | 'RECONCILE' | 'INCOMPLETE' | 'SUSPENDED' | 'HARD_FAIL' | 'FLAGGED';
function gate(row: Base, mode: 'screen' | 'graham' | 'moat', applicable: boolean) {
  if (!applicable) return { status: 'NOT_APPLICABLE' as const, appendix: undefined };
  const appendix = evidence(row, mode);
  const status: Status = appendix.missing.length || appendix.reconciliation?.failures.some(f => f.name !== 'period' && f.gap === undefined)
    ? 'INCOMPLETE' : appendix.reconciliation?.failures.length ? 'RECONCILE'
    : row.suspended ? 'SUSPENDED' : 'NORMAL';
  return { status, appendix, ...(status === 'SUSPENDED' ? { snapshot: row.accounts.price } : {}) };
}

const financial = (sector: Sector) => ['bank', 'insurance', 'broker', 'financial'].includes(sector);
const avg = (xs: number[]) => xs.reduce((s, n) => s + n, 0) / xs.length;

export function graham(row: Graham, single = false, cleanOnly = false) {
  const { accounts: a, sector, warning: w, points } = row;
  const check = gate(row, single ? 'graham' : 'screen', !financial(sector) &&
    !['REIT', 'shell'].includes(sector) && a.equity > 0);
  const years = Math.min(row.listed, row.availableYears ?? row.listed);
  const base = { ...check, symbol: row.symbol, historyLimited: years < (single ? 5 : 2),
    displayName: check.status === 'SUSPENDED' ? '⏸ Suspended ' + row.symbol : row.symbol };
  if (check.status !== 'NORMAL') return base;
  const h = row.haircut ?? { receivables: .75, inventory: .5, other: .25 };
  if (Object.values(h).some(x => !(x >= 0 && x <= 1)) || ![row.pe, row.pb, row.yieldPct, row.noLossYears].every(Number.isFinite)
      || !(a.liabilities >= 0) || !(years >= 0) || !Number.isInteger(row.noLossYears) || row.noLossYears < 0) {
    return { ...base, status: 'INCOMPLETE' as const };
  }
  const standard = a.cash + .75 * a.receivables + .5 * a.inventory + .25 * a.otherCA - a.liabilities;
  const ncav = a.cash + h.receivables * a.receivables + h.inventory * a.inventory + h.other * a.otherCA - a.liabilities;
  const marketRatio = ncav > 0 ? a.cap / ncav : undefined;
  const filters = {
    ncav: marketRatio !== undefined && marketRatio < 1.5,
    pe: row.pe > 0 && row.pe < 10, pb: row.pb > 0 && row.pb < 1.5, dividend: row.yieldPct > 3,
    coverage: a.currentAssets > 2 * a.liabilities, stability: row.noLossYears >= 5,
  };
  const q = w.quarterlyNcav.slice(-4);
  const declining = q.length === 4 && q.slice(1).every((n, i) => n < q[i]!);
  const warnings = [declining, w.insiderSelling, w.persistentNegativeOcf, w.lowPmi, w.arOutpacesSales].filter(Boolean).length;
  const trap = warnings >= 2;
  const status: Status = !single && (!Object.values(filters).every(Boolean) || (cleanOnly && warnings))
    ? 'HARD_FAIL' : warnings ? 'FLAGGED' : 'NORMAL';
  const horizon = trap ? 'trap' : { catalyst: '6–18m', rerating: '1–3y', organic: '3–5y' }[row.horizon];
  const tier = marketRatio === undefined || marketRatio >= 1.5 ? 'outside' : marketRatio < 1 ? 'ideal' : 'acceptable';
  const result = { ...base, status, ncav, marketRatio, tier, filters, warnings, trap, horizon, pe: row.pe, yieldPct: row.yieldPct,
    band: { current: a.price, standard: standard / a.shares, adjusted: ncav / a.shares, reference: ncav * .67 / a.shares } };
  if (status === 'HARD_FAIL' || !points) return result;
  const { ncav: n, pe, pb, dividend, debt, stability, adjustment } = points;
  const raw = [n, pe, pb, dividend, debt, stability];
  if (!raw.every(p => p >= 0) || raw.reduce((s, p) => s + p, 0) > 100 || !Number.isFinite(adjustment)) {
    throw new RangeError('Invalid supplied points');
  }
  const staticScore = n + pe + pb + dividend + debt + stability * Math.min(1, years / (single ? 5 : 2));
  return { ...result, staticScore, adjusted: staticScore + adjustment, points };
}

const weights = { moat: 35, allocation: 20, stability: 20, price: 15, runway: 10 } as const;
export function moat(row: Moat, options: { single?: boolean; relaxed?: boolean; includeLimited?: boolean } = {}) {
  const { accounts: a, history, sector, grades, special } = row;
  const limited = row.listed < 5 || row.risk;
  const institution = financial(sector);
  const applicable = a.equity > 0 && !['airline', 'preRevenue', 'shell'].includes(sector) &&
    (options.single || !limited || !!options.includeLimited);
  const check = gate(row, options.single ? 'moat' : 'screen', applicable);
  const base = { ...check, symbol: row.symbol, substitution: institution ? 'ROA/NIM/NPL/CAR' : undefined,
    historyLimited: !!row.risk || row.listed < (options.single ? 3 : 10) };
  if (check.status !== 'NORMAL') return base;
  if (!history.length || (!options.single && history.length < Math.min(5, Math.floor(row.listed))) ||
      !['wide', 'narrow', 'none'].includes(row.width) || !['ample', 'fair', 'expensive', 'overvalued'].includes(row.priceTier) ||
      !(a.assets > 0) ||
      (institution && (!special || !Number.isFinite(special.roa))) ||
      history.some(h => !(h.averageEquity > 0 && h.revenue > 0 && h.capex >= 0) ||
        ![h.income, h.operating, h.grossProfit].every(Number.isFinite))) {
    return { ...base, status: 'INCOMPLETE' as const };
  }
  const roe = history.slice(-10).map(h => h.income / h.averageEquity);
  const cash = history.slice(-10).map(h => h.operating - h.capex);
  const margins = history.slice(-10).map(h => h.grossProfit / h.revenue);
  const minMargin = sector === 'heavy' || sector === 'utility' ? .2 : .3;
  const filters = {
    profitability: institution ? special!.roa >= .01 && special!.nimStable : avg(roe.slice(-5)) >= .15,
    leverage: institution ? special!.capitalAdequate : a.liabilities / a.assets <= .5,
    cash: institution ? special!.positiveProxy : cash.slice(-3).every(v => v > 0),
    years: row.listed >= 5, margin: institution ? special!.nplAcceptable : margins.at(-1)! >= minMargin,
  };
  const metrics = { roe, cash, margins, minMargin, leverage: a.liabilities / a.assets,
    intensity: history.slice(-10).map(h => h.capex / h.revenue) };
  const details = { ...base, filters, metrics };
  if (!options.single && Object.values(filters).filter(x => !x).length > (options.relaxed ? 3 : 1)) {
    return { ...details, status: 'HARD_FAIL' as const };
  }
  const dims = Object.keys(weights) as (keyof typeof weights)[];
  const ratings = dims.map(k => grades?.[k]);
  if (options.single) ratings.push(row.health!);
  if (!ratings.every(r => r && Number.isInteger(r.stars) && r.stars >= 1 && r.stars <= 5 && r.evidence.trim())) {
    return { ...details, status: 'INCOMPLETE' as const };
  }
  const factor = Math.min(1, row.listed / (options.single ? 3 : 10), history.length / (options.single ? 3 : 10));
  const score = dims.reduce((sum, k) => sum + grades[k].stars / 5 * weights[k] * (k === 'stability' ? factor : 1), 0);
  const period = ['', '', '', '1–3y', '3–5y', '5y+'][grades.moat.stars] || 'outside framework';
  const verdict = row.width !== 'wide' || !row.financialsClean || row.priceTier === 'overvalued' ? 'fail'
    : row.priceTier === 'expensive' ? 'partial' : 'meets';
  return { ...details, verdict, period, quality: row.width, price: row.priceTier, ratings: grades,
    horizonWarning: row.horizonYears !== undefined && row.horizonYears < 3,
    ...(options.single ? { health: row.health, stability: grades.stability.stars * factor,
      allocation: grades.allocation.stars * factor } : { score }) };
}

export async function batches<T>(symbols: string[], fetcher: (symbol: string) => Promise<T>) {
  if (symbols.length > 300 || new Set(symbols).size !== symbols.length) throw new RangeError('Expected up to 300 distinct listings');
  const rows: T[] = [], missing: string[] = [];
  for (let i = 0; i < symbols.length; i += 20) {
    const results = await Promise.allSettled(symbols.slice(i, i + 20).map(async symbol => fetcher(symbol)));
    results.forEach((r, j) => r.status === 'fulfilled' ? rows.push(r.value) : missing.push(symbols[i + j]!));
  }
  return { rows, missing };
}

type GrahamKey = 'adjusted' | 'staticScore' | 'marketRatio' | 'pe' | 'yieldPct';
export function grahamScreen(rows: Graham[], order: GrahamKey = 'adjusted', limit = 10, cleanOnly = false) {
  if (rows.length > 300 || !Number.isInteger(limit) || limit < 10 || limit > 20) throw new RangeError('Graham batch bounds');
  const checked = rows.map(r => graham(r, false, cleanOnly));
  const accepted = checked.filter(r => r.status === 'NORMAL' || r.status === 'FLAGGED');
  const key = (r: typeof checked[number]) => (r as Partial<Record<GrahamKey, number>>)[order];
  const asc = order === 'marketRatio' || order === 'pe';
  const ranked = accepted.filter(r => Number.isFinite(key(r))).sort((a, b) =>
    (asc ? 1 : -1) * (key(a)! - key(b)!) || a.symbol.localeCompare(b.symbol)).slice(0, limit);
  return { ranked, checked, unranked: accepted.filter(r => !Number.isFinite(key(r))).map(r => r.symbol),
    total: rows.length, passed: accepted.length, clean: accepted.filter(r => r.status === 'NORMAL').length,
    excluded: checked.filter(r => r.status === 'NOT_APPLICABLE').length,
    averageYieldPct: ranked.length ? avg(ranked.map(r => ('yieldPct' in r ? r.yieldPct : NaN))) : undefined };
}

export function moatScreen(rows: Moat[], limit = 5, relaxed = false, includeLimited = false) {
  if (rows.length > 300 || !Number.isInteger(limit) || limit < 3 || limit > 5) throw new RangeError('Moat batch bounds');
  const checked = rows.map(r => moat(r, { relaxed, includeLimited }));
  const cards = checked.filter(r => 'score' in r && r.score !== undefined)
    .sort((a, b) => ('score' in b ? b.score! : 0) - ('score' in a ? a.score! : 0) || a.symbol.localeCompare(b.symbol))
    .slice(0, limit);
  return { cards, checked };
}

export type Report =
  | { kind: 'moat'; row: Moat }
  | { kind: 'graham'; row: Graham }
  | { kind: 'moatScreen'; rows: Moat[]; rationale: string; horizon: string }
  | { kind: 'grahamScreen'; rows: Graham[]; order?: GrahamKey };

export function report(data: Report, language: Locale) {
  if (!Object.hasOwn(disclaimer, language)) throw new Error('Missing language');
  let body: unknown;
  switch (data.kind) {
    case 'moat': body = moat(data.row, { single: true }); break;
    case 'graham': {
      const r = graham(data.row, true);
      body = 'filters' in r ? {
        score: 'staticScore' in r ? { static: r.staticScore, adjusted: r.adjusted, trap: r.trap } : null,
        filters: r.filters, warnings: r.warnings, waiting: { period: r.horizon, yieldPct: r.yieldPct },
        liquidation: r.ncav, prices: r.band, summary: { symbol: r.symbol, status: r.status, limited: r.historyLimited },
        appendix: r.appendix,
      } : r;
      break;
    }
    case 'moatScreen':
      if (!data.rationale.trim() || !data.horizon.trim()) throw new Error('Missing context');
      body = { ...moatScreen(data.rows), rationale: data.rationale, horizon: data.horizon };
      break;
    case 'grahamScreen': body = grahamScreen(data.rows, data.order); break;
    default: throw new TypeError('Unknown report');
  }
  return { body, disclaimer: disclaimer[language] };
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) throw new Error('Expected a JSON input file or - for stdin');
  const { data, language } = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
  console.log(JSON.stringify(report(data, language), null, 2));
}
