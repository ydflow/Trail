import { describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EvaluationDataset } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { UserDatasetCatalog } from './datasets.ts';

function makeDataset(id: string, name: string): EvaluationDataset {
  return {
    id,
    version: '1.0.0',
    name,
    description: `Synthetic dataset ${id}`,
    cases: [],
  } as unknown as EvaluationDataset;
}

describe('UserDatasetCatalog.upsert concurrency (#184)', () => {
  it('preserves all datasets when multiple upserts run concurrently', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'trail-ds-race-'));
    try {
      const store = new JsonFileStore(dir);
      const catalog = new UserDatasetCatalog(store);
      await Promise.all([
        catalog.upsert(makeDataset('ds-1', 'First')),
        catalog.upsert(makeDataset('ds-2', 'Second')),
        catalog.upsert(makeDataset('ds-3', 'Third')),
      ]);
      const all = await catalog.list();
      expect(all.map((d) => d.id).sort()).toEqual(['ds-1', 'ds-2', 'ds-3']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('replaces existing dataset in place and recovers after a failed write', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'trail-ds-recover-'));
    try {
      const store = new JsonFileStore(dir);
      const catalog = new UserDatasetCatalog(store);
      await catalog.upsert(makeDataset('ds-1', 'v1'));
      await catalog.upsert(makeDataset('ds-1', 'v2'));

      const origWrite = store.write.bind(store);
      let failOnce = true;
      store.write = async (...args) => {
        if (failOnce) {
          failOnce = false;
          throw new Error('simulated write error');
        }
        return origWrite(...args);
      };

      await expect(catalog.upsert(makeDataset('ds-fail', 'Fail'))).rejects.toThrow('simulated write error');
      await catalog.upsert(makeDataset('ds-after', 'After'));

      const all = await catalog.list();
      expect(all.map((d) => `${d.id}:${d.name}`).sort()).toEqual(['ds-1:v2', 'ds-after:After']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
