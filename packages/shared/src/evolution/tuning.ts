import { randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { TuneInput, TuneRun, TuneView } from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';
import { hash } from '../evaluation/drill-data.ts';
import type { MethodLibrary } from '../research/methods.ts';
import type { JsonFileStore } from '../storage/json-file-store.ts';
import { withWriteLock } from '../storage/write-lock.ts';
import { ask, bounds, initial, legal, population, tell } from './cma.ts';
import { labCommand } from './lab.ts';
import { arms, compareArms, evaluatePoint, generations, seeds, total } from './objective.ts';

const uuid = Type.String({ pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' });
const common = { experiment: uuid, methodId: Type.Optional(uuid), combination: Type.Union([Type.Literal('C04'),Type.Literal('C00')]) };
const strict = { additionalProperties: false };
const schema = Type.Union([
  Type.Object({ ...common, action: Type.Union([Type.Literal('start'),Type.Literal('load')]) }, strict),
  Type.Object({ ...common, action: Type.Literal('advance'), id: uuid, revision: Type.Integer({ minimum: 0, maximum: total-1 }) }, strict),
]);
const invalid = () => createCodeError('INVALID_REQUEST', 'Unavailable combination, revision or tuning record.');

// A new comparison gets a fresh journal. A failed reservation stays charged to
// the old run. A pause or clean shutdown resumes at the next unmeasured point.
export async function tuneCommand(store: JsonFileStore, methods: Pick<MethodLibrary,'command'>, input: unknown): Promise<TuneView> {
  if (!Value.Check(schema, input)) throw invalid();
  const cmd = input as TuneInput;
  const { experiment, methodId, combination } = cmd;
  const dir = 'evolution/tuning/' + experiment + '/' + combination;
  const key = dir + '/current.json';
  const source = () => labCommand(store, methods, { action: 'load', id: experiment, methodId, combinations: true });
  return withWriteLock(store.resolve(key), async () => {
    const { run: lab, source: recipe, manifest } = await source();
    const parent = lab?.candidates.find(c => c.id === combination);
    if (!lab || lab.state !== 'complete' || !parent?.config.expansion || !parent.config.counter ||
        parent.config.tool !== 'single' || parent.config.ranker !== 'dice' || !parent.metrics ||
        !['baseline','selected','dominated','flat'].includes(parent.reason)) throw invalid();
    const binding = hash([manifest, experiment, combination, parent]);
    const view = (run: TuneRun | null) => ({ run, bounds, seeds, total, population, generations });
    const id = cmd.action === 'start' ? randomUUID() : await store.read<string|null>(key, null);
    if (!id && cmd.action === 'load') return view(null);
    if (!Value.Check(uuid,id)) throw invalid();
    const path = dir + '/' + id + '/state.json';
    const save = (run: TuneRun) => store.write(path, { run, digest: hash(run) });
    if (cmd.action === 'start') {
      const run: TuneRun = { id, parent: binding, revision: 0, reserved: 0, state: 'paused', rounds: [] };
      await save(run);
      await store.write(key,id);
      return view(run);
    }
    const record = await store.read<{run: TuneRun; digest: string} | null>(path,null);
    const run = record?.run;
    if (!run || run.id !== id || run.parent !== binding || hash(run) !== record.digest ||
        run.rounds.some(r => !arms.includes(r.arm) || !seeds.includes(r.seed) ||
          !legal(r.before.mean) || r.samples.some(s => !legal(s.values)))) throw invalid();
    if (cmd.action === 'load') return view(run);
    if (cmd.action !== 'advance' || run.state !== 'paused' || cmd.id !== id || cmd.revision !== run.revision) throw invalid();
    const index = run.revision;
    const group = Math.floor(index/population/generations);
    const arm = arms[group%arms.length], seed = seeds[Math.floor(group/arms.length)];
    if (index%population === 0) {
      const before = index%(population*generations) === 0 ? initial(seed) : run.rounds.at(-1)!.after!;
      run.rounds.push({ seed, arm, before, samples: [] });
    }
    const round = run.rounds.at(-1)!;
    const batch = ask(round.before,arm);
    const values = batch.points[index%population];
    const { toolCalls, modelCalls, searchIterations } = manifest.limits;
    run.reserved = (toolCalls + modelCalls + searchIterations + 1)*manifest.repeats*manifest.size;
    run.state = 'failed';
    run.error = 'interrupted';
    await save(run);
    try {
      const { traces, point } = await evaluatePoint(parent,recipe,manifest,values,arm === 'fixed');
      if (hash((await source()).manifest) !== hash(manifest)) throw Error('invalid');
      await store.write(dir + '/' + id + '/' + index + '.json', { index, point, traces });
      round.samples.push(point);
      if (round.samples.length === population) {
        round.after = tell(round.before,arm,batch,round.samples.map(p => p.loss));
      }
      run.revision++;
      if (run.revision === total) compareArms(run);
      delete run.error;
      run.reserved = 0;
      run.state = run.revision === total ? 'complete' : 'paused';
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      run.error = code === 'budget' || code === 'invalid' ? code : 'runtime';
    }
    await save(run);
    return view(run);
  });
}
