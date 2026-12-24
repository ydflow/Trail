import { atom, type Getter, type Setter } from 'jotai';
import type { AlertRule, AlertRuleType, AlertTriggerEvent, ApiResult } from '@finagent/core';
import { formatPercentRatio } from '@finagent/i18n';
import type { FinagentClient } from '../client';
import { saveAlertRules } from '../client/alerts';

/**
 * Alert view state over the v2 `AlertRule` union. Rules and recent trigger
 * events are loaded/saved through a defensive client loader; when the IPC
 * channel is missing the state degrades to empty (never throws).
 */

export interface AlertState {
  rules: AlertRule[];
  events: AlertTriggerEvent[];
  loading: boolean;
  error: string | null;
}

export const alertStateAtom = atom<AlertState>({
  rules: [],
  events: [],
  loading: false,
  error: null,
});

/** Field-level input for a new/edited rule (before id/createdAt exist). */
export interface AlertRuleDraft {
  type: AlertRuleType;
  symbol?: string;
  targetPrice?: number;
  horizonDays?: number;
  minWeight?: number;
  maxWeight?: number;
  threshold?: number;
  enabled?: boolean;
  cooldownMinutes?: number;
}

export const DEFAULT_COOLDOWN_MINUTES = 30;

/** Human-readable labels for each rule type. */
export const ALERT_TYPE_LABELS: Record<AlertRuleType, string> = {
  price_above: 'Price Above',
  price_below: 'Price Below',
  new_news: 'News',
  earnings: 'Earnings',
  rating_change: 'Rating Change',
  dividend: 'Dividend',
  position_weight: 'Position Weight',
  portfolio_drawdown: 'Drawdown',
};

/**
 * Build a complete `AlertRule` from a draft. Pure — unit-tested directly.
 * `portfolio_drawdown` carries no symbol; price rules require `targetPrice`;
 * earnings default `horizonDays` to 14.
 */
export function buildAlertRule(
  draft: AlertRuleDraft,
  id: string = crypto.randomUUID(),
  createdAt: number = Date.now()
): AlertRule {
  const baseFields = {
    id,
    createdAt,
    enabled: draft.enabled ?? true,
    cooldownMinutes: draft.cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES,
  };

  switch (draft.type) {
    case 'price_above':
    case 'price_below':
      return { ...baseFields, symbol: draft.symbol ?? '', type: draft.type, targetPrice: draft.targetPrice ?? 0 };
    case 'new_news':
    case 'rating_change':
    case 'dividend':
      return { ...baseFields, symbol: draft.symbol ?? '', type: draft.type };
    case 'earnings':
      return { ...baseFields, symbol: draft.symbol ?? '', type: draft.type, horizonDays: draft.horizonDays ?? 14 };
    case 'position_weight':
      return {
        ...baseFields,
        symbol: draft.symbol ?? '',
        type: draft.type,
        ...(draft.minWeight !== undefined ? { minWeight: draft.minWeight } : {}),
        ...(draft.maxWeight !== undefined ? { maxWeight: draft.maxWeight } : {}),
      };
    case 'portfolio_drawdown':
      return { ...baseFields, type: draft.type, threshold: draft.threshold ?? 0 };
  }
}

/** Short per-type summary for list rendering (pure — unit-tested). */
export function ruleSummary(rule: AlertRule): string {
  switch (rule.type) {
    case 'price_above':
      return `Above $${rule.targetPrice.toFixed(2)}`;
    case 'price_below':
      return `Below $${rule.targetPrice.toFixed(2)}`;
    case 'new_news':
      return 'New headlines';
    case 'earnings':
      return `Earnings within ${rule.horizonDays} days`;
    case 'rating_change':
      return 'Rating change';
    case 'dividend':
      return 'Ex-dividend within 7 days';
    case 'position_weight': {
      const min = rule.minWeight !== undefined ? formatPercentRatio(rule.minWeight) : '0%';
      const max = rule.maxWeight !== undefined ? formatPercentRatio(rule.maxWeight) : '∞';
      return `Weight outside [${min}, ${max}]`;
    }
    case 'portfolio_drawdown':
      return `Drawdown > ${formatPercentRatio(rule.threshold)}`;
  }
}

// The provider replaces the complete rule list on every write. Order reads
// and mutations in this store so two actions cannot overwrite one another.
const alertOperationsAtom = atom({ tail: Promise.resolve() });
function inOrder<T>(get: Getter, set: Setter, operation: () => Promise<T>): Promise<T> {
  const next = get(alertOperationsAtom).tail.then(operation);
  set(alertOperationsAtom, { tail: next.then(() => undefined, () => undefined) });
  return next;
}

async function readList<T>(load: () => Promise<ApiResult<T[]>> | undefined): Promise<T[] | null> {
  try {
    const result = await load();
    return result?.ok && Array.isArray(result.data) ? result.data : null;
  } catch {
    return null;
  }
}

export const loadAlertsAtom = atom(null, (get, set, client: FinagentClient) =>
  inOrder<'complete' | 'partial' | 'failed'>(get, set, async () => {
    set(alertStateAtom, (state) => ({ ...state, loading: true, error: null }));
    const [rules, events] = await Promise.all([
      readList(() => client.alerts?.loadRules()),
      readList(() => client.alerts?.listEvents()),
    ]);
    const outcome = rules && events ? 'complete' : rules || events ? 'partial' : 'failed';
    set(alertStateAtom, (state) => ({
      rules: rules ?? state.rules,
      events: events ?? state.events,
      loading: false,
      error: outcome === 'complete' ? null : outcome === 'partial' ? 'navigation.refreshPartial' : 'navigation.refreshFailed',
    }));
    return outcome;
  })
);

const changeRulesAtom = atom(
  null,
  (get, set, client: FinagentClient, change: (rules: AlertRule[]) => AlertRule[]) =>
    inOrder(get, set, async () => {
      const stored = await readList(() => client.alerts?.loadRules());
      const next = stored && change(stored);
      const saved = next !== null && await saveAlertRules(client, next);
      set(alertStateAtom, (state) => ({
        ...state, rules: (saved ? next : stored) ?? state.rules,
        error: saved ? null : 'alerts.saveFailed',
      }));
      return saved;
    })
);

export const addAlertAtom = atom(
  null,
  (_get, set, input: { client: FinagentClient; rule: AlertRule }) =>
    set(changeRulesAtom, input.client, rules => [...rules, input.rule])
);

export const removeAlertAtom = atom(
  null,
  (_get, set, input: { client: FinagentClient; ruleId: string }) =>
    set(changeRulesAtom, input.client, rules => rules.filter(rule => rule.id !== input.ruleId))
);

export const toggleAlertAtom = atom(
  null,
  (_get, set, input: { client: FinagentClient; ruleId: string }) =>
    set(changeRulesAtom, input.client, rules => rules.map(rule =>
      rule.id === input.ruleId ? { ...rule, enabled: !rule.enabled } : rule
    ))
);
