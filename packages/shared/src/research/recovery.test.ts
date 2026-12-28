import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { ResearchRunSummary, ResearchSynthesizer } from '@finagent/core';
import { createCapabilityRegistry } from '../capabilities/index.ts';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { ResearchService, type ResearchServiceOptions } from './service.ts';
import { ResearchReportRepository } from './repository.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';
import { fakeCap } from './test-helpers.ts';
import type { ResearchRunResult } from './runner.ts';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'trail-recovery-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });
const local = new LocalResearchSynthesizer();
const unavailable: ResearchSynthesizer = { async synthesize() { throw new Error('provider disconnected'); } };
const repository = () => new ResearchReportRepository(new JsonFileStore(dir));
function service(overrides: Partial<ResearchServiceOptions> = {}) {
  let wake: () => void;
  const waitForProgress = () => new Promise<void>(resolve => { wake = resolve; });
  let next = waitForProgress();
  const svc = new ResearchService({
    registry: createCapabilityRegistry([fakeCap('company.profile'), fakeCap('research.news')]),
    synthesizer: local, repository: repository(), ...overrides,
    onProgress(run) {
      wake();
      next = waitForProgress();
      return overrides.onProgress?.(run);
    },
  });
  return Object.assign(svc, { nextProgress: () => next });
}
async function settled(svc: ReturnType<typeof service>, id: string) {
  // Subscribe before reading so a commit during getRun cannot be missed.
  // The test runner still bounds the wait if the worker stops making progress.
  for (;;) {
    const progress = svc.nextProgress();
    const run = await svc.getRun(id);
    if (run && ['interrupted', 'completed', 'partial', 'failed', 'cancelled'].includes(run.status)) return run;
    await progress;
  }
}
async function interrupted() {
  const svc = service({ synthesizer: unavailable });
  const run = await svc.start('NVDA.US');
  expect((await settled(svc, run.id)).status).toBe('interrupted');
  return run;
}

