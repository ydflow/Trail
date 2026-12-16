import { beforeEach, describe, expect, it } from 'bun:test';
import { createStore } from 'jotai';
import type { AlertRule, AlertTriggerEvent } from '@finagent/core';
import type { FinagentClient } from '../client';
import { loadAlertEvents, loadAlertRules, saveAlertRules } from '../client/alerts';
import {
  addAlertAtom,
  alertStateAtom,
  buildAlertRule,
  loadAlertsAtom,
  removeAlertAtom,
  ruleSummary,
  toggleAlertAtom,
} from './alertAtoms';

let savedRules: AlertRule[] = [];
const sampleEvents: AlertTriggerEvent[] = [
  { id: 'e1', ruleId: 'r1', ruleType: 'price_above', symbol: 'NVDA.US', triggeredAt: 1234, title: 't', message: 'm' },
];

function makeClient(rules: AlertRule[] = [], events: AlertTriggerEvent[] = []): FinagentClient {
  let persisted = [...rules];
  savedRules = persisted;
  const client = {
    alerts: {
      loadRules: async () => ({ ok: true as const, data: persisted }),
      listEvents: async () => ({ ok: true as const, data: events }),
      saveRules: async (next: AlertRule[]) => {
        persisted = [...next];
        savedRules = persisted;
        return { ok: true as const, data: undefined };
      },
    },
  };
  return client as unknown as FinagentClient;
}

function makeRule(id: string, type: AlertRule['type']): AlertRule {
  return buildAlertRule({ type, symbol: 'NVDA.US', targetPrice: 100 }, id, 0);
}

describe('buildAlertRule', () => {
  it('builds a price rule with targetPrice and default cooldown', () => {
    const rule = buildAlertRule({ type: 'price_above', symbol: 'NVDA.US', targetPrice: 150 }, 'r1', 5);
    expect(rule).toEqual({
      id: 'r1',
      createdAt: 5,
      enabled: true,
      cooldownMinutes: 30,
      symbol: 'NVDA.US',
      type: 'price_above',
      targetPrice: 150,
    });
  });

  it('defaults earnings horizonDays to 14', () => {
    const rule = buildAlertRule({ type: 'earnings', symbol: 'NVDA.US' }, 'r2', 5);
    expect(rule).toMatchObject({ type: 'earnings', horizonDays: 14 });
  });

  it('carries min/max weights for position_weight', () => {
    const rule = buildAlertRule(
      { type: 'position_weight', symbol: 'NVDA.US', minWeight: 0.1, maxWeight: 0.3 },
      'r3',
      5
    );
    expect(rule).toMatchObject({ type: 'position_weight', minWeight: 0.1, maxWeight: 0.3 });
  });

  it('builds a portfolio_drawdown rule with no symbol', () => {
    const rule = buildAlertRule({ type: 'portfolio_drawdown', threshold: 0.1 }, 'r4', 5);
    expect(rule).toMatchObject({ type: 'portfolio_drawdown', threshold: 0.1 });
    expect('symbol' in rule).toBe(false);
  });
});

describe('ruleSummary', () => {
  it('renders a per-type summary', () => {
    expect(ruleSummary(makeRule('a', 'price_above'))).toBe('Above $100.00');
    expect(ruleSummary(makeRule('b', 'price_below'))).toBe('Below $100.00');
    expect(ruleSummary(buildAlertRule({ type: 'new_news', symbol: 'NVDA.US' }, 'c', 0))).toBe('New headlines');
    expect(
      ruleSummary(buildAlertRule({ type: 'position_weight', symbol: 'NVDA.US', minWeight: 0.1, maxWeight: 0.3 }, 'd', 0))
    ).toBe('Weight outside [10%, 30%]');
    expect(ruleSummary(buildAlertRule({ type: 'portfolio_drawdown', threshold: 0.1 }, 'e', 0))).toBe(
      'Drawdown > 10%'
    );
  });

  it('keeps the decimals of weight bounds and drawdown thresholds', () => {
    expect(
      ruleSummary(
        buildAlertRule({ type: 'position_weight', symbol: 'NVDA.US', minWeight: 0.125, maxWeight: 0.254 }, 'f', 0)
      )
    ).toBe('Weight outside [12.5%, 25.4%]');
    expect(ruleSummary(buildAlertRule({ type: 'portfolio_drawdown', threshold: 0.025 }, 'g', 0))).toBe(
      'Drawdown > 2.5%'
    );
  });
});

