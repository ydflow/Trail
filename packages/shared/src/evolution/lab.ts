import { randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { LabInput, LabRun, LabView, MethodRecipe } from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';
import { hash } from '../evaluation/drill-data.ts';
import type { MethodLibrary } from '../research/methods.ts';
import type { JsonFileStore } from '../storage/json-file-store.ts';
import { withWriteLock } from '../storage/write-lock.ts';
import { development, grade, manifest, measure } from './measure.ts';
import { combinations, rankCombinations } from './combinations.ts';
import { propose, rerank, validateConfig } from './search.ts';

const uuid = Type.String({ pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' });
const common = { methodId: Type.Optional(uuid), combinations: Type.Optional(Type.Boolean()) };
const strict = { additionalProperties: false };
const schema = Type.Union([
  Type.Object({ action: Type.Literal('start'), ...common, seed: Type.Integer({ minimum: 0, maximum: 4294967295 }) }, strict),
  Type.Object({ action: Type.Literal('load'), ...common, id: Type.Optional(uuid) }, strict),
  Type.Object({ action: Type.Union([Type.Literal('advance'), Type.Literal('retry')]), ...common,
    id: uuid, revision: Type.Integer({ minimum: 0 }) }, strict),
]);
const invalid = () => createCodeError('INVALID_REQUEST', 'Lab source, snapshot or revision unavailable.');
const builtin: MethodRecipe = { trigger: 'channel', target: 'settlement', skip: 'numeric', counter: 'timing' };
const signature = (run: LabRun) => hash(run);
const feedback = (run: LabRun) => run.candidates.map(({ id, generation, config, metrics, reason }) =>
  ({ id, generation, config, metrics, reason }));

// One request advances one matched pair. No background timer or renderer-owned checkpoint.
// If the process exits during a call, the durable reservation requires an explicit retry.
export function labCommand(store: JsonFileStore, methods: Pick<MethodLibrary, 'command'>, input: unknown,
  execute = measure): Promise<LabView> {
  if (!Value.Check(schema, input)) throw invalid();
  const cmd = input as LabInput;
  const generate = cmd.combinations ? combinations : propose;
  const directory = 'evolution/development/' + (cmd.methodId ?? 'builtin') + (cmd.combinations ? '/combinations' : '');
  const key = directory + '/history.json';
  const resolve = async () => {
    if (!cmd.methodId) return { recipe: builtin, version: 0 };
    const active = (await methods.command({ action: 'list' })).find(m => m.id === cmd.methodId);
    if (!active || !['draft', 'approved'].includes(active.state)) throw invalid();
    return { recipe: active.recipe, version: active.version };
  };
  return withWriteLock(store.resolve(key), async () => {
    const { recipe: source, version } = await resolve();
    const history = await store.read<LabView['history']>(key, []);
    const view = (run: LabRun | null): LabView => ({
      run, history, source, manifest: run?.manifest ?? manifest(source, version, 20261217, cmd.combinations),
      questions: Object.fromEntries(development.map(s => [s.id, s.question])),
    });
    const id = cmd.action === 'start' ? randomUUID() : cmd.id ?? history[0]?.id;
    if (!id) return view(null);
    if (!Value.Check(uuid, id)) throw invalid();
    const path = directory + '/' + id + '.json';
    const save = async (run: LabRun) => {
      const current = await resolve();
      if (current.version !== version || hash(current.recipe) !== run.manifest.source) throw invalid();
      await store.write(path, { run, digest: signature(run) });
    };
    if (cmd.action === 'start') {
      const run: LabRun = { id, createdAt: Date.now(), state: 'paused', revision: 0, attempts: [],
        manifest: manifest(source, version, cmd.seed, cmd.combinations), sealed: true, eligible: false,
        candidates: generate([], source, cmd.seed) };
      await save(run);
      history.unshift({ id, createdAt: run.createdAt, seed: cmd.seed });
      await store.write(key, history);
      return view(run);
    }
    const record = await store.read<{ run: LabRun; digest: string } | null>(path, null);
    const run = record?.run;
    const entry = history.find(item => item.id === id);
    if (!run || !entry || run.id !== id || record.digest !== signature(run) || run.eligible !== false || !run.sealed ||
        hash(run.manifest) !== hash(manifest(source, version, entry.seed, cmd.combinations)) ||
        run.candidates.some(c => !validateConfig(c.config) || !!c.config.tool !== !!cmd.combinations)) throw invalid();
    if (cmd.action === 'load') return view(run);
    const candidate = run.candidates.find(c => c.reason === 'pending');
    if (!candidate || run.state === 'complete' || cmd.revision !== run.revision ||
        (run.state === 'failed') !== (cmd.action === 'retry')) throw invalid();

    const { repeats, size, limits, seed } = run.manifest;
    const pair = Math.floor(candidate.traces.length / repeats);
    const sample = development[pair];
    if (!sample || candidate.generation > 3) throw invalid();
    const reserve = limits.toolCalls + limits.searchIterations + limits.modelCalls + 1;
    if (candidate.reserved >= reserve * 2) candidate.reason = 'budget';
    while (candidate.reason === 'pending' && candidate.traces.length < (pair + 1) * repeats) {
      const attempt = { candidate: candidate.id, index: candidate.traces.length, units: reserve,
        cause: 'interrupted' as 'interrupted' | 'runtime' };
      candidate.reserved += reserve;
      run.attempts.push(attempt);
      run.revision++;
      run.state = 'failed';
      await save(run);
      try {
        candidate.traces.push(await execute(sample, { ...candidate.config }, { ...source }));
      } catch (error) {
        attempt.cause = 'runtime';
        const code = error instanceof Error ? error.message : '';
        if (code === 'company' || code === 'future') candidate.reason = 'leak';
        else if (code === 'budget' || candidate.reserved >= reserve * 2) candidate.reason = 'budget';
        else {
          await save(run);
          return view(run);
        }
        break;
      }
      candidate.reserved -= reserve;
      run.attempts.pop();
    }
    run.state = 'paused';
    if (candidate.traces.length === size * repeats) {
      candidate.reason = grade(candidate, source, limits, run.candidates[0].metrics);
      if (candidate.reason === 'modelOnly') {
        const parent = run.candidates.find(c => c.id === candidate.parent);
        const scores = (c: typeof candidate) => c.traces.map(r => r.steps.map(s => s.scores));
        if (!parent || hash(scores(candidate)) === hash(scores(parent))) candidate.reason = 'inactive';
      }
      rerank(run.candidates);
      if (cmd.combinations) rankCombinations(run.candidates);
    }
    if (!run.candidates.some(c => c.reason === 'pending')) {
      run.candidates.push(...generate(feedback(run), source, seed));
      if (!run.candidates.some(c => c.reason === 'pending')) run.state = 'complete';
    }
    await save(run);
    return view(run);
  });
}
