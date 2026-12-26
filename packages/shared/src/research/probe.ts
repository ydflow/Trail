import type {
  DecisionLedger, FilingQuery, FilingReference, KeywordSearch, ProbeBranch, ProbeReview, ProbeTrace, ReviewTopic,
} from '@finagent/core';
import { locateFact, type FilingSource } from '../filings/facts.ts';
import { retrieve, type RetrievalOptions } from '../retrieval/path.ts';
import { calculate } from './recalculation.ts';
import { verifyLiteral } from './claim-verifier.ts';

const plans = {
  receipts: { query: '累计销售收现', seed: ['销售商品提供劳务收到的现金', '销售收现'] },
  settlement: { query: '经销商预付比例、付款期限和结算方式', seed: ['预付比例', '付款期限', '结算方式', '先款后货', '预收货款'] },
  revenue: { query: '累计营业收入', seed: ['营业收入'] },
};

export function probeTopics(question: string): ReviewTopic[] {
  const topics: ReviewTopic[] = [];
  if (/多少|是多少|数值|余额为几/.test(question) && !/因果|原因|是否|说明|导致|变更|改变|为何/.test(question)) return [];
  if (/需求|销量|动销|终端|销售下滑/.test(question)) topics.push('demand');
  if (/付款条件|结算|打款|预付比例|付款期限/.test(question) ||
      (topics.length && /合同负债|预收|经销商/.test(question))) topics.push('terms');
  return topics;
}

const key = (ref: FilingReference) => ref.documentId + '/' + ref.segmentId;
const original = (file: FilingSource, ref: FilingReference) => file.segments.find(s => s.id === ref.segmentId);

// A literal, completed change in a dealer's obligation. Exclude prospective,
// quoted, negated or ambiguous statements. Never infer volume from a clause.
export function dealerAmendment(file: FilingSource, ref: FilingReference) {
  const row = original(file, ref);
  if (row?.kind !== 'paragraph' || row.manual) return;
  const match = /^(?:本公司|公司)?经销商(预付比例|付款期限)已由(\d{1,3})([%％天])(?:调整|变更)为(\d{1,3})([%％天])[。.]?$/.exec(row.text.replace(/\s+/g, ''));
  // 两个百分号的全角、半角可以不同，但不能与天数混用。
  const days = match && [match[3], match[5]].filter(unit => unit === '天').length;
  if (match && Number(match[2]) !== Number(match[4]) &&
    (match[1] === '预付比例' ? days === 0 && Math.max(+match[2], +match[4]) <= 100 : days === 2)) {
    return { field: match[1] === '预付比例' ? 'advance' : 'deadline', from: Number(match[2]), to: Number(match[4]) };
  }
}

export function changedTerm(file: FilingSource, ref: FilingReference) {
  return !!dealerAmendment(file, ref);
}

export function useful(file: FilingSource, ref: FilingReference, target: ProbeBranch['target']) {
  if (file.document.id !== ref.documentId) return false;
  if (target === 'settlement') return changedTerm(file, ref);
  const value = locateFact(file, ref)?.numeric;
  if (!value) return false;
  const field = target === 'receipts' ? '销售商品、提供劳务收到的现金' : '营业收入';
  return verifyLiteral({ field, sources: [value], operation: 'value',
    status: calculate('amount', [value]).status }) === 'supported';
}

type Trial = RetrievalOptions & { lanes?: ('A' | 'B')[]; ledger: DecisionLedger; limit: number; target?: 'settlement' | 'revenue' };

export function secondProbe(open: ReviewTopic[], target?: Trial['target']) {
  return target ?? (open.includes('terms') ? 'settlement' : 'revenue');
}