describe('alert atoms', () => {
  beforeEach(() => {
    savedRules = [];
  });

  it('loads rules and events into state', async () => {
    const store = createStore();
    const rules = [makeRule('r1', 'price_above')];
    await store.set(loadAlertsAtom, makeClient(rules, sampleEvents));

    expect(store.get(alertStateAtom).rules).toHaveLength(1);
    expect(store.get(alertStateAtom).events).toHaveLength(1);
    expect(store.get(alertStateAtom).loading).toBe(false);
  });

  it('adds a rule and persists the full list', async () => {
    const store = createStore();
    const client = makeClient();
    await store.set(addAlertAtom, { client, rule: makeRule('r1', 'price_above') });

    expect(store.get(alertStateAtom).rules).toHaveLength(1);
    expect(savedRules).toHaveLength(1);
  });

  it('keeps the previous rules and exposes refresh failure when the channel is offline', async () => {
    const store = createStore();
    const rules = [makeRule('r1', 'price_above')];
    expect(await store.set(loadAlertsAtom, makeClient(rules))).toBe('complete');
    expect(await store.set(loadAlertsAtom, {} as FinagentClient)).toBe('failed');
    expect(store.get(alertStateAtom).rules).toEqual(rules);
    expect(store.get(alertStateAtom).error).not.toBeNull();
  });

  it('keeps successfully loaded rules when events fail and preserves them on create', async () => {
    const store = createStore();
    const rules = [makeRule('existing', 'earnings')];
    const client = makeClient(rules);
    client.alerts!.listEvents = async () => { throw new Error('event storage unavailable'); };
    expect(await store.set(loadAlertsAtom, client)).toBe('partial');
    expect(store.get(alertStateAtom).rules).toEqual(rules);
    expect(await store.set(addAlertAtom, { client, rule: makeRule('new', 'dividend') })).toBe(true);
    expect(savedRules.map(rule => rule.id)).toEqual(['existing', 'new']);
  });

  it('keeps recent events when rules fail and never replaces unread rules', async () => {
    const store = createStore();
    const rules = [makeRule('existing', 'earnings')];
    const client = makeClient(rules, sampleEvents);
    client.alerts!.loadRules = async () => ({ ok: false, error: { code: 'OFFLINE', message: 'offline' } });
    expect(await store.set(loadAlertsAtom, client)).toBe('partial');
    expect(store.get(alertStateAtom).events).toEqual(sampleEvents);
    expect(await store.set(addAlertAtom, { client, rule: makeRule('new', 'dividend') })).toBe(false);
    expect(savedRules).toEqual(rules);
  });

  it('serializes full-list edits and keeps the confirmed list when persistence fails', async () => {
    const store = createStore();
    const client = makeClient();
    await Promise.all(['a', 'b'].map(id => store.set(addAlertAtom, { client, rule: makeRule(id, 'earnings') })));
    expect(savedRules.map(rule => rule.id)).toEqual(['a', 'b']);
    client.alerts!.saveRules = async () => { throw new Error('storage unavailable'); };
    expect(await store.set(removeAlertAtom, { client, ruleId: 'a' })).toBe(false);
    expect(store.get(alertStateAtom).rules.map(rule => rule.id)).toEqual(['a', 'b']);
    expect(store.get(alertStateAtom).error).toBe('alerts.saveFailed');
  });

  it('removes a rule and persists the pruned list', async () => {
    const store = createStore();
    const client = makeClient([makeRule('r1', 'price_above'), makeRule('r2', 'price_below')]);
    await store.set(loadAlertsAtom, client);
    await store.set(removeAlertAtom, { client, ruleId: 'r1' });

    expect(store.get(alertStateAtom).rules.map((r) => r.id)).toEqual(['r2']);
    expect(savedRules.map((r) => r.id)).toEqual(['r2']);
  });

  it('toggles enabled and persists', async () => {
    const store = createStore();
    const client = makeClient([makeRule('r1', 'price_above')]);
    await store.set(loadAlertsAtom, client);
    await store.set(toggleAlertAtom, { client, ruleId: 'r1' });

    expect(store.get(alertStateAtom).rules[0].enabled).toBe(false);
    expect(savedRules[0].enabled).toBe(false);
  });
});

describe('defensive client loader', () => {
  it('degrades to empty when the alerts channel is missing', async () => {
    const client = {} as unknown as FinagentClient;
    expect(await loadAlertRules(client)).toEqual([]);
    expect(await loadAlertEvents(client)).toEqual([]);
    expect(await saveAlertRules(client, [makeRule('r1', 'price_above')])).toBe(false);
  });
});
