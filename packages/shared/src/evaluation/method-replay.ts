import { randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import {
  matchMethod, type DrillSet, type MethodRecipe, type MethodReplay, type TrialCase, type TrialInput,
  type TrialObservation, type TrialRisk,
} from '@finagent/core';
import type { JsonFileStore } from '../storage/json-file-store.ts';
import { withWriteLock } from '../storage/write-lock.ts';
import { probeTopics } from '../research/probe.ts';
import type { MethodLibrary } from '../research/methods.ts';
import { createCodeError } from '../agent/errors.ts';
import { checkIsolation, datasets, hash, samples } from './drill-data.ts';
import { baseline, budget, executeSample, model } from './drill-runner.ts';
import { arms, auditSample, repeats, scoreSample, scorer, summarize } from './drill-score.ts';

const schema = Type.Object({
  action: Type.Union([Type.Literal('run'), Type.Literal('latest')]),
  set: Type.Union([Type.Literal('development'), Type.Literal('regression')]),
  methodId: Type.String({ pattern: '^[a-f0-9-]{36}$' }),
}, { additionalProperties: false });
const denied = () => createCodeError('INVALID_REQUEST', 'Select an active method and an accessible drill set.');

function manifest(set: DrillSet, recipe: MethodRecipe) {
  const dev = samples('development'), regression = samples('regression');
  checkIsolation(dev, regression);
  const data = set === 'development' ? dev : regression;
  const config = { dataset: datasets[set], snapshot: hash(data), scorer, model, baseline, budget,
    candidate: hash(recipe), repetitions: repeats };
  return { data, config };
}

export async function runMethodReplay(set: DrillSet, recipe: MethodRecipe, version: number,
  execute = executeSample): Promise<MethodReplay> {
  if (set !== 'development' && set !== 'regression') throw denied();
  const { data, config } = manifest(set, recipe);
  const cases: TrialCase[] = [];
  for (const s of data) {
    const observations: TrialObservation[] = arms.map(arm => ({
      arm, requested: arm === 'off' ? 'off' : arm === 'candidate' && matchMethod(recipe, s.question) === 'match'
        ? config.candidate : baseline,
      runs: [], issues: [], risks: [],
    }));
    // Reverse the second pass to avoid always charging the same arm for cold starts.
    for (let n = 0; n < repeats; n++) {
      for (const o of n % 2 ? [...observations].reverse() : observations) {
        try {
          const run = await execute(structuredClone(s), o.arm, { ...recipe }, scorer);
          o.runs.push(run);
          const target = o.requested === config.candidate ? recipe.target :
            probeTopics(s.question).includes('terms') ? 'settlement' : 'revenue';
          o.risks = [...new Set([...o.risks, ...auditSample(s, run, o.requested, target)])];
        } catch (error) {
          const code = error instanceof Error && ['company', 'future', 'budget'].includes(error.message)
            ? error.message as TrialRisk : 'runtime';
          if (!o.risks.includes(code)) o.risks.push(code);
        }
      }
    }
    cases.push(scoreSample(s, observations));
  }
  return { id: randomUUID(), at: Date.now(), set, version, config, cases, ...summarize(cases), sealed: true, eligible: false };
}

// Renderer may select an existing revision. No file paths, answers, scopes or evaluator overrides cross IPC.
export function methodTrial(store: JsonFileStore, methods: MethodLibrary, input: unknown): Promise<MethodReplay | null> {
  if (!Value.Check(schema, input)) throw denied();
  const { set, action, methodId } = input as TrialInput;
  const active = async () => {
    const revisions = await methods.command({ action: 'list' });
    const method = revisions.find(row => row.id === methodId && (row.state === 'draft' || row.state === 'approved'));
    if (!method) throw denied();
    return method;
  };
  return withWriteLock(store.resolve('method-trials'), async () => {
    const { version, recipe } = await active();
    const dir = 'method-trials/' + set;
    const key = dir + '/' + methodId + '.json';
    if (action === 'latest') {
      const run = await store.read<MethodReplay | null>(key, null);
      if (run && (run.set !== set || run.version !== version || hash(run.config) !== hash(manifest(set, recipe).config) ||
          run.eligible !== false || run.sealed !== true)) return null;
      return run;
    }
    const run = await runMethodReplay(set, recipe, version);
    if (hash((await active()).recipe) !== run.config.candidate) throw denied();
    // The final audit record has no answers. Development and validation outputs never share a dataset.
    const { cases: _, ...summary } = run;
    await store.write(dir + '/runs/' + run.id + '.json', run);
    await store.write('method-trials/reports/' + run.id + '.json', summary);
    await store.write(key, run);
    return run;
  });
}
