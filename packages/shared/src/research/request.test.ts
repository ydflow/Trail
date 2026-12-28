import { describe, expect, it } from 'bun:test';
import type { ResearchRequestV1 } from '@finagent/core';
import { createCapabilityRegistry, createFullRegistry } from '../capabilities/index.ts';
import { fakeCap } from './test-helpers.ts';
import { resolveResearchPlan } from './request.ts';

const registry = createFullRegistry();
const model = { provider: 'local', model: 'local-research-v1', config: 'route-a' };
const now = Date.parse('2026-12-14T12:00:00Z');
const request: ResearchRequestV1 = {
  version: 1, symbol: '600519.SH', question: '截至当时，股价和日线趋势如何？',
  timeZone: 'Asia/Shanghai', mode: 'quick', allowedSources: ['market'],
  strategyId: 'comprehensive', model: 'local',
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 3, modelCalls: 1 },
};

function plan(overrides: Record<string, unknown> = {}) {
  return resolveResearchPlan({ ...request, ...overrides }, registry, model, now);
}

function rejects(overrides: Record<string, unknown>, code: string) {
  expect(() => plan(overrides)).toThrow(expect.objectContaining({ code }));
}

describe('resolveResearchPlan', () => {
  it('prioritizes explicitly requested daily values within the quick research limit', () => {
    for (const question of ['资金净额、成交量和收盘价', 'net flow and trading volume']) {
      expect(plan({ question }).capabilityIds.slice(0, 2)).toEqual(['market.capitalFlow', 'market.quote']);
    }
  });

  it('binds the cloud route to the reviewed originals and rejects credentials and unscoped dispatch', () => {
    const ref = { documentId: '00000000-0000-4000-8000-000000000001', segmentId: 'p1-s1' };
    const route = { provider: 'typesafe', model: 'jev-latest', origin: 'https://api.typesafe.ai', revision: ref.documentId };
    const scope = { filingRefs: [ref], allowedSources: ['company'], strategyId: 'value',
      budget: { toolCalls: 3, modelCalls: 4 } };
    const options = { decision: 'multi', decisionRoute: route };
    const first = plan({ ...scope, options });
    expect(first.id).not.toBe(plan({ ...scope, options: { decision: 'multi' } }).id);
    expect(first.id).not.toBe(plan({ ...scope, options: { ...options, decisionRoute: { ...route, model: 'other' } } }).id);
    rejects({ ...scope, options: { decisionRoute: route } }, 'RESEARCH_PERMISSION_DENIED');
    rejects({ ...scope, options, filingRefs: undefined }, 'RESEARCH_PERMISSION_DENIED');
    for (const extra of [{ endpoint: '/v1' }, { key: 'secret' }, { origin: 'http://localhost' }]) {
      rejects({ ...scope, options: { ...options, decisionRoute: { ...route, ...extra } } }, 'RESEARCH_REQUEST_INVALID');
    }
  });

  it('requires a separate, fully funded grant for both filing branches', () => {
    const filingRefs = [{ documentId: '00000000-0000-4000-8000-000000000001', segmentId: 'p1-s1' }];
    const scope = { filingRefs, allowedSources: ['company'], strategyId: 'value' };
    const options = { decision: 'multi', probe: true };
    const budget = { toolCalls: 3, modelCalls: 6 };
    const approved = plan({ ...scope, options, budget });
    const refused = plan({ ...scope, options: { decision: 'multi', probe: false }, budget: { ...budget, modelCalls: 4 } });
    expect(approved.request.options?.probe).toBe(true);
    expect(refused.request.options?.probe).toBeUndefined();
    expect(approved.id).not.toBe(refused.id);
    rejects({ ...scope, options, budget: { ...budget, modelCalls: 5 } }, 'RESEARCH_REQUEST_INVALID');
    rejects({ ...scope, options: { probe: true }, budget }, 'RESEARCH_PERMISSION_DENIED');
    rejects({ ...scope, options, filingRefs: undefined, budget }, 'RESEARCH_PERMISSION_DENIED');
    rejects({ ...scope, options, allowedSources: ['market'], budget }, 'RESEARCH_PERMISSION_DENIED');
  });

  it('pins only opaque local references and requires company access', () => {
    const ref = { documentId: '00000000-0000-4000-8000-000000000001', segmentId: 'p1-s1' };
    const scope = { allowedSources: ['company'], strategyId: 'value' };
    const first = plan({ ...scope, filingRefs: [ref] });
    const next = plan({ ...scope, filingRefs: [{ ...ref, segmentId: 'p1-s2' }] });
    expect(first.snapshotId).not.toBe(next.snapshotId);
    expect(first.request.filingRefs![0]).not.toBe(ref);
    rejects({ filingRefs: [ref] }, 'RESEARCH_PERMISSION_DENIED');
    rejects({ ...scope, filingRefs: [{ ...ref, text: 'private' }] }, 'RESEARCH_REQUEST_INVALID');
    rejects({ ...scope, filingRefs: [ref, ref] }, 'RESEARCH_REQUEST_INVALID');
    const refs = Array.from({ length: 13 }, (_, i) => ({ ...ref, segmentId: 'p1-s' + (i + 1) }));
    expect(plan({ ...scope, filingRefs: refs.slice(0, 12) }).request.filingRefs).toHaveLength(12);
    rejects({ ...scope, filingRefs: refs }, 'RESEARCH_REQUEST_INVALID');
  });

  it('prioritizes the question in quick mode without expanding the strategy or sources', () => {
    const price = plan();
    expect(price.capabilityIds).toEqual(['market.quote', 'market.kline', 'market.intraday']);
    const trend = plan({ question: '日线走势是否有行情支持？还想知道分红。' });
    expect(trend.capabilityIds).toEqual(['market.kline', 'market.quote', 'market.intraday']);
    expect(trend.id).not.toBe(price.id);
    expect(trend.snapshotId).toBe(price.snapshotId);
    const value = plan({ allowedSources: ['company'], strategyId: 'value', question: '分红、估值及合同负债情况？' });
    expect(value.capabilityIds).toEqual(['company.dividends', 'company.valuation', 'company.financials']);
    expect(value.strategyVersion).not.toBe(price.strategyVersion);
  });

  it('preserves all matching standard items, even an unavailable manifest, and refuses a short budget', () => {
    const full = {
      allowedSources: ['company'], strategyId: 'value', mode: 'standard',
      question: 'What do the financial statements say?', budget: { toolCalls: 4, modelCalls: 1 },
    };
    expect(plan(full).capabilityIds).toEqual([
      'company.financials', 'company.profile', 'company.valuation', 'company.dividends',
    ]);
    const limited = createCapabilityRegistry([fakeCap('company.financials')]);
    const partial = resolveResearchPlan({ ...request, ...full }, limited, model, now);
    expect(partial.capabilityIds).toEqual(plan(full).capabilityIds);
    expect(partial.snapshotId).not.toBe(plan(full).snapshotId);
    rejects({ ...full, budget: request.budget }, 'RESEARCH_BUDGET_EXHAUSTED');
    rejects({ budget: { ...request.budget, toolCalls: 2 } }, 'RESEARCH_BUDGET_EXHAUSTED');
    rejects({ strategyId: 'growth' }, 'RESEARCH_SOURCE_UNAVAILABLE');
  });

  it('pins inputs without retaining caller-owned objects or hashing preview clock and property order', () => {
    const input = structuredClone(request);
    const identity = { ...model };
    const frozen = resolveResearchPlan(input, registry, identity, now);
    input.question = 'changed';
    input.allowedSources[0] = 'company';
    input.budget.toolCalls = 16;
    identity.config = 'changed';
    expect(frozen.request).toEqual(request);
    expect(frozen.model).toEqual(model);
    expect(frozen.cutoffMs).toBeUndefined();
    const reordered = Object.fromEntries(Object.entries(request).reverse());
    expect(resolveResearchPlan(reordered, registry, model, now + 100_000)).toEqual(frozen);
    const otherModel = resolveResearchPlan(request, registry, identity, now);
    expect(otherModel.snapshotId).not.toBe(frozen.snapshotId);
    expect(otherModel.id).not.toBe(frozen.id);
    expect(plan({ budget: { ...request.budget, toolCalls: 4 } }).id).not.toBe(frozen.id);
    expect(plan({ symbol: ' 300750.sz ' }).request.symbol).toBe('300750.SZ');
    expect(plan({ allowedSources: ['market', 'company'] })).toEqual(plan({ allowedSources: ['company', 'market'] }));
    expect(plan({ symbol: 'AAPL.US' }).request.symbol).toBe('AAPL.US');
  });

  it('resolves IANA wall times including quarter-hour offsets and exact cutoff equality', () => {
    const cutoff = '2026-12-14T12:00';
    const sh = plan({ cutoff });
    const utc = plan({ cutoff, timeZone: 'UTC' });
    expect(utc.cutoffMs).toBe(now);
    expect(sh.cutoffMs).toBe(now - 8 * 3600000);
    expect(sh.snapshotId).not.toBe(utc.snapshotId);
    expect(sh.id).not.toBe(utc.id);
    expect(plan({ cutoff, timeZone: 'Asia/Kathmandu' }).cutoffMs).toBe(now - 345 * 60000);
    expect(plan({ cutoff: '2024-02-29T00:00', timeZone: 'America/New_York' }).cutoffMs)
      .toBe(Date.parse('2024-02-29T05:00:00Z'));
    rejects({ cutoff: '2026-12-14T20:01' }, 'RESEARCH_CUTOFF_FUTURE');
  });

  it('rejects invalid calendars, missing times and ambiguous times instead of normalizing them', () => {
    for (const cutoff of ['2026-02-29T12:00', '2026-04-31T09:00', '2026-04-01T24:00',
      '2026-04-01', '2026-01-01T00:00Z', '2026-01-01T00:00:00', '']) {
      rejects({ cutoff }, 'RESEARCH_CUTOFF_INVALID');
    }
    rejects({ timeZone: 'Mars/Unknown' }, 'RESEARCH_CUTOFF_INVALID');
    rejects({ timeZone: '+08:00' }, 'RESEARCH_CUTOFF_INVALID');
    rejects({ cutoff: '2026-04-01T00:00', timeZone: 'UTC-08' }, 'RESEARCH_CUTOFF_INVALID');
    for (const cutoff of ['2026-03-08T02:30', '2026-11-01T01:30']) {
      rejects({ cutoff, timeZone: 'America/New_York' }, 'RESEARCH_CUTOFF_INVALID');
    }
    rejects({ cutoff: '2026-04-05T01:45', timeZone: 'Australia/Lord_Howe' }, 'RESEARCH_CUTOFF_INVALID');
    rejects({ cutoff: '2011-12-30T12:00', timeZone: 'Pacific/Apia' }, 'RESEARCH_CUTOFF_INVALID');
  });

  it('rejects unrecognized strategies, injected fields, malformed requests and unbounded budgets', () => {
    for (const strategyId of ['invalid', 'toString', '__proto__', '']) {
      rejects({ strategyId }, 'RESEARCH_STRATEGY_INVALID');
    }
    for (const symbol of ['600519.SH;extra', '600519', '1.SH', 'BAD.SZ', '']) {
      rejects({ symbol }, 'RESEARCH_SYMBOL_INVALID');
    }
    for (const override of [
      { version: 2 }, { mode: 'deep' }, { question: '  ' }, { question: 'a'.repeat(1001) },
      { budget: { ...request.budget, costUsd: 2 } }, { capabilityIds: ['portfolio.positions'] },
      { cutoffMs: 0 }, { snapshotId: 'forged' }, { budget: { toolCalls: 3, modelCalls: 2 } },
    ]) rejects(override, 'RESEARCH_REQUEST_INVALID');
    for (const toolCalls of [-1, 0, 0.5, 17, Infinity, NaN, '1']) {
      rejects({ budget: { ...request.budget, toolCalls } }, 'RESEARCH_REQUEST_INVALID');
    }
    expect(() => resolveResearchPlan(undefined, registry, model, now)).toThrow();
    rejects({ allowedSources: Object.assign(['market'], { portfolio: true }) }, 'RESEARCH_PERMISSION_DENIED');
    rejects({ permissions: Object.create(request.permissions) }, 'RESEARCH_PERMISSION_DENIED');
    rejects({ permissions: { ...request.permissions, constructor: {} } }, 'RESEARCH_PERMISSION_DENIED');
  });

  it('never accepts private, external, write-capable or off-scope access', () => {
    for (const key of ['personalNotes', 'portfolio', 'externalModel', 'anotherGrant']) {
      rejects({ permissions: { ...request.permissions, [key]: true } }, 'RESEARCH_PERMISSION_DENIED');
    }
    for (const allowedSources of [['portfolio'], ['market', 'private'], ['market', 'market'], []]) {
      rejects({ allowedSources }, 'RESEARCH_PERMISSION_DENIED');
    }
    rejects({ model: 'cloud' }, 'RESEARCH_PERMISSION_DENIED');
    expect(() => resolveResearchPlan(request, registry, { ...model, provider: 'cloud' }, now)).toThrow();
    for (const unsafe of [{ auth: 'account' as const }, { riskLevel: 'write' as const }]) {
      const restricted = createCapabilityRegistry([{ ...fakeCap('market.quote'), ...unsafe }]);
      expect(() => resolveResearchPlan(request, restricted, model, now))
        .toThrow(expect.objectContaining({ code: 'RESEARCH_PERMISSION_DENIED' }));
    }
  });
});
