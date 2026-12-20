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

const request: ResearchRequestV1 = {
  version: 1, symbol: '600519.SH', question: '股价与估值能否说明需求走弱？', timeZone: 'Asia/Shanghai',
  mode: 'debate', allowedSources: ['company', 'market'], strategyId: 'comprehensive', model: 'local',
  options: { tools: ['market.quote', 'company.valuation'], followUp: true, maxMinutes: 5 },
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 2, modelCalls: 1 },
};
const remote: ResearchRequestV1 = {
  ...request, options: { ...request.options, roles: { market: 'configured', company: 'configured', report: 'configured' } },
  permissions: { ...request.permissions, externalModel: true, personalNotes: true },
  budget: { toolCalls: 2, modelCalls: 4 },
};

let root: string;
let repository: ResearchReportRepository;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'trail-roles-'));
  repository = new ResearchReportRepository(new JsonFileStore(root));
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

const identity = { provider: 'test-only', model: 'reviewer', config: 'route-fingerprint' };
const note = '本机私有笔记标记123';
function setup(options: Partial<ResearchServiceOptions> = {}) {
  const calls: string[] = [];
  const prompts = new Map<string, string>();
  const registry = createCapabilityRegistry(['market.quote', 'company.valuation', 'company.financials', 'portfolio.positions']
    .map(id => ({ ...fakeCap(id), async execute() {
      calls.push(id);
      const data = id === 'market.quote' ? { lastPrice: 1200.15, change: -1 } : { pe: 22.22 };
      return { data: { ...data, symbol: request.symbol, timestamp: 1700000000, extra: 'unexpected metadata' },
        provenance: { provider: 'test', fetchedAt: 1700000000000, stale: false }, summary: 'raw provider prose' };
    } })));
  const svc = new ResearchService({
    registry, repository, synthesizer: { async synthesize() { throw new Error('Unexpected generic synthesis'); } },
    getRoleModel: async () => identity,
    confirmAccess: async () => true,
    readNotes: async symbol => { calls.push('notes:' + symbol); return [note]; },
    runRole: async (role, _model, prompt) => { prompts.set(role, prompt); return 'draft-' + role; },
    ...options,
  });
  return { svc, calls, prompts };
}

async function settle(svc: ResearchService, id: string) {
  for (let i = 0; i < 400; i++) {
    const run = await svc.getRun(id);
    if (run && !['queued', 'fetching', 'synthesizing', 'recovering'].includes(run.status)) return run;
    await Bun.sleep(5);
  }
  throw new Error('Run did not settle');
}

