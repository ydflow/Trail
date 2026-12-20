import type { FilingReference } from './filings.ts';
import type { ResearchReport } from './research.ts';
import type { ReviewTopic } from './retrieval.ts';
import type { ReportChecks } from './verification.ts';

export interface JudgmentLink {
  id: string;
  role: 'basis' | 'challenge' | 'clause' | 'section';
  field: string;
  ref?: FilingReference;
  period?: string;
  page?: number;
  value?: string;
  unit?: string;
  claim?: string;
}
export interface Judgment {
  key: string;
  topic?: ReviewTopic;
  state: 'open' | 'verified' | 'withdrawn' | 'reported' | 'missing';
  title: string;
  text: string;
  links: JudgmentLink[];
}
export interface JudgmentGraph {
  reportId: string;
  symbol: string;
  generatedAt: number;
  strategy?: string;
  blocked: boolean;
  rows: Judgment[];
}
export interface JudgmentChange extends Judgment {
  changed: boolean;
  previous?: Judgment;
  removed?: boolean;
}

// Compare dated, verified facts, never ranking scores or a shared search term.
// A challenge is a required cross-check, not proof of the inverse conclusion.
export function judgmentGraph(report: ResearchReport, checks?: ReportChecks): JudgmentGraph {
  if (checks && checks.reportId !== report.id) throw new Error('Wrong verification snapshot');
  const review = report.probeReview;
  const rows: Judgment[] = [];
  const facts = new Map<string, JudgmentLink>();
  for (const c of checks?.claims ?? []) {
    const src = c.sources[0];
    if (!c.id.startsWith('pdf-') || !src?.ref || src.symbol !== report.symbol || c.status !== 'supported') continue;
    const { documentId, segmentId } = src.ref;
    const clause = c.field === 'PDF' && review?.termsConfirmed &&
      [report.retrieval?.probe?.before.confirmedTerms,
        ...report.retrieval?.probe?.branches.filter(b => b.target === 'settlement').flatMap(b => b.accepted) ?? []]
        .some(r => r?.documentId === documentId && r.segmentId === segmentId);
    if (!clause && c.semantic !== 'supported') continue;
    const id = [documentId, src.version, segmentId].join('/');
    facts.set(id, { id, field: c.field, ref: src.ref, period: src.period, page: src.page,
      role: clause ? 'clause' : /销售商品|营业收入/.test(c.field) ? 'challenge' : 'basis',
      value: c.expected, unit: c.unit });
  }
  const sources = [...facts.values()].sort((a,b) => a.role.localeCompare(b.role) ||
    (b.period ?? '').localeCompare(a.period ?? '') || a.id.localeCompare(b.id));
  const used = new Set<string>();
  for (const topic of review?.before ?? []) {
    const links = sources.filter(f => f.role === 'clause' ? topic === 'terms'
      : f.field === '合同负债' || f.field === '销售商品、提供劳务收到的现金' ||
        (topic === 'demand' && f.field === '营业收入'));
    for (const link of links) used.add(link.id);
    const state = review!.withdrawn.includes(topic) ? 'withdrawn'
      : links.some(l => l.role === 'clause') ? 'verified'
      : !links.length || checks?.blocked ? 'missing' : 'open';
    rows.push({ key: topic, topic, state, title: '', text: '', links });
  }
  const byField = new Map<string, Judgment>();
  for (const link of sources) {
    if (used.has(link.id)) continue;
    const group = byField.get(link.field) ?? { key: 'field:' + link.field, title: link.field,
      state: 'verified' as const, text: '', links: [] as JudgmentLink[] };
    group.links.push({ ...link, role: 'basis' });
    byField.set(link.field, group);
  }
  rows.push(...byField.values());
  const keys = new Map<string, number>();
  for (const section of report.sections) {
    const n = (keys.get(section.key) ?? 0) + 1;
    keys.set(section.key, n);
    rows.push({ key: 'section:' + section.key + ':' + n, title: section.title, text: section.summary,
      state: 'reported', links: section.evidence.map((e, i) => ({
        id: e.runId + '/' + i, role: 'section', field: e.capabilityId, claim: e.claim,
      })) });
  }
  return { reportId: report.id, symbol: report.symbol, generatedAt: report.generatedAt,
    strategy: report.plan?.strategyVersion ?? report.strategyId,
    blocked: !!report.verification && (!checks || checks.blocked || report.verification.blocked), rows };
}

function signature(row: Judgment) {
  // Refreshing a capability run ID alone does not change a judgment.
  return JSON.stringify([row.state, row.title, row.text, row.links.map(l =>
    l.ref ? [l.role, l.field, l.id, l.period, l.value, l.unit] : [l.field, l.claim])]);
}

export function compareJudgments(previous: JudgmentGraph | undefined, current: JudgmentGraph): JudgmentChange[] {
  if (previous && previous.symbol !== current.symbol) throw new Error('Different instruments');
  const prior = new Map(previous?.rows.map(row => [row.key, row]));
  const changes: JudgmentChange[] = current.rows.map(row => {
    const old = prior.get(row.key);
    prior.delete(row.key);
    return { ...row, previous: old, changed: old ? signature(old) !== signature(row)
      : !!previous || !!row.topic || row.state === 'verified' };
  });
  for (const old of prior.values()) {
    changes.push({ key: old.key, title: old.title, topic: old.topic, text: '', links: [],
      previous: old, removed: true, state: 'missing', changed: true });
  }
  return changes;
}
