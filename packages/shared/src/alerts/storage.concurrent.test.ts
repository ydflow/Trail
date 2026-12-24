import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AlertRule, AlertTriggerEvent } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { AlertEventLog } from './events.ts';
import { AlertRuleRepository } from './rules-repository.ts';

// Snapshot the seeded file before yielding to guarantee an overlapping read
// whenever a repository does not hold the transaction lock.
class SnapshotStore extends JsonFileStore {
  override async read<T>(file: string): Promise<T> {
    return JSON.parse(readFileSync(this.resolve(file), 'utf8')) as T;
  }
}

let dir: string;
let store: JsonFileStore;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'trail-alert-transactions-'));
  store = new JsonFileStore(dir);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('alert rules and migration transactions', () => {
  it('assigns one persisted id when two first reads migrate the same legacy rule', async () => {
    await store.write('alerts.json', [{ symbol: 'AAPL.US', type: 'news', value: 0 }]);
    const first = new AlertRuleRepository(new SnapshotStore(dir), () => 100);
    const second = new AlertRuleRepository(new SnapshotStore(dir), () => 200);

    const [firstRules, secondRules] = await Promise.all([first.list(), second.list()]);

    expect(firstRules).toHaveLength(1);
    expect(firstRules[0]).toMatchObject({ type: 'new_news', createdAt: 100, cooldownMinutes: 30 });
    expect(secondRules).toEqual(firstRules);
    expect(await store.read<AlertRule[]>('alerts.json', [])).toEqual(firstRules);
  });

  it('keeps a new rule when its save overlaps the first listing of legacy rules', async () => {
    await store.write('alerts.json', [
      { id: 'legacy', symbol: 'AAPL.US', type: 'price_above', value: 100, createdAt: 1 },
    ]);
    const first = new AlertRuleRepository(new SnapshotStore(dir));
    const second = new AlertRuleRepository(new SnapshotStore(dir));
    const rule: AlertRule = {
      id: 'new', symbol: 'NVDA.US', type: 'price_below', targetPrice: 90,
      createdAt: 2, enabled: true, cooldownMinutes: 10,
    };

    const [, listed] = await Promise.all([first.save(rule), second.list()]);

    expect(listed).toMatchObject([{ id: 'legacy', targetPrice: 100 }, rule]);
    expect(await new AlertRuleRepository(store).list()).toEqual(listed);
  });

  it('keeps concurrent changes to separate rule snapshots', async () => {
    await store.write('alerts-snapshots.json', {});
    const first = new AlertRuleRepository(new SnapshotStore(dir));
    const second = new AlertRuleRepository(new SnapshotStore(dir));

    await Promise.all([
      first.patchRuleSnapshot('rating', { ratingSummary: 'buy' }),
      second.patchRuleSnapshot('drawdown', { peakValue: 100 }),
    ]);

    const persisted = new AlertRuleRepository(store);
    expect(await persisted.getRuleSnapshot('rating')).toEqual({ ratingSummary: 'buy' });
    expect(await persisted.getRuleSnapshot('drawdown')).toEqual({ peakValue: 100 });
  });
});

describe('alert event transactions', () => {
  it('keeps concurrent events and serializes clearing between appends', async () => {
    const persisted = new AlertEventLog(store);
    const first = new AlertEventLog(new SnapshotStore(dir));
    const second = new AlertEventLog(new SnapshotStore(dir));
    const seed: AlertTriggerEvent = {
      id: 'seed', ruleId: 'rule', ruleType: 'new_news', triggeredAt: 1,
      title: 'New report', message: 'Report published',
    };
    await persisted.append(seed);

    await Promise.all([
      first.append({ ...seed, id: 'first', triggeredAt: 2 }),
      second.append({ ...seed, id: 'second', triggeredAt: 3 }),
    ]);
    expect((await persisted.list()).map((event) => event.id)).toEqual(['second', 'first', 'seed']);

    await Promise.all([
      first.append({ ...seed, id: 'before-clear', triggeredAt: 4 }),
      persisted.clear(),
      second.append({ ...seed, id: 'after-clear', triggeredAt: 5 }),
    ]);
    expect((await persisted.list()).map((event) => event.id)).toEqual(['after-clear']);
  });
});