describe('editable research plan and read-only role boundaries', () => {
  it('executes exactly the selected tools, resets to the preset and locks edits to a new preview', async () => {
    const { svc, calls } = setup();
    const preview = await svc.preview(request);
    expect(preview.availableTools).toContain('company.financials');
    expect(preview.availableTools).not.toContain('portfolio.positions');
    expect(preview.capabilityIds).toEqual(request.options!.tools!);
    const reset = await svc.preview({ ...request, options: {}, budget: { toolCalls: 16, modelCalls: 1 } });
    expect(reset.capabilityIds).toEqual(preview.availableTools!);
    await expect(svc.startRequest(request, reset.id)).rejects.toThrow();
    const run = await svc.startRequest(request, preview.id);
    expect((await settle(svc, run.id)).status).toBe('completed');
    expect(calls).toEqual(preview.capabilityIds);
    const cp = await repository.getCheckpoint(run.id);
    expect(cp?.budget.limits.wallClockMs).toBe(300000);
    expect(cp?.report?.plan).toEqual(preview);
  });

  it('fails closed on tool, role, budget and permission escalation or unavailable configured model', async () => {
    const { svc, calls, prompts } = setup();
    for (const options of [
      { tools: [] }, { tools: ['portfolio.positions'] }, { tools: ['research.news'] },
      { tools: ['market.quote', 'market.quote'] }, { tools: ['market.quote'], roles: { trader: 'configured' } },
      { tools: ['market.quote'], maxMinutes: 0 }, { tools: ['market.quote'], maxMinutes: 61 },
      { ...remote.options, roles: { report: 'configured' } },
    ]) await expect(svc.preview({ ...request, options })).rejects.toThrow();
    await expect(svc.preview({ ...remote, permissions: request.permissions })).rejects.toThrow();
    await expect(svc.preview({ ...remote, budget: request.budget })).rejects.toThrow();
    await expect(svc.preview({ ...request, permissions: remote.permissions })).rejects.toThrow();
    await expect(svc.preview({ ...remote, options: { ...remote.options, tools: ['company.valuation'] } })).rejects.toThrow();
    const offline = setup({ getRoleModel: async () => undefined });
    await expect(offline.svc.preview(remote)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_MODEL_UNAVAILABLE' }));
    expect(calls).toEqual([]);
    expect(prompts.size).toBe(0);
  });

  it('isolates public materials per role, binds the configured route and never persists or sends local notes', async () => {
    const { svc, calls, prompts } = setup();
    const plan = await svc.preview(remote);
    expect(plan.externalModel).toEqual({ provider: identity.provider, model: identity.model });
    expect(calls).toEqual([]);
    expect(prompts.size).toBe(0);
    const started = await svc.startRequest(remote, plan.id, 'zh-CN');
    const done = await settle(svc, started.id);
    expect(done.status).toBe('completed');
    expect(calls).toEqual([...plan.capabilityIds, 'notes:' + request.symbol]);
    expect(prompts.size).toBe(3);
    expect(prompts.get('market')).toContain('1200.15');
    expect(prompts.get('market')).toContain('prefix: ["market.quote"');
    expect(prompts.get('market')).not.toContain('company.valuation');
    expect(prompts.get('market')).not.toContain('22.22');
    expect(prompts.get('company')).toContain('22.22');
    expect(prompts.get('company')).not.toContain('1200.15');
    expect(prompts.get('report')).toContain('22.22');
    expect(prompts.get('report')).toContain('1200.15');
    for (const prompt of prompts.values()) {
      expect(prompt).toContain(request.question);
      for (const secret of [note, 'draft-', 'unexpected metadata', 'raw provider prose', identity.config]) {
        expect(prompt).not.toContain(secret);
      }
    }
    const report = (await svc.getReport(done.reportId!))!;
    expect(report.usage).toEqual(remote.budget);
    expect(report.plan).toEqual(plan);
    expect(report.summary).toContain('笔记');
    expect(JSON.stringify(await repository.getCheckpoint(started.id))).not.toContain(note);
    expect(reportToMarkdown(report)).not.toContain(note);
    await expect(svc.startRequest(remote, plan.id)).rejects.toThrow();
  });

  it('rejects revoked permission and model changes before dispatch', async () => {
    let route = identity.config;
    const { svc, calls } = setup({ getRoleModel: async () => ({ ...identity, config: route }) });
    const plan = await svc.preview(remote);
    await svc.preview(request);
    await expect(svc.startRequest(remote, plan.id)).rejects.toThrow();
    const next = await svc.preview(remote);
    route = 'changed';
    await expect(svc.startRequest(remote, next.id)).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it('requires native confirmation and fresh, unexpired consent even if a sensitive plan id is known', async () => {
    let now = Date.UTC(2026, 10, 3);
    let confirms = 0;
    const { svc, calls, prompts } = setup({
      now: () => now, confirmAccess: async () => { confirms++; return false; },
    });
    const first = await svc.preview(remote);
    now += 300_000;
    await expect(svc.startRequest(remote, first.id)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_PERMISSION_DENIED' }));
    expect(confirms).toBe(0);
    const second = await svc.preview(remote);
    await expect(svc.startRequest(remote, second.id)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_PERMISSION_DENIED' }));
    expect(confirms).toBe(1);
    await expect(svc.startRequest(remote, second.id)).rejects.toThrow();
    expect(confirms).toBe(1);
    expect(calls).toEqual([]);
    expect(prompts.size).toBe(0);
    const missing = setup({ confirmAccess: undefined });
    await expect(missing.svc.startRequest(remote, (await missing.svc.preview(remote)).id)).rejects.toThrow();
    expect(missing.calls).toEqual([]);
  });

  it('invalidates an asynchronous confirmation when notes or outbound access are revoked', async () => {
    let approve!: (value: boolean) => void;
    let confirms = 0;
    const { svc, calls } = setup({ confirmAccess: async () => {
      if (++confirms > 1) return false;
      return new Promise(resolve => { approve = resolve; });
    } });
    const preview = await svc.preview(remote);
    const pending = svc.startRequest(remote, preview.id);
    for (let i = 0; i < 100 && !approve; i++) await Bun.sleep(5);
    await svc.preview(request);
    approve(true);
    await expect(pending).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_PERMISSION_DENIED' }));
    expect(calls).toEqual([]);
    const latest = await svc.preview(remote);
    await expect(svc.preview({ ...remote, permissions: request.permissions })).rejects.toThrow();
    await expect(svc.startRequest(remote, latest.id)).rejects.toThrow();
    expect(confirms).toBe(1);
  });

  it('rejects notes at a strict cutoff, and admits no later public data into the model request', async () => {
    const { svc, calls, prompts } = setup();
    const cutoff = '2023-01-01T01:00';
    await expect(svc.preview({ ...remote, cutoff })).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_PERMISSION_DENIED' }));
    const plan = await svc.preview({ ...remote, cutoff, permissions: { ...remote.permissions, personalNotes: false } });
    const run = await svc.startRequest(plan.request, plan.id);
    const done = await settle(svc, run.id);
    expect(done.status).toBe('failed');
    expect(prompts.size).toBe(0);
    expect(calls).toEqual(plan.capabilityIds);
    const report = (await svc.getReport(done.reportId!))!;
    expect(report.followUpTools).toEqual(plan.capabilityIds);
    expect(report.usage).toEqual({ toolCalls: 2, modelCalls: 1 });
    expect(JSON.stringify(report)).not.toContain('1200.15');
    const noFollowUp = await svc.preview({ ...request, cutoff, options: { ...request.options, followUp: false } });
    const again = await svc.startRequest(noFollowUp.request, noFollowUp.id);
    const second = await settle(svc, again.id);
    expect((await svc.getReport(second.reportId!))?.followUpTools).toBeUndefined();
  });

  it('stops uncooperative role adapters on active revocation and never starts a subsequent role or notes read', async () => {
    let observed: AbortSignal | undefined;
    const invoked: string[] = [];
    const { svc, calls } = setup({ runRole: async (role, _identity, _prompt, signal) => {
      invoked.push(role);
      observed = signal;
      return new Promise(() => {});
    } });
    const plan = await svc.preview(remote);
    const run = await svc.startRequest(remote, plan.id);
    for (let i = 0; i < 200 && !observed; i++) await Bun.sleep(5);
    expect(observed?.aborted).toBe(false);
    await svc.preview(request);
    const done = await settle(svc, run.id);
    expect(done.status).toBe('cancelled');
    expect(observed?.aborted).toBe(true);
    expect(invoked).toEqual(['market']);
    expect(calls).toEqual(plan.capabilityIds);
    expect(await svc.listReports()).toEqual([]);
  });

  it('enforces the wall-clock limit across a model call, including injected clocks and host ceilings', async () => {
    let now = Date.UTC(2026, 10, 3);
    const invoked: string[] = [];
    const { svc, calls } = setup({ now: () => now, runRole: async role => {
      invoked.push(role);
      now += 300_000;
      return 'should never reach a report';
    } });
    const plan = await svc.preview(remote);
    const run = await svc.startRequest(remote, plan.id);
    const done = await settle(svc, run.id);
    expect(done.status).toBe('failed');
    expect(done.error).toContain('wallClockMs');
    expect(calls).toEqual(plan.capabilityIds);
    expect(invoked).toEqual(['market']);
    expect(await svc.listReports()).toEqual([]);
    const limited = setup({ budgets: { ceiling: { wallClockMs: 60_000 } } });
    await expect(limited.svc.preview(remote)).rejects.toThrow(expect.objectContaining({ code: 'RESEARCH_BUDGET_EXHAUSTED' }));
  });

  it('pins only selected routes and accepts assessments only for a citation in the role scope', async () => {
    let route = identity;
    const { svc } = setup({
      getRoleModel: async () => route,
      runRole: async role => JSON.stringify({ focus: 'market.quote', assessment: 'challenges', untrusted: 'mock-output-' + role }),
    });
    const initial = await svc.preview(request);
    expect(initial.availableModel?.model).toBe(identity.model);
    expect(initial.externalModel).toBeUndefined();
    route = { ...route, model: 'changed' };
    expect((await svc.preview(request)).id).toBe(initial.id);
    const plan = await svc.preview(remote);
    const run = await svc.startRequest(remote, plan.id, 'zh-CN');
    const report = await svc.getReport((await settle(svc, run.id)).reportId!);
    expect(report?.summary).toContain('公开行情 · market.quote · 存在反证');
    expect(report?.summary).toContain('财务分析 · 模型未提供有效引用');
    expect(JSON.stringify(report)).not.toContain('mock-output-');
  });

  it('does not repeat ambiguous billable calls or persist adapter errors with private details', async () => {
    let invoked = 0;
    const { svc } = setup({ runRole: async () => {
      invoked++;
      throw new Error('provider failure ' + note);
    } });
    const plan = await svc.preview(remote);
    const run = await svc.startRequest(remote, plan.id);
    expect((await settle(svc, run.id)).status).toBe('interrupted');
    expect(JSON.stringify(await repository.getCheckpoint(run.id))).not.toContain(note);
    const afterRestart = setup();
    const held = await afterRestart.svc.resume(run.id);
    expect(held.status).toBe('waiting_approval');
    expect(held.approval).toEqual({ kind: 'uncertain', model: true });
    await expect(afterRestart.svc.control(run.id, { action: 'approve' })).rejects.toThrow();
    await afterRestart.svc.preview(remote);
    await afterRestart.svc.resume(run.id);
    expect((await settle(afterRestart.svc, run.id)).status).toBe('waiting_approval');
    await afterRestart.svc.control(run.id, { action: 'decline' });
    const local = await settle(afterRestart.svc, run.id);
    expect(local.status).toBe('partial');
    expect(local.usage?.modelCalls).toBe(2);
    expect((await afterRestart.svc.getReport(local.reportId!))?.materials).toHaveLength(2);
    expect(invoked).toBe(1);
    expect(afterRestart.prompts.size).toBe(0);
    expect(afterRestart.calls).toEqual([]);
  });

  it('keeps notes local with no configured model or generic agent and redacts note adapter errors', async () => {
    let fail = false;
    const { svc } = setup({ getRoleModel: undefined, runRole: undefined, readNotes: async () => {
      if (fail) throw new Error('file failure ' + note);
      return [note, '股价走势'];
    } });
    const input = { ...request, permissions: { ...request.permissions, personalNotes: true } };
    const plan = await svc.preview(input);
    expect(plan.notesAvailable).toBe(true);
    expect(plan.availableModel).toBeUndefined();
    const started = await svc.startRequest(input, plan.id, 'zh-CN');
    const saved = await svc.getReport((await settle(svc, started.id)).reportId!);
    expect(saved?.summary).toContain('笔记 2 条，其中 1 条');
    expect(JSON.stringify(saved)).not.toContain(note);
    fail = true;
    const retry = await svc.startRequest(input, (await svc.preview(input)).id, 'zh-CN');
    expect((await settle(svc, retry.id)).status).toBe('interrupted');
    expect(JSON.stringify(await repository.getCheckpoint(retry.id))).not.toContain(note);
  });

  it('keeps Tushare filing trends local and preserves the original company and report prompt order', async () => {
    const income = ['TotalRevenue', 'OperatingRevenue', 'OperatingIncome', 'TotalProfit', 'NetProfit', 'NetProfitToParent'];
    const balance = ['TotalAssets', 'TotalLiability', 'TotalEquity', 'EquityToParent', 'MonetaryFunds'];
    const statement = (fields: string[]) => ({ indicators: [{ currency: 'CNY', accounts: fields.map(field => ({
      field, name: field, values: [{ fpEnd: 1703980800, announcedAt: 1711929600, value: 100 }],
    })) }] });
    for (const sparse of [false, true]) {
      const registry = createCapabilityRegistry([{
        ...fakeCap('company.financials'), async execute() {
          const statements = {
            IS: statement(sparse ? [] : income), BS: statement([...balance, 'ContractLiabilities']),
            CF: statement(['NetOperateCashFlow', 'CashReceivedFromSales']),
          };
          return { data: { symbol: request.symbol, source: 'tushare', statements },
            provenance: { provider: 'tushare', fetchedAt: 1714521600000, stale: false } };
        },
      }]);
      const { svc, prompts } = setup({ registry });
      const plan = await svc.preview({ ...request, question: '渠道回款如何？', cutoff: sparse ? '2024-04-30T16:00' : undefined,
        options: { tools: ['company.financials'], roles: { company: 'configured', report: 'configured' } },
        budget: { toolCalls: 1, modelCalls: 3 }, permissions: { ...request.permissions, externalModel: true } });
      const run = await svc.startRequest(plan.request, plan.id, 'zh-CN');
      expect((await settle(svc, run.id)).status).toBe('completed');
      const checkpoint = await repository.getCheckpoint(run.id);
      expect(checkpoint?.report?.summary).toContain('合同负债 0.00 亿元');
      expect(JSON.stringify(checkpoint?.outcomes)).toContain('CashReceivedFromSales');
      for (const role of ['company', 'report']) {
        const { facts } = JSON.parse(prompts.get(role)!.split('\n').at(-1)!);
        expect(facts['company.financials'].map(({ field }: { field: string }) => field))
          .toEqual([...(sparse ? [] : income), ...balance, 'NetOperateCashFlow']);
      }
    }
  });

  it('projects only symbol-matched news and events into the research role', async () => {
    const registry = createCapabilityRegistry(['research.news', 'research.events'].map(id => ({
      ...fakeCap(id), async execute() {
        const data = id === 'research.news'
          ? [{ title: '季度公告', timestamp: 1700000000, symbols: [request.symbol], summary: 'omitted body' },
            { title: 'other listing', timestamp: 1700000001, symbols: ['300750.SZ'] }]
          : [{ date: 1700000000, symbol: request.symbol, type: 'report', extra: 'omitted metadata' }];
        return { data, provenance: { provider: 'test', fetchedAt: 1700000000000, stale: false } };
      },
    })));
    const { svc, prompts } = setup({ registry });
    const plan = await svc.preview({ ...request, allowedSources: ['research'],
      options: { tools: ['research.news', 'research.events'], roles: { research: 'configured' } },
      budget: { toolCalls: 2, modelCalls: 2 }, permissions: { ...request.permissions, externalModel: true } });
    const run = await svc.startRequest(plan.request, plan.id);
    expect((await settle(svc, run.id)).status).toBe('completed');
    expect(prompts.get('research')).toContain('季度公告');
    expect(prompts.get('research')).toContain('research.events');
    expect(prompts.get('research')).not.toContain('other listing');
    expect(prompts.get('research')).not.toContain('omitted');
  });

  it('uses a real deadline to release a hung adapter even when the injected clock stays still', async () => {
    const { svc } = setup({ now: () => Date.UTC(2026, 10, 3), budgets: { ceiling: { wallClockMs: 500 } },
      runRole: () => new Promise(() => {}) });
    const input = { ...remote, options: { ...remote.options, maxMinutes: undefined } };
    const plan = await svc.preview(input);
    const run = await svc.startRequest(input, plan.id);
    const done = await settle(svc, run.id);
    expect(done.status).toBe('failed');
    expect(done.error).toContain('wallClockMs');
    expect(done.recoverable).toBe(false);
    expect(await svc.listReports()).toEqual([]);
  });
});
