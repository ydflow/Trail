import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ResearchRequestV1 } from '@finagent/core';
import { createCapabilityRegistry } from '../capabilities/index.ts';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { ResearchService, type ResearchServiceOptions } from './service.ts';
import { ResearchReportRepository } from './repository.ts';
import { reportToMarkdown } from '../export/markdown.ts';
import { fakeCap } from './test-helpers.ts';

let root: string;
let repository: ResearchReportRepository;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'trail-plan-'));
  repository = new ResearchReportRepository(new JsonFileStore(root));
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

const request: ResearchRequestV1 = {
  version: 1, symbol: '600519.SH', question: '分红如何？', timeZone: 'Asia/Shanghai',
  mode: 'standard', allowedSources: ['company'], strategyId: 'value', model: 'local',
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 4, modelCalls: 1 },
};
const ids = ['company.profile', 'company.financials', 'company.valuation', 'company.dividends'];

function service(calls: string[], options: Partial<ResearchServiceOptions> = {}) {
  const registry = createCapabilityRegistry([...ids, 'portfolio.positions'].map(id => {
    const cap = fakeCap(id);
    return { ...cap, execute: async (...args: Parameters<typeof cap.execute>) => {
      calls.push(id);
      return cap.execute(...args);
    } };
  }));
  return new ResearchService({
    registry, repository,
    synthesizer: { async synthesize() { calls.push('external'); throw new Error('unexpected external model'); } },
    onRunComplete() { calls.push('export'); },
    ...options,
  });
}

async function settle(svc: ResearchService, id: string) {
  for (let i = 0; i < 400; i++) {
    const run = await svc.getRun(id);
    if (run && !['queued', 'fetching', 'synthesizing', 'recovering'].includes(run.status)) return run;
    await Bun.sleep(5);
  }
  throw new Error('Run did not settle');
}