export async function compareProbes(query: FilingQuery, files: FilingSource[], base: KeywordSearch,
  attached: FilingReference[], opts: Trial): Promise<ProbeTrace> {
  const topics = probeTopics(query.query);
  const evidence = [...new Map([...attached, ...base.hits.map(h => h.ref)].map(r => [key(r), r])).values()];
  const source = (ref: FilingReference) => files.find(f => f.document.id === ref.documentId);
  const confirmedTerms = topics.includes('terms') ? evidence.find(ref => {
    const file = source(ref);
    return file && changedTerm(file, ref);
  }) : undefined;
  const open = topics.filter(t => t !== 'terms' || !confirmedTerms);
  const before = { open, evidence, ...(confirmedTerms && { confirmedTerms }) };
  const { steps } = opts.ledger;
  const initial = steps.filter(s => s.lane === 'initial');
  if (!open.length) return { before, stop: 'noGap', branches: [] };
  if (!initial.length || initial.some(s => s.state !== 'judged')) return { before, stop: 'unavailable', branches: [] };
  const lanes = opts.lanes ?? ['A', 'B'];
  if (initial.length + lanes.length > opts.limit) return { before, stop: 'budget', branches: [] };
  // Each lane gets exactly one fresh retrieval, using the original scope.
  // Serialize only to keep the shared reservation journal crash-consistent.
  const trials: ProbeBranch[] = [];
  for (const lane of lanes) {
    const target = lane === 'A' ? 'receipts' : secondProbe(open, opts.target);
    const { query: text, seed } = plans[target];
    const result = await retrieve({ ...query, query: text, decision: 'single' }, files, { ...opts, seed, lane });
    const { state, called, elapsedMs } = steps.find(s => s.lane === lane)!;
    trials.push({ lane, target, state, called, elapsedMs, hits: result.hits.map(h => h.ref),
      accepted: [], duplicates: 0 });
  }

  await opts.validate?.();
  const seen = new Set<string>();
  const duplicate = (file: FilingSource, ref: FilingReference) => {
    const row = original(file, ref);
    const fact = locateFact(file, ref)?.numeric;
    const identity = fact ? [fact.field, fact.period, fact.basis, fact.value, fact.unit]
      : row?.kind === 'paragraph' ? [file.document.period, row.text.replace(/\s+/g, '')] : [key(ref)];
    const signature = JSON.stringify(identity);
    const found = seen.has(signature);
    seen.add(signature);
    return found;
  };
  for (const ref of evidence) {
    const file = source(ref);
    if (file) duplicate(file, ref);
  }
  for (const trial of trials) {
    if (trial.state !== 'judged') continue;
    for (const ref of trial.hits) {
      const file = source(ref);
      if (!file) continue;
      if (duplicate(file, ref)) trial.duplicates++;
      else if (useful(file, ref, trial.target)) trial.accepted.push(ref);
    }
  }
  return { before, branches: trials, stop: 'compared' };
}

export function assessment(probe: ProbeTrace, withdrawn: ReviewTopic[] = [], discarded = false): ProbeReview {
  const termsConfirmed = !!probe.before.confirmedTerms || !discarded && probe.branches.some(b => b.target === 'settlement' && b.accepted.length > 0);
  const before = probe.before.confirmedTerms ? [...probe.before.open, 'terms' as const] : probe.before.open;
  return {
    before, withdrawn, discarded, termsConfirmed,
    open: before.filter(t => !withdrawn.includes(t) && !(t === 'terms' && termsConfirmed)),
    added: discarded ? 0 : probe.branches.reduce((n, b) => n + b.accepted.length, 0),
    results: probe.branches.map(b => ({ target: b.target, state: b.state, useful: b.accepted.length > 0 })),
  };
}

export function describeReview(review: ProbeReview, locale?: string) {
  const en = locale === 'en-US';
  const text = [en ? 'Verified additions · ' + review.added : '补查新增并核验 ' + review.added + ' 项原文证据。'];
  if (review.discarded) text.push(en ? 'All additions discarded.' : '已放弃全部补查结果。');
  if (review.termsConfirmed) text.push(en ? 'A dealer term changed. Only the cited clause is verified.' : '原文明确披露经销商条款变更，仅确认所引条款。');
  if (review.open.includes('demand')) text.push(en ? 'Open · Comparable unit sales. Cash receipts alone cannot establish weaker demand.'
    : '待查同口径终端销量。余额和收现不能单独证明需求走弱。');
  if (review.open.includes('terms')) text.push(en ? 'Open · A dated change in dealer payment terms.'
    : '待查经销商付款条件变更原文，暂不能确认调整。');
  if (review.withdrawn.length) text.push(en ? 'Withdrawn hypotheses · ' + review.withdrawn.length : '已按异议撤回 ' + review.withdrawn.length + ' 条解释。');
  return text.join(' ');
}
