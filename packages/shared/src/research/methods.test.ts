import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { matchMethod, type MethodRecipe, type ResearchReport, type ResearchRequestV1 } from '@finagent/core';
import { createCapabilityRegistry } from '../capabilities/index.ts';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { MethodLibrary } from './methods.ts';
import { ResearchReportRepository } from './repository.ts';
import { ResearchService } from './service.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';
import { fakeCap } from './test-helpers.ts';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'trail-methods-')); });
afterEach(async () => { await rm(dir, { force: true, recursive: true }); });

const recipe: MethodRecipe = { trigger: 'channel', target: 'settlement', skip: 'numeric', counter: 'timing' };
const request: ResearchRequestV1 = {
  version: 1, mode: 'quick', model: 'local', strategyId: 'value', timeZone: 'Asia/Shanghai',
  question: '消费品动销走弱是否说明终端需求下滑？', symbol: '000858.SZ',
  allowedSources: ['company'], options: { decision: 'multi', probe: true },
  filingRefs: [{ documentId: '00000000-0000-4000-8000-000000000001', segmentId: 'p1-s1' }],
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 3, modelCalls: 6 },
};
function source() {
  return { id: 'r', symbol: '600519.SH', summary: '只属于本公司的私人材料 136700',
    retrieval: { probe: { stop: 'compared' } },
    probeReview: { before: ['demand', 'terms'], open: ['demand'], results: [{ state: 'failed', useful: false }],
      withdrawn: [], discarded: false, termsConfirmed: false } } as unknown as ResearchReport;
}
const extract = { action: 'extract', from: 'probe', reportId: 'r' };

test('consumer attribution routes to the method, never a balance query or a direct-sales exception', () => {
  expect(matchMethod(recipe, request.question)).toBe('match');
  expect(matchMethod(recipe, '消费品合同负债余额是多少？')).toBe('numeric');
  expect(matchMethod(recipe, '银行利差下降是否意味着违约率增加？')).toBe('unrelated');
  expect(matchMethod({ ...recipe, skip: 'direct' }, '直营' + request.question)).toBe('exception');
  expect(matchMethod({ ...recipe, skip: 'confirmed' }, '已披露' + request.question)).toBe('exception');
});

test('separate owners, failed probe, correction and transfer of a rule without the company, number or note', async () => {
  const a = new JsonFileStore(join(dir, 'a'));
  const b = new JsonFileStore(join(dir, 'b'));
  const report = source();
  let approved = false;
  const methods = new MethodLibrary(a, async () => report, async () => approved);
  const [draft] = await methods.command(extract);
  expect(draft.origin?.kind).toBe('failure');
  expect(draft.origin?.failures).toContain('unavailable');
  expect(JSON.stringify(draft)).not.toMatch(/私人材料|136700/);
  expect(await methods.resolve(request)).toBeUndefined();
  approved = true;
  const selection = await methods.resolve(request);
  expect(selection?.target).toBe('settlement');
  expect(Object.keys(selection!).sort()).toEqual(['pin', 'target']);
  expect(selection!.pin).toMatch(/^[a-f0-9]{64}$/);
  expect(await methods.resolve({ ...request, cutoff: '2020-01-01T00:00' })).toBeUndefined();
  expect(await methods.resolve({ ...request, options: {} })).toBeUndefined();
  const other = new MethodLibrary(b, async () => undefined, async () => true);
  expect(await other.command({ action: 'list' })).toEqual([]);
  expect(await other.resolve(request)).toBeUndefined();
  report.probeReview!.withdrawn.push('demand');
  expect(await methods.resolve(request)).toBeUndefined();
  expect((await methods.command(extract))[0].origin?.kind).toBe('correction');
});

test('strict IPC refuses approval, pasted company names, private notes and stale parallel revisions', async () => {
  const library = new MethodLibrary(new JsonFileStore(dir), async () => undefined);
  for (const input of [{ action: 'approve' }, { action: 'save', recipe, state: 'approved' },
    { action: 'save', recipe: { ...recipe, notes: '私人笔记' } },
    { action: 'save', recipe: { ...recipe, trigger: '600519.SH' } }]) {
    expect(() => library.command(input)).toThrow();
  }
  const [root] = await library.command({ action: 'save', recipe });
  const save = () => library.command({ action: 'save', recipe: { ...recipe, skip: 'confirmed' }, parent: root.id });
  expect((await Promise.allSettled([save(), save()])).filter(r => r.status === 'fulfilled')).toHaveLength(1);
  const [child, old] = await library.command({ action: 'list' });
  expect(child.parent).toBe(root.id);
  expect(old.state).toBe('superseded');
  expect((await library.command({ action: 'archive', id: child.id }))[0].state).toBe('archived');
  await library.command({ action: 'delete', id: old.id });
  await expect(save()).rejects.toThrow();
  expect(await library.command({ action: 'list' })).toEqual([]);
});

test('losing source access permanently invalidates a method across restarts, even after the source returns', async () => {
  let access = true;
  const load = () => new MethodLibrary(new JsonFileStore(dir), async () => access ? source() : undefined, async () => true);
  await load().command(extract);
  access = false;
  expect(await load().resolve(request)).toBeUndefined();
  access = true;
  expect((await load().command({ action: 'list' }))[0].state).toBe('expired');
  expect(await load().resolve(request)).toBeUndefined();
});

for (const action of ['delete', 'revoke']) {
  test(action + ' changes plan identity and prevents recovery from a paused durable checkpoint', async () => {
    const store = new JsonFileStore(dir);
    let grant = false;
    const methods = new MethodLibrary(store, async () => source(), async () => grant);
    const [draft] = await methods.command(extract);
    const repository = new ResearchReportRepository(store);
    let release!: () => void;
    const gate = new Promise<void>(done => { release = done; });
    const cap = fakeCap('company.profile');
    const host = () => new ResearchService({ registry: createCapabilityRegistry([{
      ...cap, async execute(input, context) { await gate; return cap.execute(input, context); },
    }]),
      repository, methods, synthesizer: new LocalResearchSynthesizer(), assertFilings: async () => {} });
    const service = host();
    const baseline = await service.preview(request);
    expect(baseline.methodPin).toBeUndefined();
    grant = true;
    const plan = await service.preview(request);
    expect(plan.id).not.toBe(baseline.id);
    expect(plan.methodPin).toBeDefined();
    const run = await service.startRequest(request, plan.id);
    try {
      for (let i = 0; i < 400 && !(await repository.getCheckpoint(run.id))?.inFlight.length; i++) await Bun.sleep(5);
      expect((await repository.getCheckpoint(run.id))?.inFlight).toEqual(['company.profile']);
      const pause = service.control(run.id, { action: 'pause' });
      for (let i = 0; i < 400 && !(await repository.getCheckpoint(run.id))?.pauseRequested; i++) await Bun.sleep(5);
      expect((await repository.getCheckpoint(run.id))?.pauseRequested).toBe(true);
      release();
      expect((await pause).status).toBe('paused');
    } finally { release(); }
    const saved = await repository.getCheckpoint(run.id);
    expect(saved?.summary.plan?.methodPin).toBe(plan.methodPin);
    expect(JSON.stringify(saved)).not.toMatch(/600519|136700|私人材料|settlement/);
    await methods.command({ action, id: draft.id });
    const restart = host();
    expect((await restart.preview(request)).id).toBe(baseline.id);
    await expect(restart.resume(run.id)).rejects.toThrow(/method access/);
    await expect(restart.startRequest(request, plan.id)).rejects.toThrow();
  });
}
