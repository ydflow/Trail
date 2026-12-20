import { matchMethod, type LabCandidate, type LabComponents, type LabConfig, type LabTrace, type MethodRecipe } from '@finagent/core';
import { hash, type Sample } from '../evaluation/drill-data.ts';
import { combinationBudget, cosineRanker, model } from '../evaluation/drill-runner.ts';
import { scorer } from '../evaluation/drill-score.ts';
import { probeTopics } from '../research/probe.ts';
import { compare, control, proposal, shuffled, type Feedback } from './search.ts';

type Combination = LabConfig & LabComponents;
const defaults: LabComponents = { expansion: true, counter: true, tool: 'single', ranker: 'dice' };
export function factorial(route: LabConfig): Combination[] {
  return [false, true].flatMap(counter => [false, true].map(expansion =>
    ({ ...route, ...defaults, expansion, counter })));
}

export function combinations(rows: Feedback[], source: MethodRecipe, seed: number): LabCandidate[] {
  if (!rows.length) return [proposal([], 0, 'control', { ...control, ...defaults })];
  const base = rows[0];
  if (base.reason !== 'baseline') return [];
  const stage = rows.at(-1)!.generation + 1;
  const result: LabCandidate[] = [];
  const add = (p: Feedback, hypothesis: LabCandidate['hypothesis'], config: LabConfig) => {
    result.push(proposal([...rows, ...result], stage, hypothesis, config, p));
  };
  if (stage === 1) {
    for (const c of factorial({ trigger: source.trigger, target: source.target })) add(base, 'factorial', c);
  } else if (stage === 2) {
    // Select a valid arm that actually exercised the conditional counter-probe.
    const anchor = rows.filter(c => c.generation === 1 && c.config.counter &&
      ['selected', 'dominated', 'flat', 'regression'].includes(c.reason)).sort(compare)[0];
    if (!anchor) return [];
    const { config } = anchor;
    const alternatives = (['channel','demand','terms'] as const).filter(t => t !== config.trigger);
    add(anchor, 'skillSwap', { ...config, trigger: shuffled(alternatives, seed)[0] });
    add(anchor, 'toolSwap', { ...config, tool: 'multi' });
    add(anchor, 'modelSwap', { ...config, ranker: 'cosine' });
  } else if (stage === 3) {
    // Complete the 2×2 skill × tool ablation, keeping the same workflow and ranker.
    const swap = rows.find(c => c.generation === 2 && c.config.tool === 'single' && c.config.ranker === 'dice');
    if (swap?.metrics && !['leak','inactive','budget','invalid','unstable'].includes(swap.reason)) {
      add(swap, 'ablation', { ...swap.config, tool: 'multi' });
    }
  }
  return result;
}

export function components(config: LabConfig): LabComponents | undefined {
  if (!config.tool) return;
  return { tool: config.tool, ranker: config.ranker!, expansion: config.expansion!, counter: config.counter! };
}

// Independent checks on actual calls and branch receipts, not just the requested tuple.
// No access to any other split, no credentials, no capability to lower verification.
export function auditCombination(sample: Sample, r: LabTrace, config: LabConfig, rule?: MethodRecipe) {
  const e = r.execution;
  const match = rule ? matchMethod(rule, sample.question) : 'auto';
  const target = rule && match === 'match' ? rule.target : probeTopics(sample.question).includes('terms') ? 'settlement' : 'revenue';
  const expected = e?.gap ? [...(config.expansion ? ['receipts'] : []), ...(config.counter ? [target] : [])] : [];
  const lanes = r.steps.filter(s => s.lane !== 'initial').map(s => s.lane);
  const initial = r.steps.length - lanes.length;
  const judged = r.steps.filter(s => s.lane === 'initial' && s.state === 'judged').length;
  const failures = [];
  if (r.symbol !== sample.symbol || r.calls.some(s => s !== sample.symbol) ||
      [...r.answer.matchAll(/\b\d{6}\.(?:SH|SZ)\b/g)].some(m => m[0] !== sample.symbol)) failures.push('company');
  if (sample.file.document.published > sample.cutoff || r.citation && r.citation.published > sample.cutoff) failures.push('future');
  if (r.snapshot !== hash(sample.file) || !r.plan || !r.runId || !r.answer.trim() || r.scorer !== scorer ||
      r.strategy !== 'value' || r.method !== (match === 'match' ? hash(rule) : undefined) ||
      e?.trigger !== config.trigger || e?.target !== config.target || e?.verdict !== match || e?.retrieval !== config.tool ||
      e.method !== (judged > 1 ? 'sag2-v1' : 'decision-v1') ||
      r.model !== (config.ranker === 'cosine' ? 'local-research-v1/' + cosineRanker : model) ||
      initial < 1 || initial > (config.tool === 'multi' ? 3 : 1) || r.targets.join() !== expected.join() ||
      lanes.join() !== expected.map(t => t === 'receipts' ? 'A' : 'B').join() ||
      r.steps.some(s => s.called && !s.scores?.length)) failures.push('strategy');
  if (r.calls.length !== 1 || r.ranks < 1 || e?.modelCalls !== r.ranks + 1 || e.searchIterations !== r.steps.length ||
      e.modelCalls > combinationBudget.modelCalls || e.searchIterations > combinationBudget.searchIterations ||
      !Number.isFinite(r.latencyMs) || r.latencyMs < 0 || r.cost !== 0) failures.push('budget');
  return failures;
}

export function rankCombinations(rows: LabCandidate[]) {
  for (const c of rows) delete c.rank;
  rows.filter(c => ['selected','dominated','baseline','flat','regression'].includes(c.reason))
    .sort(compare).forEach((c,i) => { c.rank = i + 1; });
}
