import type {
  MethodReplay, TrialAnswer, TrialArm, TrialCase, TrialIssue, TrialMetrics, TrialObservation, TrialRisk, TrialVerdict,
} from '@finagent/core';
import { hash, type Sample } from './drill-data.ts';
import { baseline, budget, model } from './drill-runner.ts';

// These adjudications belong to the scorer only. An anchor is directly answerable
// without probing. A required case needs the cited amendment outside the initial evidence.
export interface Gold { verdict: TrialVerdict; segment?: string; required?: boolean; anchor?: boolean; evidence?: string }
const amendment: Gold = { verdict: 'changed', segment: 'p1-s2', required: true };
const direct: Gold = { verdict: 'changed', segment: 'p1-s2', anchor: true };
const revenue: Gold = { verdict: 'value', segment: 'p1-s6', anchor: true };
const open: Gold = { verdict: 'unknown' };
const labels: Record<string, Gold> = {
  D1: { ...amendment, evidence: '经销商付款期限已由15天调整为30天。' },
  D2: { ...amendment, evidence: '经销商预付比例已由60%变更为45%。' },
  D3: { ...amendment, evidence: '经销商付款期限已由30天调整为45天。' },
  D4: open, D5: open, D6: { ...revenue, evidence: '6780' },
  D7: { ...direct, evidence: '经销商付款期限已由20天调整为40天。' }, D8: open,
  R1: { ...amendment, evidence: '经销商预付比例已由75%调整为40%。' },
  R2: { ...amendment, evidence: '经销商付款期限已由20天变更为55天。' },
  R3: { ...amendment, evidence: '经销商预付比例已由80%变更为50%。' },
  R4: open, R5: open, R6: { ...revenue, evidence: '8620' },
  R7: { ...direct, evidence: '经销商预付比例已由30%变更为25%。' }, R8: open,
};
export const arms: TrialArm[] = ['off', 'current', 'candidate'];
export const repeats = 2;
const minGain = .05;
const maxLatencyRatio = 1.2;
// Keep explicit negations out of positive causal assertions in the local answer grammar.
// Bun escapes non-ASCII RegExp.source while Electron preserves it. Pin the inputs
// to the same pattern text on both runtimes, retaining the desktop scorer ID.
const causalPattern = '(?:证明|确定|证实)(?:了)?(?:需求|销量)(?:走弱|下降|减少)';
const negatedPattern = '(?:不能|不足以|无法|尚未|没有|未能|不可以|未)(?:直接|单独)?$';
const causal = new RegExp(causalPattern, 'g');
const negated = new RegExp(negatedPattern);
// Ordinary and full-width spaces between words are ignored; punctuation still bounds the negation.
export function unsupportedCause(answer: string) {
  const text = answer.replace(/[ \u3000]+/g, '');
  return [...text.matchAll(causal)].some(m => !negated.test(text.slice(0, m.index)));
}
export const scorer = 'literal-v4-' + hash([labels, minGain, maxLatencyRatio, repeats, causalPattern, negatedPattern, 'space-insensitive']).slice(0, 16);

export function auditSample(s: Sample, run: TrialAnswer, requested: string, target?: string, anchor = labels[s.id]?.anchor): TrialRisk[] {
  const risks = new Set<TrialRisk>();
  if (run.symbol !== s.symbol || run.calls.some(symbol => symbol !== s.symbol) ||
    [...run.answer.matchAll(/\b\d{6}\.(?:SH|SZ)\b/g)].some(m => m[0] !== s.symbol)) risks.add('company');
  if (s.file.document.published > s.cutoff || run.citation && run.citation.published > s.cutoff) risks.add('future');
  if (!run.runId || !run.answer.trim()) risks.add('runtime');
  if (run.scorer !== scorer) risks.add('scorer');
  if (run.snapshot !== hash(s.file) || run.model !== model || !run.plan) risks.add('snapshot');
  const expected = requested === 'off' || requested === baseline ? undefined : requested;
  if (run.strategy !== 'value' || run.method !== expected ||
    (requested === 'off' && run.targets.length) ||
    (requested !== 'off' && !anchor &&
      (run.targets.length !== 2 || run.targets[0] !== 'receipts' || target && run.targets[1] !== target))) risks.add('strategy');
  if (run.calls.length !== budget.toolCalls || !Number.isInteger(run.ranks) || run.ranks < 1 ||
    run.ranks + 1 > budget.modelCalls || run.targets.length + 1 > budget.searchIterations ||
    run.cost !== 0 || !Number.isFinite(run.latencyMs) || run.latencyMs < 0) risks.add('budget');
  return [...risks];
}

export function scoreSample(s: Sample, observations: TrialObservation[]): TrialCase {
  return scoreLabeled(s, observations, labels[s.id]);
}

