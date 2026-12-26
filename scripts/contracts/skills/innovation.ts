/** Offline reconciliation for the innovation brief. Monetary inputs share one currency and scale. */
import { ratio } from './series.ts';

type Citation = { publisher: string; report: string; year: number; url: string; fetched: string; period: string };
type Scenario = { tam: number; source: Citation | '估算'; share: number; margin: number; multiple: number };
type Grade = 'weak' | 'medium' | 'strong';
const forward = ['consensus', 'runway', 'dilution', 'capacity', 'milestones', 'pipeline', 'readiness'] as const;

export interface Innovation {
  sector: 'traditional' | 'disrupted' | 'mature' | 'candidate';
  platform?: 'ai' | 'robotics' | 'storage' | 'multiomics' | 'blockchains';
  annualCommercialUsd: number; commercialPath18m: boolean; listedYears: number; scaleYears: number;
  pivot: boolean; spacMonths?: number; horizonYears?: number;
  reports: { income: Citation; balance: Citation; cash: Citation; quote: Citation; segments: Citation };
  lag?: string;
  accounts: {
    income: number; dividends: number; otherRetained: number; retainedChange: number;
    nonCash: number; workingCapitalIncrease: number; operating: number;
    cashBefore: number; cash: number; cashMovement: number;
    revenue: number; segments: { revenue: number; innovation: boolean }[];
    innovationRatio: number; research: number; researchRatio: number;
    receivables: number; inventory: number; otherCA: number; currentAssets: number;
    shortDebt: number; longDebt: number; otherLiabilities: number; liabilities: number;
    price: number; shares: number; cap: number;
  };
  learning: { rate: number; source: Citation } | null;
  assumptions: Record<'bear' | 'base' | 'bull', Scenario>;
  assessment: {
    platform: Grade; revenue: Grade; research: Grade; vision: Grade;
    quantified: boolean; suitable: boolean; alternative: string;
  };
  outlook?: Partial<Record<typeof forward[number], Citation>> & {
    yearFiveShares?: number; runwayMonths?: number; highGrowth?: number; datedMilestone?: string;
  };
}

function cited(s?: Citation) {
  if (!s?.publisher?.trim() || !s.report?.trim() || !s.period?.trim() || !Number.isFinite(Date.parse(s.fetched))
    || !Number.isInteger(s.year) || s.year > new Date(s.fetched).getUTCFullYear()) return false;
  const url = URL.parse(s.url);
  return !!url && /^https?:$/.test(url.protocol) && !url.username && !url.password;
}

