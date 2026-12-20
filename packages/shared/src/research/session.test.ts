import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ResearchRequestV1, ResearchRunStatus } from '@finagent/core';
import { createCapabilityRegistry } from '../capabilities/index.ts';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { ResearchService, type ResearchServiceOptions } from './service.ts';
import { ResearchReportRepository } from './repository.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';
import { fakeCap } from './test-helpers.ts';

const tools = ['market.quote', 'company.valuation'];
const base: ResearchRequestV1 = {
  version: 1, symbol: '600519.SH', question: '股价如何？', timeZone: 'Asia/Shanghai',
  mode: 'standard', allowedSources: ['company', 'market'], strategyId: 'comprehensive', model: 'local',
  options: { tools, followUp: true, maxMinutes: 5 },
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 2, modelCalls: 1 },
};
let root: string;
let repository: ResearchReportRepository;
let calls: string[];
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'trail-session-'));
  repository = new ResearchReportRepository(new JsonFileStore(root));
  calls = [];
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

function setup(before: (id: string) => Promise<void> = async () => {}, options: Partial<ResearchServiceOptions> = {}) {
  const registry = createCapabilityRegistry([...tools, 'market.kline', 'market.intraday', 'market.trades'].map(id => ({
    ...fakeCap(id), async execute() {
      calls.push(id);
      await before(id);
      const data = id === 'market.quote' ? { lastPrice: 1200.15, change: -1 } : { pe: 22.22 };
      return { data: { ...data, symbol: base.symbol, timestamp: 1700000000 },
        provenance: { provider: 'test', fetchedAt: 1700000000000, stale: false } };
    },
  })));
  return new ResearchService({ registry, repository, synthesizer: new LocalResearchSynthesizer(), ...options });
}

async function start(svc: ResearchService, patch: Partial<ResearchRequestV1> = {}) {
  const plan = await svc.preview({ ...base, ...patch });
  return svc.startRequest(plan.request, plan.id, 'zh-CN');
}

async function waitUntil(svc: ResearchService, id: string, status: ResearchRunStatus) {
  for (let i = 0; i < 500; i++) {
    const run = await svc.getRun(id);
    if (run?.status === status) return run;
    if (run && ['completed', 'failed', 'partial', 'cancelled'].includes(run.status)) {
      throw new Error('Unexpected status ' + run.status + ' ' + run.error);
    }
    await Bun.sleep(4);
  }
  throw new Error('Expected ' + status + ', got ' + (await svc.getRun(id))?.status);
}

const failFirst = async (id: string) => {
  if (id === tools[1] && calls.filter(key => key === id).length === 1) throw new Error('token=private-secret');
};

async function pauseDuringValuation(patch: Partial<ResearchRequestV1> = {}, options: Partial<ResearchServiceOptions> = {}) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const svc = setup(async id => { if (id === tools[1]) await gate; }, options);
  const { id } = await start(svc, patch);
  try {
    for (let i = 0; i < 200; i++) {
      if ((await svc.getRun(id))?.completedCapabilities.includes(tools[0]) && calls.length === 2) break;
      await Bun.sleep(5);
    }
    const before = (await repository.getCheckpoint(id))!;
    expect(before.inFlight).toEqual([tools[1]]);
    const pause = svc.control(id, { action: 'pause' });
    for (let i = 0; i < 200 && !(await repository.getCheckpoint(id))?.pauseRequested; i++) await Bun.sleep(5);
    expect((await repository.getCheckpoint(id))?.pauseRequested).toBe(true);
    release();
    expect((await pause).status).toBe('paused');
    return { before, id, svc };
  } finally {
    release();
  }
}

