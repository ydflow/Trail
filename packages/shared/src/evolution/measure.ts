import type { LabCandidate, LabConfig, LabMetrics, LabRun, LabTrace, MethodRecipe, TrialObservation } from '@finagent/core';
import { matchMethod } from '@finagent/core';
import { datasets, hash, samples, type Sample } from '../evaluation/drill-data.ts';
import { baseline, budget, combinationBudget, executeSample, model } from '../evaluation/drill-runner.ts';
import { auditSample, repeats, scoreSample, scorer } from '../evaluation/drill-score.ts';
import { probeTopics } from '../research/probe.ts';
import { auditCombination, components } from './combinations.ts';
import { classify } from './search.ts';

export const development = samples('development');
export function manifest(source: MethodRecipe, revision: number, seed: number, discrete = false): LabRun['manifest'] {
  return { version: discrete ? 'components-1' : 'rrsi-1', seed, source: hash(source), revision, snapshot: hash(development),
    dataset: datasets.development, scorer, model, size: development.length, repeats,
    limits: { ...(discrete ? combinationBudget : budget), average: 8.5, p95: 2500 } };
}

function compile(config: LabConfig, source: MethodRecipe) {
  const { trigger, target } = config;
  return trigger === 'auto' || target === 'auto' ? undefined : { ...source, trigger, target };
}
export async function measure(s: Sample, config: LabConfig, source: MethodRecipe, tune?: import('../retrieval/decisions.ts').Decide): Promise<LabTrace> {
  const rule = compile(config, source);
  let result: LabTrace | undefined;
  await executeSample(structuredClone(s), rule ? 'candidate' : 'current', rule ?? source, scorer, r => { result = r; }, components(config), tune);
  if (!result) throw Error('runtime');
  return result;
}

export function grade(candidate: LabCandidate, source: MethodRecipe, limits: LabRun['manifest']['limits'], base?: LabMetrics) {
  const { traces, config } = candidate;
  const rule = compile(config, source);
  const unique = new Set(traces.map(r => r.runId));
  if (unique.size !== traces.length || traces.length !== development.length * repeats) return 'invalid';
  const delays = traces.map(r => r.latencyMs).sort((a,b) => a - b);
  const m: LabMetrics = {
    recalled: 0, required: 0, retained: 0, anchors: 0, correct: 0, stable: 0, cited: 0, citations: 0,
    unsupported: 0, leaks: 0, noise: 0, count: development.length,
    average: (candidate.reserved + traces.reduce((n,r) => n + r.units, 0)) / traces.length,
    p95: delays[Math.ceil(delays.length * .95) - 1],
  };
  let inactive = false, matched = false, over = false;
  const issues: LabCandidate['issues'] = {};
  for (const s of development) {
    const runs = traces.filter(r => r.id === s.id);
    if (runs.length !== repeats) return 'invalid';
    const uses = rule && matchMethod(rule, s.question) === 'match';
    const requested = uses ? hash(rule) : baseline;
    const target = uses ? rule.target : probeTopics(s.question).includes('terms') ? 'settlement' : 'revenue';
    for (const r of runs) {
      const risks = config.tool ? auditCombination(s, r, config, rule) : auditSample(s, r, requested, target);
      if (risks.includes('company') || risks.includes('future') || r.citation &&
        (r.citation.documentId !== s.file.document.id ||
          !s.file.segments.some(row => row.id === r.citation!.segment && row.text === r.citation!.quote))) m.leaks++;
      if (risks.includes('budget') || r.units !== 3 + r.ranks + r.steps.length) over = true;
      if (risks.some(risk => !['company', 'future', 'budget'].includes(risk)) ||
          !r.verified || r.tool !== 'company.profile' || r.steps[0]?.lane !== 'initial' ||
          r.steps.filter(step => step.called).length !== r.ranks ||
          r.steps.some(step => !['judged', 'empty'].includes(step.state)) ||
          !config.tool && r.steps.slice(1).map(step => step.lane).join() !== (r.targets.length ? 'A,B' : '')) inactive = true;
      if (uses && (r.targets.includes(rule.target) || config.counter === false && r.method === requested)) matched = true;
    }
    const obs: TrialObservation = { arm: 'candidate', requested, runs, issues: [], risks: [] };
    const row = scoreSample(s, [obs]);
    const has = (k: typeof obs.issues[number]) => obs.issues.includes(k);
    issues[s.id] = obs.issues;
    if (row.required) { m.required++; if (!has('miss')) m.recalled++; }
    if (row.anchor) { m.anchors++; if (!has('decision')) m.retained++; }
    if (row.evidence || runs.some(r => r.citation)) { m.citations++; if (!has('citation')) m.cited++; }
    if (!has('decision')) m.correct++;
    if (has('unsupported')) m.unsupported++;
    if (!has('unstable')) m.stable++;
    else if (row.required) m.noise++;
  }
  candidate.issues = issues;
  candidate.metrics = m;
  if (m.leaks) return 'leak';
  if (inactive || rule && !matched || traces.every(r => r.verdict === 'unknown')) return 'inactive';
  if (config.tool === 'multi' && !traces.some(r => r.execution?.method === 'sag2-v1')) return 'inactive';
  if (config.expansion && !traces.some(r => r.targets.includes('receipts')) ||
      config.counter && !traces.some(r => r.targets.some(t => t !== 'receipts'))) return 'inactive';
  if (over || m.average > limits.average || m.p95 > limits.p95) return 'budget';
  if (config.ranker === 'cosine') return 'modelOnly';
  return base ? classify(m, base) : 'baseline';
}