export function innovationBrief(x: Innovation) {
  const disclaimer = 'Independent analysis. No affiliation with or endorsement by ARK Invest or Cathie Wood. Not investment advice.';
  const warning = (x.horizonYears ?? 5) < 3 ? 'Five-year framework exceeds the requested horizon' : undefined;
  const common = { disclaimer, warning };
  const reject = (reason: string, alternative: string) => ({ ...common, status: 'reject' as const, reason, alternative });
  if (x.sector === 'traditional') return reject('A', 'sector comparables');
  if (x.sector === 'disrupted') return reject('B', 'transition costs');
  if (x.sector === 'mature') return reject('D', 'cash flow valuation');
  if (!x.platform) return reject('platform', 'business mix');
  if (!Number.isFinite(x.annualCommercialUsd) || x.annualCommercialUsd < 0) throw new Error('Missing revenue');
  if (!x.annualCommercialUsd || (x.annualCommercialUsd < 10e6 && !x.commercialPath18m)) {
    return reject('C', 'early milestones');
  }
  const young = x.listedYears < 3 || x.scaleYears < 3 || x.pivot || (x.spacMonths ?? 12) < 12;
  const a = x.accounts, r = x.reports, scenarios = x.assumptions;
  const rows = [scenarios.bear, scenarios.base, scenarios.bull];
  const failures: { name: string; gap?: number }[] = [];
  const check = (name: string, actual: number | undefined, expected: number, pct: number) => {
    const gap = actual === undefined ? NaN : actual - expected;
    if (!Number.isFinite(gap) || Math.abs(gap) > Math.abs(expected) * pct + Number.EPSILON * Math.abs(expected)) {
      failures.push({ name, gap: Number.isFinite(gap) ? gap : undefined });
    }
  };
  // Positive dividend payments and increases in working capital are outflows.
  check('retained', a.retainedChange + a.dividends - a.otherRetained, a.income, .03);
  check('operating', a.income + a.nonCash - a.workingCapitalIncrease, a.operating, .05);
  check('cash', a.cashMovement, a.cash - a.cashBefore, .01);
  check('segments', a.segments.reduce((sum, s) => sum + s.revenue, 0), a.revenue, .02);
  check('innovation', ratio(a.segments.reduce((sum, s) => sum + (s.innovation ? s.revenue : 0), 0),
    a.revenue), a.innovationRatio, 0);
  check('research', ratio(a.research, a.revenue), a.researchRatio, 0);
  check('assets', a.cash + a.receivables + a.inventory + a.otherCA, a.currentAssets, .02);
  check('liabilities', a.shortDebt + a.longDebt + a.otherLiabilities, a.liabilities, .02);
  check('capitalization', a.price * a.shares, a.cap, .02);
  const statements = [r.income, r.balance, r.cash, r.segments];
  if (!statements.every(cited) || !cited(r.quote)
    || (!x.lag?.trim() && new Set(statements.map(s => s.period)).size !== 1)) failures.push({ name: 'period' });
  if (rows.some(s => s?.source !== '估算' && !cited(s?.source))) failures.push({ name: 'tam' });
  if (x.learning !== null && (!cited(x.learning.source) || !Number.isFinite(x.learning.rate))) {
    failures.push({ name: 'learning' });
  }
  const appendix = { reports: r, lag: x.lag, tam: rows.map(s => s?.source),
    learning: x.learning?.source ?? '暂无公开权威数据', historyLimited: young, failures };
  if (failures.length) return { ...common, status: 'halt' as const, appendix };
  const m = x.assessment;
  if (!m.suitable || !m.quantified || a.innovationRatio < .2) {
    return { ...reject('suitability', m.alternative.trim() || 'business mix'), appendix };
  }
  const f = young ? x.outlook : undefined;
  const missing = young ? forward.filter(k => !cited(f?.[k])) : [];
  const shares = young && cited(f?.dilution) ? f?.yearFiveShares : young ? undefined : a.shares;
  const caution = young && (!Number.isFinite(Date.parse(f?.datedMilestone ?? '')) || missing.length
    || !Number.isFinite(f?.runwayMonths) || !(shares! > 0));
  const assessment = { ...m, vision: caution && m.vision === 'strong' ? 'medium' : m.vision };
  const base = { ...common, appendix, missing, assessment, young };
  if (!shares || shares <= 0 || !Number.isFinite(shares) || !(a.price > 0)
    || rows.some(s => !(s.tam > 0 && s.share >= 0 && s.share <= 1 && s.multiple >= 0)
      || !Number.isFinite(s.tam * s.share * s.margin * s.multiple))) {
    return { ...base, status: 'incomplete' as const };
  }
  const values = rows.map(s => {
    const terminal = s.tam * s.share * s.margin * s.multiple / shares;
    const discounted = terminal / 1.15 ** 5;
    return { ...s, terminal, discounted, upside: discounted / a.price - 1 };
  });
  const expectation = (values[0]!.discounted + 2 * values[1]!.discounted + values[2]!.discounted) / 4;
  const growth = (scenarios.bull.tam * scenarios.bull.share / a.revenue) ** .2 - 1;
  return { ...base, status: 'modeled' as const, values, shares, expectation, upside: expectation / a.price - 1,
    reviewBullGrowth: young && (!cited(f?.consensus) || f?.highGrowth === undefined || growth > 1.5 * f.highGrowth),
    stressRunway: young && cited(f?.runway) && (f?.runwayMonths ?? Infinity) < 24 };
}

export function innovationDraftIssues(draft: {
  risks: { kind: string; detail: string }[];
  condition: string; implication: string; event: string; date: string;
  figures: { label: string; source: Citation | '估算' }[];
}, young: boolean) {
  const issues: string[] = [];
  if (draft.risks.length !== 3 || new Set(draft.risks.map(r => r.detail.trim()).filter(Boolean)).size !== 3
    || (young && !draft.risks.some(r => ['runway', 'dilution', 'execution', 'readiness'].includes(r.kind)))) {
    issues.push('risks');
  }
  if (!draft.condition.trim() || !draft.implication.trim()
    || /(?:买入|卖出|買入|賣出|\b(?:buy|sell)\b)/i.test(draft.implication)) issues.push('conditional');
  if (!draft.event.trim() || !Number.isFinite(Date.parse(draft.date))) issues.push('observation');
  if (!draft.figures.length || draft.figures.some(f => !f.label.trim() ||
    !(cited(f.source === '估算' ? undefined : f.source) || (f.source === '估算' && /\bTAM\b/i.test(f.label))))) {
    issues.push('appendix');
  }
  return issues;
}

if (import.meta.main) {
  try {
    const data = await Bun.file(process.argv[2]!).json();
    const result = innovationBrief(data);
    const issues = result.status === 'modeled' && data.draft ? innovationDraftIssues(data.draft, result.young) : [];
    console.log(JSON.stringify({ ...result, issues }, null, 2));
    if (result.status !== 'modeled' || issues.length) process.exitCode = 1;
  } catch {
    console.error('Invalid innovation brief inputs');
    process.exitCode = 2;
  }
}
