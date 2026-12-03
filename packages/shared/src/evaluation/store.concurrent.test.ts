// EvaluationStore keeps every record when writes overlap (#182).
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EvaluationResultRecord } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { DEFAULT_EVALUATION_SETTINGS } from './settings.ts';
import { EvaluationStore } from './store.ts';

/** Widens the read-modify-write window so overlapping writes really overlap. */
class SlowReadJsonFileStore extends JsonFileStore {
  constructor(dir: string, private readonly delayMs: number) {
    super(dir);
  }

  override async read<T>(file: string, fallback: T): Promise<T> {
    await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    return super.read<T>(file, fallback);
  }
}

function result(id: string): EvaluationResultRecord {
  return { id, runId: `run-${id}`, experimentId: 'exp-1', caseId: `case-${id}`, scores: [], failureModes: [], verdict: 'pass' };
}

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'trail-eval-concurrent-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('EvaluationStore concurrent writes', () => {
  it('keeps both results when two are added at once', async () => {
    const store = new EvaluationStore(new SlowReadJsonFileStore(dir, 20));
    await Promise.all([store.addResult(result('a')), store.addResult(result('b'))]);

    const reloaded = new EvaluationStore(new JsonFileStore(dir));
    expect((await reloaded.listResults()).map((r) => r.id).sort()).toEqual(['a', 'b']);
  });

  it('keeps a result added while settings are saved', async () => {
    const store = new EvaluationStore(new SlowReadJsonFileStore(dir, 20));
    await Promise.all([
      store.addResult(result('a')),
      store.saveSettings({ ...DEFAULT_EVALUATION_SETTINGS, tracingEnabled: true }),
    ]);

    const reloaded = new EvaluationStore(new JsonFileStore(dir));
    expect((await reloaded.listResults()).map((r) => r.id)).toEqual(['a']);
    expect((await reloaded.getSettings()).tracingEnabled).toBe(true);
  });

  it('shares the lock between stores over the same directory', async () => {
    const first = new EvaluationStore(new SlowReadJsonFileStore(dir, 20));
    const second = new EvaluationStore(new SlowReadJsonFileStore(dir, 20));
    await Promise.all([first.addResult(result('a')), second.addResult(result('b'))]);

    expect((await first.listResults()).map((r) => r.id).sort()).toEqual(['a', 'b']);
  });
});
