import { randomUUID } from 'node:crypto';
import {
  matchMethod, type LabConfig, type LabTrace, type MethodRecipe, type ReleaseEvidence, type TrialCase, type TrialObservation,
} from '@finagent/core';
import { auditCombination, components } from '../evolution/combinations.ts';
import { probeTopics } from '../research/probe.ts';
import { checkIsolation, hash, samples, type Sample } from './drill-data.ts';
import { baseline, budget, executeSample, model } from './drill-runner.ts';
import { arms, auditSample, repeats, scorer, scoreLabeled, scoreSample, summarize, type Gold } from './drill-score.ts';
import type { JsonFileStore } from '../storage/json-file-store.ts';

export const cohorts = new Map([
  ['practice-a','9beb7735287ddd66e376e4caaaccfcb6d6ade4502ed64f233288d231fd732ef4'],
  ['practice-b','3b81e95782cf6c5727a51d1d146048953f116693489b3d03d23b4bfa2db59d48'],
]);
export const policy = hash(['rollout-v1', model, scorer, repeats, budget, 8.5, 2500, '2 scoped applications']);
export const passes = (e?: ReleaseEvidence) => !!e && Object.values(e.checks).every(Boolean);

// Only aggregate results leave this evaluator. The optimizer receives no
// independent cases, answers, diagnostics or API for choosing a partition.
async function evaluate(store: JsonFileStore, recipe: MethodRecipe, config: LabConfig, dataset: string,
  rows: Sample[], gold?: Gold[]): Promise<ReleaseEvidence> {
  const cases: TrialCase[] = [];
  const candidate = hash(recipe);
  const receipts: LabTrace[] = [];
  for (const [i,s] of rows.entries()) {
    const observations: TrialObservation[] = arms.map(arm => ({ arm, requested: arm === 'off' ? 'off' :
      arm === 'candidate' && matchMethod(recipe,s.question) === 'match' ? candidate : baseline, runs:[],issues:[],risks:[] }));
    for (let repeat = 0; repeat < repeats; repeat++) {
      for (const o of repeat ? [...observations].reverse() : observations) {
        const controlled = o.arm === 'candidate' && !!config.tool;
        try {
          const answer = await executeSample(structuredClone(s),o.arm,recipe,scorer,r => receipts.push(r),
            controlled ? components(config) : undefined);
          o.runs.push(answer);
          const trace = receipts.at(-1)!;
          const target = o.requested === candidate ? recipe.target :
            probeTopics(s.question).includes('terms') ? 'settlement' : 'revenue';
          if (controlled) {
            if (auditCombination(s,trace,config,recipe).length) o.risks.push('strategy');
          } else o.risks.push(...auditSample(s,answer,o.requested,target,gold?.[i].anchor));
          if (!trace.verified || trace.tool !== 'company.profile' || trace.units !== 3+trace.ranks+trace.steps.length ||
              trace.ranks+1 > budget.modelCalls || trace.steps.length > budget.searchIterations) o.risks.push('budget');
        } catch { o.risks.push('runtime'); }
      }
    }
    cases.push(gold ? scoreLabeled(s,observations,gold[i]) : scoreSample(s,observations));
  }
  const {metrics, checks} = summarize(cases);
  const operations = receipts.reduce((n,r) => n+r.units,0);
  checks.complete &&= receipts.length === repeats * arms.length * rows.length &&
    new Set(receipts.map(r => r.runId)).size === receipts.length;
  const units = new Map(receipts.map(r => [r.runId,r.units]));
  checks.expense &&= metrics.every(m => m.p95 !== null && m.p95 <= 2500) &&
    arms.every((_,i) => cases.reduce((n,c) => n+c.observations[i].runs.reduce(
      (sum,run) => sum+(units.get(run.runId) ?? Infinity),0),0) <= rows.length*repeats*8.5);
  const failed = cases.filter(c => c.observations[2].issues.length || c.observations.some(o => o.risks.length)).map(c => c.id);
  const id = randomUUID();
  const record = { id, dataset, model, scorer, policy, candidate, config, cases, receipts };
  await store.write('rollout/evidence/'+id+'.json', record);
  return { id, dataset, snapshot:hash(rows), digest:hash(record), metrics, checks, failed, operations };
}

export async function qualify(store: JsonFileStore, recipe: MethodRecipe, config: LabConfig, practice: boolean) {
  const rows = samples('development');
  const dev = await evaluate(store,recipe,config,'channel-dev-v1',rows);
  if (!passes(dev)) return { dev };
  if (practice) {
    const { exercise } = await import('./rehearsal.ts');
    const set = exercise('practice-regression');
    checkIsolation(rows,set.rows);
    return { dev, regression:await evaluate(store,recipe,config,'practice-regression',set.rows,set.gold) };
  }
  const regression = samples('regression');
  checkIsolation(rows,regression);
  return { dev, regression:await evaluate(store,recipe,config,'channel-regression-v1',regression) };
}

// The caller must durably consume the frozen cohort before entering this path.
export async function verifyExercise(store: JsonFileStore, recipe: MethodRecipe, config: LabConfig, cohort: string) {
  if (!cohorts.has(cohort)) throw Error('sealed');
  const { exercise } = await import('./rehearsal.ts');
  const set = exercise(cohort);
  if (set.digest !== cohorts.get(cohort)) throw Error('changed');
  checkIsolation([...samples('development'),...exercise('practice-regression').rows],set.rows);
  return evaluate(store,recipe,config,cohort,set.rows,set.gold);
}