describe('durable research recovery', () => {
  it('emits committed progress once per change and isolates a failing observer', async () => {
    const events: ResearchRunSummary[] = [];
    const svc = service({
      onProgress(run) {
        events.push(structuredClone(run));
        run.completedCapabilities.push('observer-mutation');
        if (run.status === 'queued') throw new Error('closed window');
        return Promise.reject(new Error('renderer disconnected'));
      },
    });
    const run = await svc.start('NVDA.US');
    const terminal = await settled(svc, run.id);
    expect(events.map(e => [e.status, e.completedCapabilities.length])).toEqual([
      ['queued', 0], ['fetching', 0], ['fetching', 1], ['fetching', 2], ['synthesizing', 2], ['partial', 2],
    ]);
    expect(events.every(e => e.id === run.id && e.symbol === run.symbol)).toBe(true);
    expect(events.slice(0, -1).every(e => !e.reportId)).toBe(true);
    expect(events.at(-1)).toEqual(terminal);
    expect((await repository().getReport(terminal.reportId!))?.id).toBe(terminal.reportId!);
  });

  it('emits one cancellation and no report, including simultaneous cancel requests', async () => {
    const events: ResearchRunSummary[] = [];
    const svc = service({
      registry: createCapabilityRegistry([fakeCap('company.profile', 'slow')]),
      onProgress(run) { events.push(run); },
    });
    const run = await svc.start('NVDA.US');
    await Promise.all([svc.cancel(run.id), svc.cancel(run.id)]);
    expect(events.filter(e => e.status === 'cancelled')).toHaveLength(1);
    expect(events.at(-1)).toEqual(await svc.getRun(run.id));
    expect(events.at(-1)?.reportId).toBeUndefined();
    expect(events.at(-1)?.failedCapabilities).toEqual([]);
    expect(await svc.listReports()).toEqual([]);
  });

  it('does not report cancellation once publication has started', async () => {
    const events: ResearchRunSummary[] = [];
    let cancellation: Promise<string> | undefined;
    const svc = service({
      onProgress(run) { events.push(run); },
      onReport() {
        cancellation = svc.cancel(run.id).then(() => 'cancelled', error => error.code);
      },
    });
    const run = await svc.start('NVDA.US');
    const terminal = await settled(svc, run.id);
    expect(await cancellation).toBe('RESEARCH_RUN_FINISHED');
    expect(terminal.status).toBe('partial');
    expect(events.filter(e => e.finishedAt)).toEqual([terminal]);
    expect((await service().getRun(run.id))?.status).toBe('partial');
  });

  it('allows a retry after terminal progress even while telemetry is pending', async () => {
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const events: ResearchRunSummary[] = [];
    const svc = service({ onRunComplete: () => pending, onProgress(run) { events.push(run); } });
    const first = await svc.start('NVDA.US');
    await settled(svc, first.id);
    try {
      expect(events.at(-1)?.status).toBe('partial');
      const second = await svc.start(first.symbol);
      expect(second.id).not.toBe(first.id);
      await svc.cancel(second.id);
      expect(events.at(-1)?.status).toBe('cancelled');
    } finally { release(); }
  });

  it('exports the committed terminal result without letting telemetry failure interrupt it', async () => {
    const repo = repository();
    let observed: ResearchRunResult | undefined;
    let persistedStatus: string | undefined;
    let readableReportId: string | undefined;
    let finishHook!: () => void;
    const hookFinished = new Promise<void>((resolve) => { finishHook = resolve; });
    const svc = service({ repository: repo, onRunComplete: async (result) => {
      observed = result;
      try {
        persistedStatus = (await repo.getCheckpoint(result.summary.id))?.summary.status;
        readableReportId = (await repo.getReport(result.summary.reportId!))?.id;
      } finally { finishHook(); }
      throw new Error('telemetry offline');
    } });
    const run = await svc.start('NVDA.US');
    await hookFinished;
    expect(observed?.summary.status).toBe('partial');
    expect(persistedStatus).toBe('partial');
    expect(readableReportId).toBe(observed?.report?.id);
    expect(readableReportId).toBe('report-' + run.id);
    expect((await settled(svc, run.id)).status).toBe('partial');
    expect((await repo.getCheckpoint(run.id))?.summary.error).toBeUndefined();
  });

  it('resumes the same run without refetching evidence, including duplicate resume requests', async () => {
    const old = await interrupted();
    const before = (await repository().getCheckpoint(old.id))!;
    let calls = 0;
    const registry = createCapabilityRegistry(before.plan.filter((p) => p.available).map((p) => ({
      ...fakeCap(p.capabilityId),
      async execute() { throw new Error('completed evidence must not be fetched again'); },
    })));
    const svc = service({ registry, synthesizer: { async synthesize(input) { calls++; return local.synthesize(input); } } });
    expect((await svc.getRun(old.id))?.status).toBe('interrupted');
    const results = await Promise.all([svc.resume(old.id), svc.resume(old.id), svc.resume(old.id)]);
    expect(results.every((r) => r.id === old.id)).toBe(true);
    expect((await settled(svc, old.id)).status).toBe('partial');
    const after = (await repository().getCheckpoint(old.id))!;
    expect(after.outcomes).toEqual(before.outcomes);
    expect(after.retry.attempts).toEqual(before.retry.attempts);
    expect(after.retry.synthesisAttempts).toBe(2);
    expect(after.budget.usage.toolCalls).toBe(before.budget.usage.toolCalls);
    expect(after.summary.recoveryCount).toBe(1);
    expect(after.events.filter((e) => e.type === 'recovery')).toHaveLength(1);
    expect(after.events.every((e) => e.runId === old.id && e.parentRunId === old.id)).toBe(true);
    expect(calls).toBe(1);
    const report = (await svc.listReports('NVDA.US'))[0];
    expect(new Set(report.sections.map((s) => s.key)).size).toBe(report.sections.length);
    expect(new Set(report.capabilityRuns.map((r) => r.capabilityId)).size).toBe(report.capabilityRuns.length);
    const evidence = report.sections.flatMap((s) => s.evidence);
    expect(new Set(evidence.map((e) => e.runId + ':' + e.capabilityId)).size).toBe(evidence.length);
    await svc.resume(old.id);
    expect(calls).toBe(1);
    expect(await svc.listReports('NVDA.US')).toHaveLength(1);
  });

  it('commits the report before the terminal status and replays publication idempotently', async () => {
    const svc = service({ onReport() { throw new Error('crash after report write'); } });
    const run = await svc.start('NVDA.US');
    expect((await settled(svc, run.id)).status).toBe('interrupted');
    const cp = (await repository().getCheckpoint(run.id))!;
    expect(cp.phase).toBe('publishing');
    expect(cp.report).toBeDefined();
    const resumed = service({ synthesizer: unavailable });
    await resumed.resume(run.id);
    expect((await settled(resumed, run.id)).status).toBe('partial');
    expect(await resumed.getReport('report-' + run.id)).toEqual(cp.report);
    expect(await resumed.listReports('NVDA.US')).toHaveLength(1);
    expect((await repository().getCheckpoint(run.id))?.retry).toEqual(cp.retry);
  });

  it('discovers orphan checkpoints even if runs.json is missing or corrupt', async () => {
    const run = await interrupted();
    await writeFile(join(dir, 'research/runs.json'), 'broken');
    const restarted = service();
    expect((await restarted.listRuns()).find((r) => r.id === run.id)?.status).toBe('interrupted');
    await restarted.resume(run.id);
    expect((await settled(restarted, run.id)).status).toBe('partial');
  });

  it('repairs missing report and index projections from a completed checkpoint', async () => {
    const svc = service();
    const run = await svc.start('NVDA.US');
    const done = await settled(svc, run.id);
    const original = await svc.getReport(done.reportId!);
    await rm(join(dir, 'research/reports', done.reportId! + '.json'));
    await rm(join(dir, 'research/index.json'));
    const restarted = service({ synthesizer: unavailable });
    expect(await restarted.getReport(done.reportId!)).toEqual(original);
    expect(await restarted.listReports('NVDA.US')).toHaveLength(1);
    expect((await restarted.getRun(run.id))?.status).toBe('partial');
  });

  it('shows a disk failure without leaving an inactive worker in fetching state', async () => {
    class FailingRepository extends ResearchReportRepository {
      checkpointWrites = 0;
      override async saveCheckpoint(cp: Parameters<ResearchReportRepository['saveCheckpoint']>[0]) {
        if (++this.checkpointWrites > 1) throw new Error('disk full');
        return super.saveCheckpoint(cp);
      }
    }
    const svc = service({ repository: new FailingRepository(new JsonFileStore(dir)) });
    const run = await svc.start('NVDA.US');
    const failed = await settled(svc, run.id);
    expect(failed.status).toBe('failed');
    expect(failed.error).toContain('disk full');
    expect((await repository().getCheckpoint(run.id))?.summary.status).toBe('queued');
    const restarted = service();
    expect((await restarted.getRun(run.id))?.status).toBe('interrupted');
    await restarted.resume(run.id);
    expect((await settled(restarted, run.id)).status).toBe('partial');
  });

  for (const failure of ['truncated', 'checksum', 'version', 'duplicate evidence']) {
    it('fails safely and preserves a ' + failure + ' checkpoint', async () => {
      const run = await interrupted();
      const file = join(dir, 'research/checkpoints', run.id + '.json');
      const envelope = JSON.parse(await readFile(file, 'utf8'));
      if (failure === 'version' || failure === 'duplicate evidence') {
        const payload = JSON.parse(envelope.payload);
        if (failure === 'version') payload.version = 99;
        else payload.outcomes.push(payload.outcomes[0]);
        envelope.payload = JSON.stringify(payload);
        envelope.checksum = createHash('sha256').update(envelope.payload).digest('hex');
      }
      if (failure === 'checksum') envelope.checksum = 'wrong';
      const bad = failure === 'truncated' ? '{' : JSON.stringify(envelope);
      await writeFile(file, bad);
      const restarted = service();
      const summary = await restarted.getRun(run.id);
      expect(summary?.status).toBe('failed');
      expect(summary?.recoverable).toBe(false);
      expect(summary?.error).toBeTruthy();
      expect(await readFile(file, 'utf8')).toBe(bad);
      expect(await restarted.listReports()).toHaveLength(0);
      await restarted.discard(run.id);
      expect((await service().getRun(run.id))?.status).toBe('cancelled');
      expect(await readFile(file, 'utf8')).toBe(bad);
    });
  }

  it('reconciles legacy running summaries without pretending they can resume', async () => {
    await repository().saveRunSummary({
      id: 'legacy', symbol: 'NVDA.US', status: 'fetching', startedAt: 1,
      plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [],
    });
    const svc = service();
    expect((await svc.getRun('legacy'))?.status).toBe('interrupted');
    expect((await svc.getRun('legacy'))?.recoverable).toBe(false);
    expect(svc.resume('legacy')).rejects.toThrow('no checkpoint');
    await svc.discard('legacy');
  });

  it('rejects changed model/config identity and restarts under a new run id', async () => {
    const run = await interrupted();
    const svc = service({ getIdentity: async () => ({ provider: 'other', model: 'other', config: 'new' }) });
    expect(svc.resume(run.id)).rejects.toThrow('changed');
    const fresh = await svc.restart(run.id);
    expect(fresh.id).not.toBe(run.id);
    expect((await svc.getRun(run.id))?.status).toBe('cancelled');
    await settled(svc, fresh.id);
    expect((await repository().getCheckpoint(fresh.id))?.summary.recoveryCount).toBe(0);
  });

  it('persists cancelled runs and never resumes their remaining steps', async () => {
    const svc = service({ registry: createCapabilityRegistry([fakeCap('company.profile', 'slow')]) });
    const run = await svc.start('NVDA.US');
    await svc.cancel(run.id);
    const restarted = service();
    expect((await restarted.getRun(run.id))?.status).toBe('cancelled');
    expect((await restarted.resume(run.id)).status).toBe('cancelled');
    expect(await restarted.listReports()).toHaveLength(0);
  });

  it('preserves spent budget across recovery instead of resetting it', async () => {
    const svc = service({ synthesizer: unavailable, budgets: { defaults: { modelCalls: 1 } } });
    const run = await svc.start('NVDA.US');
    await settled(svc, run.id);
    const restarted = service();
    await restarted.resume(run.id);
    const failed = await settled(restarted, run.id);
    expect(failed.error).toContain('budget exhausted');
    expect((await repository().getCheckpoint(run.id))?.budget.usage.modelCalls).toBe(1);
    expect(await restarted.listReports()).toHaveLength(0);
  });

  it('refuses side-effecting capabilities before dispatch', async () => {
    let called = false;
    const svc = service({ registry: createCapabilityRegistry([{
      ...fakeCap('company.profile'), riskLevel: 'write',
      async execute() { called = true; throw new Error('must not run'); },
    }]) });
    const run = await svc.start('NVDA.US');
    expect((await settled(svc, run.id)).error).toContain('read-only');
    expect(called).toBe(false);
  });
});

