import { expect, test } from 'bun:test';
import { evaluateRule } from './evaluators.ts';
import { base, makeRegistry, makeSnapshotContext } from './testing.ts';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AlertEngine } from './engine.ts';
import { AlertRuleRepository } from './rules-repository.ts';
import { AlertEventLog } from './events.ts';
import { JsonFileStore } from '../storage/json-file-store.ts';

async function observe(current: number | undefined, peak = 1000, threshold = 0.1) {
  let totalAssets: number | undefined = peak;
  const registry = makeRegistry({
    'portfolio.summary': () => ({ totalAssets, baseCurrency: 'USD', holdings: [], accounts: [], fetchedAt: 0 }),
  });
  const rule = { ...base(), type: 'portfolio_drawdown' as const, threshold };
  const context = { ...makeSnapshotContext(), now: () => 1700000000000 };
  expect(await evaluateRule(rule, registry, context)).toBeNull();
  expect((await context.getRuleSnapshot(rule.id)).peakValue).toBe(peak);
  totalAssets = current;
  return evaluateRule(rule, registry, context);
}

test('positive remaining assets trigger 90% drawdown', async () => {
  expect((await observe(100))?.payload?.drawdown).toBe(0.9);
});

// 峰值、阈值、高一分钱、恰好等于阈值、低一分钱
test.each([
  [1234.5, 0.1, 1111.06, 1111.05, 1111.04],
  [98765.4, 0.15, 83950.6, 83950.59, 83950.58],
  [1e10, 0.07, 9300000000.01, 9300000000, 9299999999.99],
])('peak %d fires only beyond a drawdown of %d, not at it', async (peak, threshold, above, equal, below) => {
  expect(await observe(above, peak, threshold)).toBeNull();
  expect(await observe(equal, peak, threshold)).toBeNull();
  // The payload keeps the full precision of the calculation.
  expect((await observe(below, peak, threshold))?.payload?.drawdown).toBe((peak - below) / peak);
});

test('a total added up from many holdings does not fire at the threshold', async () => {
  const total = Array.from({ length: 900 }, () => 0.1).reduce((sum, value) => sum + value, 0);
  expect(total).not.toBe(90);
  expect(await observe(total, 100)).toBeNull();
});

test('explicit zero assets trigger 100% drawdown after a positive peak', async () => {
  expect((await observe(0))?.payload?.drawdown).toBe(1);
});

test('missing assets remain unknown rather than zero', async () => {
  expect(await observe(undefined)).toBeNull();
});

test.each([NaN, Infinity, -Infinity, -1])('ignores invalid or negative assets: %s', async (value) => {
  expect(await observe(value)).toBeNull();
});

test('initial zero does not establish a zero peak or block a later positive peak', async () => {
  let totalAssets = 0;
  const registry = makeRegistry({ 'portfolio.summary': () => ({ totalAssets, baseCurrency: 'USD' }) });
  const rule = { ...base(), type: 'portfolio_drawdown' as const, threshold: 0.1 };
  const context = makeSnapshotContext();
  expect(await evaluateRule(rule, registry, context)).toBeNull();
  expect((await context.getRuleSnapshot(rule.id)).peakValue).toBeUndefined();
  totalAssets = 1000;
  expect(await evaluateRule(rule, registry, context)).toBeNull();
  expect((await context.getRuleSnapshot(rule.id)).peakValue).toBe(1000);
  totalAssets = 0;
  expect((await evaluateRule(rule, registry, context))?.payload?.drawdown).toBe(1);
});

test('zero assets notify and persist a full drawdown after restarting the engine', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'trail-drawdown-zero-'));
  try {
    const store = new JsonFileStore(dir);
    const repository = new AlertRuleRepository(store);
    const rule = { ...base(), type: 'portfolio_drawdown' as const, threshold: 0.1 };
    await repository.save(rule);
    let totalAssets = 1000;
    const registry = makeRegistry({ 'portfolio.summary': () => ({ totalAssets, baseCurrency: 'USD' }) });
    await new AlertEngine({ repository, eventLog: new AlertEventLog(store), registry }).tick();
    expect((await repository.getRuleSnapshot(rule.id)).peakValue).toBe(1000);
    totalAssets = 0;
    let notifications = 0;
    const restartedStore = new JsonFileStore(dir);
    await new AlertEngine({
      repository: new AlertRuleRepository(restartedStore),
      eventLog: new AlertEventLog(restartedStore), registry,
      onTrigger: () => { notifications += 1; },
    }).tick();
    expect(notifications).toBe(1);
    const events = await new AlertEventLog(new JsonFileStore(dir)).list();
    expect(events).toHaveLength(1);
    expect(events[0].payload?.drawdown).toBe(1);
    expect(events[0].payload?.peak).toBe(1000);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