describe('durable task control', () => {
  it('requests only the follow-up deficit, records two attempts and never repeats successful evidence', async () => {
    const svc = setup(failFirst);
    const { id } = await start(svc);
    const waiting = await waitUntil(svc, id, 'waiting_approval');
    expect(waiting.approval).toMatchObject({ kind: 'budget', extraToolCalls: 1 });
    expect(waiting.usage?.toolCalls).toBe(2);
    expect(JSON.stringify(waiting.steps)).not.toContain('private-secret');
    const restored = setup(failFirst);
    expect((await restored.getRun(id))?.status).toBe('waiting_approval');
    await restored.control(id, { action: 'approve' });
    const done = await waitUntil(restored, id, 'completed');
    expect(done.limits?.toolCalls).toBe(3);
    expect(done.usage?.toolCalls).toBe(3);
    expect(done.usage?.modelCalls).toBe(1);
    expect(calls).toEqual([...tools, tools[1]]);
    const attempts = done.steps!.filter(step => step.capabilityId === tools[1]);
    expect(attempts.map(step => [step.round, step.branch, step.status])).toEqual([[1, 'company', 'failed'], [2, 'company', 'success']]);
    expect(new Set(attempts.map(step => step.id)).size).toBe(2);
    const report = (await restored.getReport(done.reportId!))!;
    expect(report.steps).toEqual(done.steps!);
    expect(report.materials).toHaveLength(2);
    expect(report.capabilityRuns).toHaveLength(2);
    expect(JSON.stringify(report)).not.toContain('private-secret');
  });

  it('declines budget without losing earlier evidence and retries into a new immutable report', async () => {
    const svc = setup(failFirst);
    const { id } = await start(svc);
    await waitUntil(svc, id, 'waiting_approval');
    await svc.control(id, { action: 'decline' });
    const partial = await waitUntil(svc, id, 'partial');
    const report = (await svc.getReport(partial.reportId!))!;
    expect(report.materials).toHaveLength(1);
    expect(partial.retryable).toBe(true);
    expect(calls).toEqual(tools);
    const retry = await svc.control(id, { action: 'retry' });
    expect(retry.id).not.toBe(id);
    const done = await waitUntil(svc, retry.id, 'completed');
    expect(done.usage?.toolCalls).toBe(1);
    expect(calls).toEqual([...tools, tools[1]]);
    expect(await svc.getReport(partial.reportId!)).toEqual(report);
    expect((await svc.getReport(done.reportId!))?.materials).toContainEqual(report.materials![0]);
  });

  it('drains parallel work on pause, persists the queue, and uses supplements after restart', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const svc = setup(async () => gate);
    const ids = [...tools, 'market.kline', 'market.intraday', 'market.trades'];
    const { id } = await start(svc, { options: { tools: ids }, budget: { toolCalls: ids.length, modelCalls: 1 } });
    const second = await start(svc, { symbol: '300750.SZ' });
    for (let i = 0; i < 200 && calls.length < 4; i++) await Bun.sleep(5);
    expect(calls).toHaveLength(4);
    expect((await svc.getRun(second.id))?.status).toBe('queued');
    await svc.cancel(second.id);
    const pause = svc.control(id, { action: 'pause' });
    await Bun.sleep(20);
    release();
    expect((await pause).status).toBe('paused');
    expect(calls).toHaveLength(4);
    const restored = setup();
    expect((await restored.getRun(id))?.status).toBe('paused');
    const amended = await restored.control(id, { action: 'supplement', text: '再看估值' });
    expect(amended.supplements).toEqual(['再看估值']);
    await restored.resume(id);
    const done = await waitUntil(restored, id, 'completed');
    expect(calls).toEqual(ids);
    expect((await restored.getReport(done.reportId!))?.summary).toContain('22.22');
    expect(done.usage?.toolCalls).toBe(5);
  });

  it('queues a second listing until the first finishes and does not charge time spent in the queue', async () => {
    let now = Date.UTC(2026, 10, 3);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const svc = setup(async () => gate, { now: () => now });
    const first = await start(svc, { options: { tools, maxMinutes: 5 } });
    const second = await start(svc, { symbol: '300750.SZ', options: { tools, maxMinutes: 1 } });
    for (let i = 0; i < 100 && calls.length !== 2; i++) await Bun.sleep(5);
    expect(calls).toHaveLength(2);
    expect((await svc.getRun(second.id))?.status).toBe('queued');
    expect((await svc.getRun(second.id))?.usage?.toolCalls).toBe(0);
    await expect(start(svc)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_RUN_ACTIVE' }));
    now += 120_000;
    release();
    const firstDone = await waitUntil(svc, first.id, 'completed');
    const secondDone = await waitUntil(svc, second.id, 'completed');
    expect(calls).toEqual([...tools, ...tools]);
    expect(firstDone.usage?.wallClockMs).toBe(120_000);
    expect(secondDone.usage?.wallClockMs).toBe(0);
    expect((await svc.getReport(secondDone.reportId!))?.activeMs).toBe(0);
  });

  it('keeps paused time out of the budget and restricts supplementary text to local analysis', async () => {
    let now = Date.UTC(2026, 10, 3);
    let approvals = 0;
    const prompts: string[] = [];
    const options: Partial<ResearchServiceOptions> = {
      now: () => now,
      confirmAccess: async () => { approvals++; return true; },
      getRoleModel: async () => ({ provider: 'test', model: 'reviewer', config: 'route' }),
      runRole: async (_role, _identity, prompt) => {
        prompts.push(prompt);
        return JSON.stringify({ focus: 'company.valuation', assessment: 'insufficient' });
      },
    };
    const { id } = await pauseDuringValuation({
      permissions: { ...base.permissions, externalModel: true },
      options: { tools, maxMinutes: 1, roles: { report: 'configured' } },
      budget: { toolCalls: 2, modelCalls: 2 },
    }, options);
    expect(approvals).toBe(1);
    now += 3_600_000;
    const svc = setup(undefined, options);
    await expect(start(svc)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_RUN_ACTIVE' }));
    await svc.control(id, { action: 'supplement', text: '查看估值 local-supplement-marker' });
    const waiting = await svc.resume(id);
    expect(waiting.approval?.kind).toBe('permissions');
    expect(prompts).toEqual([]);
    await svc.control(id, { action: 'approve' });
    const done = await waitUntil(svc, id, 'completed');
    expect(approvals).toBe(2);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).not.toContain('local-supplement-marker');
    const report = (await svc.getReport(done.reportId!))!;
    expect(report.summary).toContain('22.22');
    expect(report.activeMs).toBe(0);
    expect(JSON.stringify(report)).not.toContain('local-supplement-marker');
    expect(calls).toEqual(tools);
  });

  it('requires a fresh access decision on every restart of a cancelled research plan', async () => {
    let prompts = 0;
    let reads = 0;
    const { id, svc } = await pauseDuringValuation({ permissions: { ...base.permissions, personalNotes: true } }, {
      confirmAccess: async () => ++prompts !== 2,
      readNotes: async () => { reads++; return []; },
    });
    await svc.cancel(id);
    const cancelled = await waitUntil(svc, id, 'cancelled');
    await expect(svc.restart(id)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_PERMISSION_DENIED' }));
    expect(prompts).toBe(2);
    expect(await svc.getRun(id)).toEqual(cancelled);
    expect(calls).toEqual(tools);
    expect(reads).toBe(0);

    const next = await svc.restart(id);
    expect(prompts).toBe(3);
    expect(next.id).not.toBe(id);
    expect(next.plan).toEqual(cancelled.plan);
    await waitUntil(svc, next.id, 'completed');
    expect(calls).toEqual([...tools, ...tools]);
    expect(reads).toBe(1);
  });

  it('allows only existing public materials after notes are revoked across a restart', async () => {
    let noteReads = 0;
    const { id } = await pauseDuringValuation({ permissions: { ...base.permissions, personalNotes: true } },
      { confirmAccess: async () => true, readNotes: async () => { noteReads++; return ['private']; } });
    const restored = setup();
    const held = await restored.resume(id);
    expect(held.approval?.kind).toBe('permissions');
    await expect(restored.control(id, { action: 'approve' })).rejects.toThrow();
    await restored.control(id, { action: 'decline' });
    const done = await waitUntil(restored, id, 'partial');
    expect(done.events).toContainEqual(expect.objectContaining({ type: 'declined', code: 'PERMISSIONS' }));
    expect(noteReads).toBe(0);
    expect((await restored.getReport(done.reportId!))?.materials).toHaveLength(2);
    expect(calls).toEqual(tools);
  });

  for (const version of [2, 3] as const) {
    it('preserves uncertain work in v' + version + ' and charges a new step only after both approvals', async () => {
      const { before, id } = await pauseDuringValuation();
      if (version === 2) {
        before.version = 2;
        delete before.summary.steps;
        delete before.summary.events;
        before.events = before.events.filter(e => e.type !== 'dispatch');
      }
      await repository.saveCheckpoint(before);
      const svc = setup();
      expect((await svc.getRun(id))?.status).toBe('interrupted');
      const review = await svc.resume(id);
      expect(review.approval?.kind).toBe('uncertain');
      expect(review.usage?.toolCalls).toBe(2);
      expect((await svc.resume(id)).status).toBe('waiting_approval');
      expect(calls).toEqual(tools);
      await svc.control(id, { action: 'approve' });
      expect((await waitUntil(svc, id, 'waiting_approval')).approval?.kind).toBe('budget');
      expect(calls).toEqual(tools);
      await svc.control(id, { action: 'approve' });
      const done = await waitUntil(svc, id, 'completed');
      expect(done.usage?.toolCalls).toBe(3);
      expect(done.steps?.filter(s => s.capabilityId === tools[1]).map(s => [s.round, s.status]))
        .toEqual([[1, 'unknown'], [2, 'success']]);
      expect(calls).toEqual([...tools, tools[1]]);
    });
  }

  it('honors a denial after an ambiguous result and never retries it through a different command', async () => {
    const { before, id } = await pauseDuringValuation();
    await repository.saveCheckpoint(before);
    const svc = setup();
    await svc.resume(id);
    await svc.control(id, { action: 'decline' });
    const done = await waitUntil(svc, id, 'partial');
    expect(done.usage?.toolCalls).toBe(2);
    expect(done.steps?.some(step => step.status === 'unknown')).toBe(true);
    expect((await svc.getReport(done.reportId!))?.materials).toHaveLength(1);
    await expect(svc.control(id, { action: 'retry' })).rejects.toThrow();
    expect(calls).toEqual(tools);
  });

  it('cannot raise the system ceiling, forge approval data or retry a cancelled task', async () => {
    const svc = setup(failFirst, { budgets: { ceiling: { toolCalls: 2 } } });
    const { id } = await start(svc);
    await waitUntil(svc, id, 'waiting_approval');
    await expect(svc.control(id, { action: 'approve', extraToolCalls: 12 } as never)).rejects.toThrow();
    await expect(svc.control(id, { action: 'approve' })).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_BUDGET_EXHAUSTED' }));
    await svc.cancel(id);
    expect((await svc.resume(id)).status).toBe('cancelled');
    await expect(svc.control(id, { action: 'retry' })).rejects.toThrow();
    expect(calls).toEqual(tools);
    expect(await svc.listReports()).toEqual([]);
  });

  it('performs at most one automatic follow-up within a pre-approved budget', async () => {
    const svc = setup(async id => {
      if (id === tools[1]) throw new Error('deliberate fixture failure');
    });
    const { id } = await start(svc, { budget: { toolCalls: 12, modelCalls: 1 } });
    const done = await waitUntil(svc, id, 'partial');
    expect(done.usage?.toolCalls).toBe(3);
    expect(calls).toEqual([...tools, tools[1]]);
    expect(done.events?.some(e => e.type === 'approval_requested')).toBe(false);
  });

  it('never interprets an injected legacy argument or an old budget override as authority', async () => {
    const legacy = setup(undefined, { synthesizer: { async synthesize() { throw new Error('interrupted'); } } });
    const run = await legacy.start(base.symbol);
    await waitUntil(legacy, run.id, 'interrupted');
    const v1 = (await repository.getCheckpoint(run.id))!;
    expect(v1.version).toBe(1);
    v1.plan[0].input = { symbol: '300750.SZ' };
    await repository.saveCheckpoint(v1);
    const count = calls.length;
    const svc = setup();
    await expect(svc.resume(run.id)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_PERMISSION_DENIED' }));
    expect(calls).toHaveLength(count);
    const current = await start(svc);
    await waitUntil(svc, current.id, 'completed');
    const v2 = (await repository.getCheckpoint(current.id))!;
    v2.version = 2;
    v2.extraToolCalls = 1;
    v2.budget.limits.toolCalls = 3;
    v2.events.push({ ...v2.events[0], type: 'approved', code: 'BUDGET' });
    await expect(repository.saveCheckpoint(v2)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_CHECKPOINT_INVALID' }));
  });

  it('checks the public scope before a local-only decline, and refuses a forged budget shortfall', async () => {
    const svc = setup(failFirst);
    const { id } = await start(svc);
    await waitUntil(svc, id, 'waiting_approval');
    const original = (await repository.getCheckpoint(id))!;
    const forged = structuredClone(original);
    forged.summary.approval!.extraToolCalls = 2;
    await repository.saveCheckpoint(forged);
    await expect(svc.control(id, { action: 'approve' })).rejects.toThrow();
    const narrowed = structuredClone(original);
    narrowed.summary.plan!.request.allowedSources = ['market'];
    await repository.saveCheckpoint(narrowed);
    await expect(svc.control(id, { action: 'decline' })).rejects.toThrow();
    expect(calls).toEqual(tools);
    expect(await svc.listReports()).toEqual([]);
    await repository.saveCheckpoint(original);
    await svc.control(id, { action: 'decline' });
    await waitUntil(svc, id, 'partial');
  });
});