it('reserves work on disk before dispatch, reuses failed reads and requires local-only closure of a lost remote stream', async () => {
  const repo = repository();
  const identity = { provider: 'remote', model: 'recording', config: 'routing-hash' };
  let id = '';
  let remoteCalls = 0;
  const snapshots: string[] = [];
  const reads: Array<[string, boolean, number]> = [];
  const save = repo.saveCheckpoint.bind(repo);
  repo.saveCheckpoint = async cp => {
    await save(cp);
    snapshots.push(cp.summary.status);
    id = cp.summary.id;
  };
  const registry = createCapabilityRegistry(['company.profile', 'research.news'].map(key => {
    const cap = fakeCap(key, key === 'company.profile' ? 'fail' : 'success');
    return { ...cap, async execute(...args: Parameters<typeof cap.execute>) {
      const saved = (await repo.getCheckpoint(id))!;
      reads.push([key, saved.inFlight.includes(key), saved.retry.attempts[key]]);
      return cap.execute(...args);
    } };
  }));
  const opts = {
    repository: repo, registry, getIdentity: async () => identity,
    synthesizer: { async synthesize(input) {
      remoteCalls++;
      await input.recovery!.onAgentRun('agent-one', 'session-one');
      throw Error('stream ended without a receipt');
    } },
  } satisfies Partial<ResearchServiceOptions>;
  const svc = service(opts);
  const run = await svc.start('600276.SH', undefined, 'zh-CN');
  expect((await settled(svc, run.id)).status).toBe('interrupted');
  const before = (await repo.getCheckpoint(run.id))!;
  expect(before.identity).toEqual(identity);
  expect(before.summary.locale).toBe('zh-CN');
  expect(before.plan.find(p => p.capabilityId === 'company.profile')?.input).toMatchObject({ symbol: '600276.SH' });
  expect(before.budget.usage.modelCalls).toBe(1);
  expect(before.budget.usage.toolCalls).toBe(2);
  expect(before.retry.synthesisAttempts).toBe(1);
  expect(before.events).toContainEqual(expect.objectContaining({ agentRunId: 'agent-one', sessionId: 'session-one' }));
  expect(before.outcomes.some(o => o.record.status === 'failed')).toBe(true);
  expect(reads.sort()).toEqual([['company.profile', true, 1], ['research.news', true, 1]]);
  const restored = service(opts);
  const waiting = await restored.resume(run.id);
  expect(waiting).toMatchObject({ status: 'waiting_approval', approval: { kind: 'uncertain', model: true } });
  await expect(restored.control(run.id, { action: 'approve' })).rejects.toThrow();
  expect((await restored.resume(run.id)).status).toBe('waiting_approval');
  const resumed = await restored.control(run.id, { action: 'decline' });
  expect(resumed).toMatchObject({ id: run.id, status: 'recovering' });
  expect((await settled(restored, run.id)).status).toBe('partial');
  const after = (await repo.getCheckpoint(run.id))!;
  expect(after.localOnly).toBe(true);
  expect(after.outcomes).toEqual(before.outcomes);
  expect(after.retry).toEqual(before.retry);
  expect(after.budget.usage.modelCalls).toBe(1);
  expect(after.budget.usage.toolCalls).toBe(2);
  expect(remoteCalls).toBe(1);
  expect(reads).toHaveLength(2);
  expect(after.report?.id).toBe('report-' + run.id);
  expect(await restored.listReports()).toHaveLength(1);
  expect(snapshots.filter((s, i) => i === 0 || snapshots[i - 1] !== s)).toEqual([
    'queued', 'fetching', 'synthesizing', 'interrupted', 'waiting_approval', 'recovering',
    'fetching', 'synthesizing', 'partial',
  ]);
});

