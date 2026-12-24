import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScreeningRun } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { ScreeningRunRepository } from './repository.ts';

class SnapshotStore extends JsonFileStore {
  override async read<T>(file: string): Promise<T> {
    // Both writers take their snapshot before publication without a transaction lock.
    return JSON.parse(readFileSync(this.resolve(file), 'utf8')) as T;
  }
}

it('retains concurrent screening runs saved by separate repository instances', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'trail-screening-repository-'));
  try {
    const persisted = new ScreeningRunRepository(new JsonFileStore(dir));
    const first = new ScreeningRunRepository(new SnapshotStore(dir));
    const second = new ScreeningRunRepository(new SnapshotStore(dir));
    const seed: ScreeningRun = {
      id: 'seed',
      strategy: 'top-gainers',
      query: { limit: 5 },
      providers: ['test'],
      createdAt: 1,
      candidates: [],
      failures: {},
    };
    await persisted.saveRun(seed);

    await Promise.all([
      first.saveRun({ ...seed, id: 'first', createdAt: 2 }),
      second.saveRun({ ...seed, id: 'second', createdAt: 3 }),
    ]);

    expect((await persisted.listRuns()).map((run) => run.id)).toEqual(['second', 'first', 'seed']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
