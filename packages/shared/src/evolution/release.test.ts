import { expect, test } from 'bun:test';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { MethodLibrary } from '../research/methods.ts';
import { releaseCommand } from './release.ts';
import { transact } from './release-store.ts';
import { checkIsolation, samples } from '../evaluation/drill-data.ts';
import { cohorts } from '../evaluation/release-evaluation.ts';
import { exercise } from '../evaluation/rehearsal.ts';

test('no approval, holdout or production write without an eligible frozen candidate', async () => {
  const root = await mkdtemp(join(tmpdir(),'trail-release-'));
  try {
    const store = new JsonFileStore(root);
    const methods = new MethodLibrary(store, async () => undefined);
    const invoke = (input: unknown) => releaseCommand(store, methods, input);
    for (const action of ['open','approve','submit','enable','rollback','apply']) {
      await expect(invoke({ action, revision:0, id:'a'.repeat(64) })).rejects.toThrow();
    }
    await expect(invoke({ action:'practice', revision:0, set:'sealed' })).rejects.toThrow();
    expect((await invoke({ action:'load' })).versions).toHaveLength(0);
    expect(await methods.command({ action:'list' })).toEqual([]);
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('separate writers serialize, a torn append recovers, and a truncated or transplanted journal fails closed', async () => {
  const root = await mkdtemp(join(tmpdir(),'trail-ledger-'));
  try {
    const store = new JsonFileStore(join(root,'owner'));
    const other = new JsonFileStore(join(root,'another'));
    const read = (from:JsonFileStore) => transact(from,async s => s.revision);
    const append = () => transact(new JsonFileStore(store.resolve('.')),async (s,save) => {
      await save('practice',s.revision+1);
      return s.revision;
    });
    expect((await Promise.all([append(),append(),append()])).sort()).toEqual([1,2,3]);
    const head = 'rollout/integrity.json';
    const before = await store.read(head,null);
    await append();
    await store.write(head,before);
    expect(await read(store)).toBe(4);
    await cp(store.resolve('rollout'),other.resolve('rollout'),{recursive:true});
    await expect(read(other)).rejects.toThrow();
    await store.remove('rollout/journal/00000004.json');
    await expect(read(store)).rejects.toThrow();
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('synthetic review sets are committed, isolated and independent of the formal holdout', () => {
  const regression = exercise('practice-regression').rows;
  const dev = samples('development');
  checkIsolation(dev,regression);
  const seen = new Set<string>();
  for (const [id,digest] of cohorts) {
    const set = exercise(id);
    expect(set.digest).toBe(digest);
    checkIsolation([...dev,...regression],set.rows);
    for (const row of set.rows) {
      expect(seen.has(row.symbol)).toBe(false);
      seen.add(row.symbol);
    }
  }
  expect(seen.size).toBe(8);
  expect(cohorts.has('sealed')).toBe(false);
});