describe('versioned research requests', () => {
  it('binds priority, exact tool budget, model, materials, report and checkpoint, with no private or remote calls', async () => {
    const calls: string[] = [];
    const svc = service(calls);
    for (const [question, priority] of [['分红如何？', 'company.dividends'], ['估值如何？', 'company.valuation']]) {
      calls.length = 0;
      const input = { ...request, question };
      const preview = await svc.preview(input);
      const run = await svc.startRequest(input, preview.id);
      const done = await settle(svc, run.id);
      expect(done.status).toBe('completed');
      expect(done.plan).toEqual(preview);
      expect(calls).toEqual(preview.capabilityIds);
      expect(calls[0]).toBe(priority);
      const report = await svc.getReport(done.reportId!);
      expect(report?.plan).toEqual(preview);
      expect(report?.usage).toEqual({ toolCalls: 4, modelCalls: 1 });
      expect(report?.materials).toHaveLength(4);
      expect(report?.sections[0].key).toBe(priority);
      expect((await repository.getCheckpoint(run.id))?.summary.plan).toEqual(preview);
    }
  });

  it('excludes demo fallback from current research and exports no invented confidence or private question', async () => {
    const registry = createCapabilityRegistry([{
      ...fakeCap('market.quote'),
      async execute() {
        return { data: { symbol: request.symbol, lastPrice: 99999 }, summary: 'demo only',
          provenance: { provider: 'demo', stale: false, fetchedAt: Date.now() } };
      },
    }]);
    const svc = service([], { registry });
    const plan = await svc.preview({ ...request, strategyId: 'comprehensive', allowedSources: ['market'],
      mode: 'quick', question: '股价是多少？' });
    const started = await svc.startRequest(plan.request, plan.id);
    const done = await settle(svc, started.id);
    const report = (await svc.getReport(done.reportId!))!;
    expect(report.runStatus).toBe('failed');
    expect(report.capabilityRuns[0].error).toBe('RESEARCH_DEMO_EXCLUDED');
    expect(report.materials).toEqual([]);
    const markdown = reportToMarkdown(report);
    expect(markdown).toContain('LOCAL FACTS');
    expect(markdown).not.toContain('Confidence:');
    expect(markdown).not.toContain(plan.request.question);
    expect(markdown).not.toContain('demo only');
  });

  it('discards data fetched across a change in source routing before saving any materials', async () => {
    let routing = 'original';
    const quote = fakeCap('market.quote');
    const registry = createCapabilityRegistry([{
      ...quote, async execute(...args: Parameters<typeof quote.execute>) {
        const result = await quote.execute(...args);
        routing = 'changed';
        return result;
      },
    }]);
    const svc = service([], { registry, getSourceConfig: async () => routing });
    const plan = await svc.preview({ ...request, strategyId: 'comprehensive', allowedSources: ['market'],
      mode: 'quick', question: '股价是多少？' });
    const run = await svc.startRequest(plan.request, plan.id);
    expect((await settle(svc, run.id)).status).toBe('interrupted');
    const saved = (await repository.getCheckpoint(run.id))!;
    expect(saved.materials).toEqual([]);
    expect(saved.outcomes).toEqual([]);
    expect(saved.budget.usage.toolCalls).toBe(1);
    await expect(svc.resume(run.id)).rejects.toThrow();
  });

  it('rejects a missing plan, a retargeted tool or replaced material even before writing a checkpoint', async () => {
    const svc = service([]);
    const plan = await svc.preview(request);
    const run = await svc.startRequest(request, plan.id);
    await settle(svc, run.id);
    const cp = (await repository.getCheckpoint(run.id))!;
    const missing = structuredClone(cp);
    delete missing.summary.plan;
    delete missing.report?.plan;
    await expect(repository.saveCheckpoint(missing)).rejects.toThrow();
    const retargeted = structuredClone(cp);
    retargeted.plan[0].input = { symbol: '300750.SZ' };
    await expect(repository.saveCheckpoint(retargeted)).rejects.toThrow();
    cp.outcomes[0].result!.data = { symbol: '300750.SZ', hidden: true };
    await expect(repository.saveCheckpoint(cp)).rejects.toThrow();
  });

  it('rejects a stale preview, permission escalation and system ceiling before dispatch', async () => {
    const calls: string[] = [];
    const svc = service(calls);
    const plan = await svc.preview(request);
    await expect(svc.startRequest({ ...request, question: '变更问题' }, plan.id)).rejects.toThrow();
    await expect(svc.startRequest({ ...request, permissions: { ...request.permissions, personalNotes: true } }, plan.id)).rejects.toThrow();
    await expect(service(calls, { budgets: { ceiling: { toolCalls: 2 } } }).preview(request)).rejects.toThrow();
    expect(calls).toEqual([]);
    expect(await svc.listRuns()).toEqual([]);
  });

  it('recovers saved inputs without refetch, rejects changed source policy and restarts under a new id', async () => {
    const calls: string[] = [];
    const svc = service(calls, { onReport() { throw new Error('publication interrupted'); } });
    const plan = await svc.preview(request);
    const run = await svc.startRequest(request, plan.id);
    expect((await settle(svc, run.id)).status).toBe('interrupted');
    const changed = service(calls, { getSourceConfig: async () => 'other-routing' });
    await expect(changed.resume(run.id)).rejects.toThrow();
    await expect(changed.restart(run.id)).rejects.toThrow();
    expect((await changed.getRun(run.id))?.status).toBe('interrupted');
    const restored = service(calls);
    await restored.resume(run.id);
    const done = await settle(restored, run.id);
    expect(done.status).toBe('completed');
    expect(done.plan).toEqual(plan);
    expect(calls).toHaveLength(4);
    const fresh = await restored.startRequest(request, plan.id);
    await restored.cancel(fresh.id);
    const restarted = await restored.restart(fresh.id);
    expect(restarted.id).not.toBe(fresh.id);
    expect((await settle(restored, restarted.id)).plan).toEqual(plan);
    expect((await restored.getRun(fresh.id))?.status).toBe('cancelled');
  });
});
