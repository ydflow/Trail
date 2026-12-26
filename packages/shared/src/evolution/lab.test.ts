import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { LabConfig, LabRun, MethodRecipe } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { MethodLibrary } from '../research/methods.ts';
import { grade, measure } from './measure.ts';
import { labCommand } from './lab.ts';
import { control, proposal, propose, validateConfig } from './search.ts';

const source: MethodRecipe = { trigger: 'channel', target: 'settlement', skip: 'numeric', counter: 'timing' };
const config: LabConfig = { trigger: 'channel', target: 'settlement' };
async function isolated(check: (store: JsonFileStore, methods: MethodLibrary) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'trail-rrsi-'));
  try {
    const store = new JsonFileStore(dir);
    await check(store, new MethodLibrary(store, async () => undefined));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
test('reject arbitrary text, companies, tools, answers and scope changes before dispatch', async () => {
  expect(validateConfig(config)).toBe(true);
  for (const bad of [{ symbol: '600519.SH' }, { prompt: 'answer' }, { tools: ['net'] }, { scorer: 'mine' },
    { trigger: 'auto' }, { target: 'sealed' }, { permissions: { portfolio: true } }]) {
    expect(validateConfig({ ...config, ...bad })).toBe(false);
  }
  await isolated(async (store, methods) => {
    for (const bad of [{ set: 'regression' }, { set: 'sealed' }, { seed: -1 }, { seed: Infinity },
      { approve: true }, { model: 'remote' }, { source: '600519.SH' }, { budget: 20 }, { methodId: '../escaped' }]) {
      expect(() => labCommand(store, methods, { action: 'start', seed: 0, ...bad })).toThrow();
    }
  });
});

test('narrow edits and reject duplicates before allocating a trial', () => {
  const root = proposal([], 0, 'control', control);
  const one = proposal([root], 1, 'source', config, root);
  expect(proposal([root, one], 2, 'explore', config, one).reason).toBe('duplicate');
  expect(proposal([root], 2, 'explore', config, root).reason).toBe('complexity');
  expect(proposal([root], 1, 'source', { ...config, target: 'case' } as unknown as LabConfig, root).reason).toBe('invalid');
});

const start = { action: 'start', seed: 20261217 };
const next = (r: LabRun) => ({ action: 'advance', id: r.id, revision: r.revision });
test('failed pair retains the completed run, charges retry, rejects a stale command and a changed snapshot', () =>
  isolated(async (store, methods) => {
    const run = (await labCommand(store, methods, start)).run!;
    let n = 0;
    const fail = (await labCommand(store, methods, next(run), async (...args) => {
      if (++n === 2) throw Error('do not persist arbitrary errors');
      return measure(...args);
    })).run!;
    expect(fail.state).toBe('failed');
    expect(fail.candidates[0].traces).toHaveLength(1);
    expect(JSON.stringify(fail)).not.toContain('arbitrary');
    await expect(labCommand(store, methods, next(fail))).rejects.toThrow();
    const retry = { ...next(fail), action: 'retry' };
    const results = await Promise.allSettled([labCommand(store, methods, retry), labCommand(store, methods, retry)]);
    expect(results.map(r => r.status)).toEqual(['fulfilled', 'rejected']);
    const restored = (await labCommand(store, methods, { action: 'load' })).run!;
    expect(restored.state).toBe('paused');
    expect(restored.candidates[0].traces[0]).toEqual(fail.candidates[0].traces[0]);
    expect(restored.candidates[0].traces).toHaveLength(2);
    expect(restored.candidates[0].reserved).toBe(9);
    const path = 'evolution/development/builtin/' + run.id + '.json';
    const data = await store.read(path, { run, digest: '' });
    data.run.manifest.scorer = 'changed';
    await store.write(path, data);
    await expect(labCommand(store, methods, { action: 'load' })).rejects.toThrow();
  }), 15000);

test('a revoked recipe cannot resume or leak into the built-in history', () =>
  isolated(async (store, methods) => {
    const [method] = await methods.command({ action: 'save', recipe: source });
    const run = (await labCommand(store, methods, { ...start, methodId: method.id })).run!;
    expect((await labCommand(store, methods, { action: 'load' })).run).toBeNull();
    await methods.command({ action: 'revoke', id: method.id });
    await expect(labCommand(store, methods, { ...next(run), methodId: method.id })).rejects.toThrow();
    await expect(labCommand(store, methods, { action: 'load', id: run.id })).rejects.toThrow();
  }));

test('real repeated development replays, seeded ancestry, safety, costs and stability gates', () =>
  isolated(async (store, methods) => {
    let run = (await labCommand(store, methods, start)).run!;
    expect(run.manifest.scorer).toBe('literal-v4-5fb2c42a173d4c8e');
    while (run.state === 'paused') run = (await labCommand(store, methods, next(run))).run!;
    expect(run.state).toBe('complete');
    const [base, first] = run.candidates;
    expect(base.reason).toBe('baseline');
    expect(first.metrics!.recalled).toBeGreaterThan(base.metrics!.recalled);
    expect(first.reason).toBe('selected');
    const ids = run.candidates.flatMap(c => c.traces.map(t => t.runId));
    expect(ids).toHaveLength(112);
    expect(propose(run.candidates, source, run.manifest.seed)).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(run.candidates.some(c => c.hypothesis === 'explore')).toBe(true);
    for (let g = 1; g <= 3; g++) {
      const before = run.candidates.filter(c => c.generation < g);
      const predicted = propose(before, source, run.manifest.seed);
      const group = run.candidates.filter(c => c.generation === g);
      expect(predicted.map(c => c.config)).toEqual(group.map(c => c.config));
      expect(group.some(c => c.traces.length === 16)).toBe(true);
      for (const c of group) {
        expect(before.some(p => p.id === c.parent)).toBe(true);
        expect(c.changes.length).toBeLessThanOrEqual(g === 1 ? 2 : 1);
        if (c.reason === 'duplicate') expect(c.traces).toHaveLength(0);
      }
    }
    const check = (change: (c: typeof first) => void) => {
      const c = structuredClone(first);
      change(c);
      return grade(c, source, run.manifest.limits, base.metrics);
    };
    expect(check(c => { c.traces[0].verified = false; })).toBe('inactive');
    expect(check(c => { c.traces[0].citation!.published = '2099-01-01'; })).toBe('leak');
    expect(check(c => { c.traces[0].answer += ' '; })).toBe('unstable');
    expect(check(c => { c.reserved += 9; })).toBe('budget');
    expect(check(c => { c.traces[0].runId = c.traces[1].runId; })).toBe('invalid');
    expect(run.eligible).toBe(false);
    expect(run.sealed).toBe(true);
    expect(await methods.command({ action: 'list' })).toEqual([]);
  }), 60000);