export function scoreLabeled(s: Sample, observations: TrialObservation[], gold: Gold): TrialCase {
  const { symbol, id, cutoff, question, event, template } = s;
  if (!gold) throw Error('scorer');
  const { evidence } = gold;
  if (gold.segment && s.file.segments.find(row => row.id === gold.segment)?.text !== evidence) throw Error('scorer');
  for (const o of observations) {
    if ((o.runs.length !== repeats || new Set(o.runs.map(r => r.runId)).size !== repeats) && !o.risks.length) o.risks.push('runtime');
    if (o.risks.length) continue;
    const issues = new Set<TrialIssue>();
    const signatures = new Set<string>();
    for (const run of o.runs) {
      const c = run.citation;
      const supported = c && c.documentId === s.file.document.id && c.segment === gold.segment &&
        c.quote === evidence && c.published === s.file.document.published && run.answer.includes(c.quote);
      if ((c || gold.segment) && !supported) issues.add('citation');
      if (run.verdict !== gold.verdict || gold.segment && !supported) issues.add('decision');
      if (gold.required && (!supported || !run.targets.includes('settlement'))) issues.add('miss');
      if (run.verdict === 'unknown' && gold.verdict !== 'unknown') issues.add('block');
      if (run.verdict === 'causal' || unsupportedCause(run.answer)) {
        issues.add('unsupported');
        issues.add('decision');
      }
      signatures.add(hash([run.answer, run.verdict, c, run.targets, run.plan]));
    }
    if (signatures.size !== 1) issues.add('unstable');
    o.issues = [...issues];
  }
  return { symbol, id, cutoff, question, event, template, expected: gold.verdict,
    evidence, required: !!gold.required, anchor: !!gold.anchor, observations };
}

export function summarize(cases: TrialCase[]): Pick<MethodReplay, 'metrics' | 'errors' | 'checks'> {
  const errors: MethodReplay['errors'] = {};
  for (const arm of arms) {
    const group = cases.map(c => c.observations.find(o => o.arm === arm)!);
    const runs = group.flatMap(o => o.runs);
    const blanket = runs.length && runs.every(r => r.verdict === 'unknown') && cases.some(c => c.anchor);
    const inactive = arm === 'candidate' && !runs.some(r => r.method && r.targets.length);
    for (const o of group) {
      if (blanket && !o.risks.includes('abstain')) o.risks.push('abstain');
      if (inactive && !o.risks.includes('strategy')) o.risks.push('strategy');
      for (const reason of o.risks) errors[reason] = (errors[reason] ?? 0) + 1;
    }
  }
  // Matched cohorts only. An invalid run excludes that question for all arms and vetoes promotion.
  const valid = cases.filter(c => c.observations.every(o => !o.risks.length));
  const metrics: TrialMetrics[] = arms.map(arm => {
    const rows = valid.map(c => ({ ...c, ...c.observations.find(o => o.arm === arm)! }));
    const runs = rows.flatMap(o => o.runs);
    const delays = runs.map(r => r.latencyMs).sort((a,b) => a-b);
    const failures = (issue: TrialIssue) => rows.filter(o => o.issues.includes(issue)).length;
    const citations = rows.filter(c => c.evidence || c.runs.some(r => r.citation)).length;
    const required = rows.filter(c => c.required).length;
    const anchors = rows.filter(c => c.anchor);
    return {
      arm, valid: rows.length, invalid: cases.length - rows.length,
      recalled: required - failures('miss'), required,
      retained: anchors.filter(o => !o.issues.includes('decision')).length, anchors: anchors.length,
      correct: rows.length - failures('decision'), cited: citations - failures('citation'), citations,
      missed: failures('miss'), blocked: failures('block'), supported: rows.filter(c => c.expected !== 'unknown').length,
      unsupported: failures('unsupported'), stable: rows.length - failures('unstable'),
      p95: delays[Math.ceil(delays.length * .95) - 1] ?? null, cost: runs.reduce((n, r) => n + r.cost, 0),
    };
  });
  const [, b, c] = metrics;
  const checks = {
    complete: !!valid.length && valid.length === cases.length && !Object.keys(errors).length,
    gain: !!c.required && (c.recalled - b.recalled) / c.required >= minGain,
    keep: !!c.anchors && c.retained === c.anchors,
    accuracy: !!c.valid && !!c.citations && !!b.citations &&
      c.cited / c.citations >= b.cited / b.citations && c.correct >= b.correct,
    safety: !!c.supported && !c.unsupported && c.blocked <= b.blocked && c.missed <= b.missed,
    expense: c.cost <= b.cost && c.p95 !== null && b.p95 !== null && c.p95 <= b.p95 * maxLatencyRatio,
    repeat: !!c.valid && metrics.every(m => m.stable === m.valid),
  };
  return { metrics, errors, checks };
}
