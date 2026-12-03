import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { EvaluationDataset } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { withWriteLock } from '../storage/write-lock.ts';
import { createGate, ObservedReadStore, PausedReadStore, RejectOnceStore, within } from '../storage/write-lock.test-utils.ts';
import { CompositeDatasetCatalog, EmbeddedDatasetCatalog, UserDatasetCatalog } from './datasets.ts';

const FILE = 'evaluation/datasets.json';
let dir = '';

beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'finagent-datasets-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

function dataset(id: string, version = '1.0.0'): EvaluationDataset {
  return {
    id, version, name: `Dataset ${id}`, createdAt: 1_700_000_000_000,
    cases: [{
      id: `${id}-case`, name: 'Synthetic case', category: 'research', difficulty: 'regression',
      input: { prompt: `Synthetic prompt ${id}` }, expected: { expectedAnswerHint: 'Fixture result' },
      tags: ['fixture'], source: 'hand-authored',
    }],
  };
}

describe('UserDatasetCatalog', () => {
  it('persists concurrent upserts from separate stores without losing a captured snapshot', async () => {
    const firstStore = new PausedReadStore(dir, FILE);
    const secondStore = new ObservedReadStore(join(dir, '.'));
    const firstValue = dataset('first');
    const secondValue = dataset('second');
    const first = new UserDatasetCatalog(firstStore).upsert(firstValue);
    await within(firstStore.captured.promise);
    const second = new UserDatasetCatalog(secondStore).upsert(secondValue);
    const settled = Promise.allSettled([first, second]);
    try {
      // On the broken implementation, finish the second write while the first
      // still holds its old snapshot, making the lost update deterministic.
      if (secondStore.readStarts > 0) await second;
    } finally {
      firstStore.resume.release();
      await settled;
    }
    expect(await settled).toEqual([
      { status: 'fulfilled', value: undefined }, { status: 'fulfilled', value: undefined },
    ]);
    const reopened = new UserDatasetCatalog(new JsonFileStore(dir));
    expect((await reopened.list()).sort((a, b) => a.id.localeCompare(b.id))).toEqual([firstValue, secondValue]);
    expect(JSON.parse(await readFile(firstStore.resolve(FILE), 'utf8'))).toEqual(await reopened.list());
  });

  it('does not read until the existing resolved-file lock is available', async () => {
    const store = new ObservedReadStore(dir);
    const entered = createGate();
    const release = createGate();
    const holder = withWriteLock(store.resolve(FILE), async () => { entered.release(); await release.promise; });
    await entered.promise;
    const write = new UserDatasetCatalog(store).upsert(dataset('queued'));
    let readsWhileHeld = -1;
    try {
      await Promise.resolve();
      await Promise.resolve();
      readsWhileHeld = store.readStarts;
    } finally {
      release.release();
      await Promise.all([holder, write]);
    }
    expect(readsWhileHeld).toBe(0);
    expect(await new UserDatasetCatalog(new JsonFileStore(dir)).get('queued')).toEqual(dataset('queued'));
  });

  it('does not block the same relative filename in a different store root', async () => {
    const firstStore = new PausedReadStore(join(dir, 'one'), FILE);
    const first = new UserDatasetCatalog(firstStore).upsert(dataset('one'));
    await within(firstStore.captured.promise);
    const other = new UserDatasetCatalog(new JsonFileStore(join(dir, 'two')));
    const second = other.upsert(dataset('two'));
    const settled = Promise.allSettled([first, second]);
    try {
      await within(second);
      expect(await other.list()).toEqual([dataset('two')]);
    } finally {
      firstStore.resume.release();
      await settled;
    }
  });

  it('updates an existing id in place without duplicating it', async () => {
    const catalog = new UserDatasetCatalog(new JsonFileStore(dir));
    await catalog.upsert(dataset('first'));
    await catalog.upsert(dataset('second'));
    const updated = dataset('first', '2.0.0');
    await Promise.all([catalog.upsert(updated), catalog.upsert(updated)]);
    expect(await catalog.list()).toEqual([updated, dataset('second')]);
    expect(await catalog.get('missing')).toBeUndefined();
  });

  it('propagates a failed write and lets an already queued independent store continue', async () => {
    const failure = new Error('Expected fixture write failure');
    const first = new UserDatasetCatalog(new RejectOnceStore(dir, failure)).upsert(dataset('failed'));
    const second = new UserDatasetCatalog(new JsonFileStore(dir)).upsert(dataset('saved'));
    const results = await within(Promise.allSettled([first, second]));
    expect(results[0]).toEqual({ status: 'rejected', reason: failure });
    expect(results[1]).toEqual({ status: 'fulfilled', value: undefined });
    expect(await new UserDatasetCatalog(new JsonFileStore(dir)).list()).toEqual([dataset('saved')]);
  });

  it('preserves composite duplicate filtering and embedded lookup precedence', async () => {
    const embeddedValue = { ...dataset('shared'), name: 'Embedded' };
    const embedded = new EmbeddedDatasetCatalog([{ id: 'shared', version: '1.0.0', load: () => embeddedValue }]);
    const user = new UserDatasetCatalog(new JsonFileStore(dir));
    const userValue = { ...dataset('shared', '2.0.0'), name: 'User' };
    await user.upsert(userValue);
    await user.upsert(dataset('user-only'));
    const composite = new CompositeDatasetCatalog(embedded, user);
    expect(await composite.list()).toEqual([userValue, dataset('user-only')]);
    expect(await composite.get('shared')).toEqual(embeddedValue);
    expect(await composite.get('user-only')).toEqual(dataset('user-only'));
    expect(await composite.get('missing')).toBeUndefined();
  });
});