it('blocks provider, model and config drift between fetching and synthesis without spending a model call', async () => {
  const original = { provider: 'injected', model: 'm', config: 'hash' };
  for (const key of ['provider', 'model', 'config']) {
    let current = original;
    let calls = 0;
    const cap = fakeCap('company.profile');
    const svc = service({
      getIdentity: async () => current,
      registry: createCapabilityRegistry([{ ...cap, async execute(...args: Parameters<typeof cap.execute>) {
        current = { ...original, [key]: 'changed' };
        return cap.execute(...args);
      } }]),
      synthesizer: { async synthesize(input) { calls++; return local.synthesize(input); } },
    });
    const run = await svc.start('600519.SH');
    expect((await settled(svc, run.id)).status).toBe('interrupted');
    const cp = (await repository().getCheckpoint(run.id))!;
    expect(cp.budget.usage.modelCalls).toBe(0);
    expect(calls).toBe(0);
    await expect(svc.resume(run.id)).rejects.toThrow('changed');
    current = original;
    await svc.resume(run.id);
    expect((await settled(svc, run.id)).status).toBe('partial');
    expect(calls).toBe(1);
  }
});

it('only publishes intact checkpoint envelopes and preserves unrelated staging files', async () => {
  const run = await interrupted();
  const repo = repository();
  const saved = (await repo.getCheckpoint(run.id))!;
  const folder = join(dir, 'research/checkpoints');
  const file = join(folder, run.id + '.json');
  const other = run.id + '.json.abandoned.tmp';
  await writeFile(join(folder, other), '{');
  const invalid = structuredClone(saved);
  invalid.events[0].parentRunId = 'other';
  await expect(repo.saveCheckpoint(invalid)).rejects.toThrow('inconsistent');
  expect(await repo.getCheckpoint(run.id)).toEqual(saved);
  const writers = Array.from({ length: 8 }, (_, i) => {
    const copy = structuredClone(saved);
    copy.summary.error = 'diagnostic-' + i;
    return repository().saveCheckpoint(copy);
  });
  const reads = Array.from({ length: 30 }, async () => {
    const raw = JSON.parse(await readFile(file, 'utf8'));
    expect(raw.checksum).toBe(createHash('sha256').update(raw.payload).digest('hex'));
    expect(JSON.parse(raw.payload).outcomes).toEqual(saved.outcomes);
  });
  await Promise.all([...writers, ...reads]);
  expect((await repo.getCheckpoint(run.id))!.summary.error).toMatch(/^diagnostic-[0-7]$/);
  expect(await repo.listCheckpointIds()).toEqual([run.id]);
  expect((await readdir(folder)).sort()).toEqual([run.id + '.json', other]);
  expect(await readFile(join(folder, other), 'utf8')).toBe('{');
});

it('charges only active wall time across a long offline interval', async () => {
  let now = 1_700_000_000_000;
  const first = service({ now: () => now, synthesizer: { async synthesize() {
    now += 720;
    throw new Error('offline');
  } } });
  const run = await first.start('600276.SH');
  expect((await settled(first, run.id)).status).toBe('interrupted');
  expect((await repository().getCheckpoint(run.id))!.budget.usage.wallClockMs).toBe(720);
  now += 86400_000;
  const restored = service({ now: () => now, synthesizer: { async synthesize(input) {
    now += 280;
    return local.synthesize(input);
  } } });
  await restored.resume(run.id);
  expect((await settled(restored, run.id)).status).toBe('partial');
  expect((await repository().getCheckpoint(run.id))!.budget.usage.wallClockMs).toBe(1000);
});
