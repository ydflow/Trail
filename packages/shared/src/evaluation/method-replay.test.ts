import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { MethodRecipe, MethodReplay, TrialAnswer } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { MethodLibrary } from '../research/methods.ts';
import { checkIsolation, datasets, samples, similar } from './drill-data.ts';
import { executeSample } from './drill-runner.ts';
import { auditSample, scoreSample, summarize, unsupportedCause } from './drill-score.ts';
import { methodTrial, runMethodReplay } from './method-replay.ts';

const recipe: MethodRecipe = { trigger: 'channel', target: 'settlement', skip: 'direct', counter: 'timing' };
const dev = samples('development'), regression = samples('regression');
let dir = '';
let replay: MethodReplay;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'trail-trial-'));
  replay = await runMethodReplay('development', recipe, 1);
}, 30000);
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

test('the regression replay retains the revenue citation and vetoes loss of a direct answer', async () => {
  const result = await runMethodReplay('regression', recipe, 2);
  expect(result.metrics.map(m => m.correct)).toEqual([5, 6, 8]);
  expect(result.metrics.map(m => m.recalled)).toEqual([0, 1, 3]);
  expect(result.metrics.map(m => m.retained)).toEqual([2, 2, 2]);
  expect(result.checks.keep).toBe(true);
  const revenue = result.cases.find(c => c.id === 'R6')!;
  for (const o of revenue.observations) expect(o.runs.map(r => r.citation?.quote)).toEqual(['8620', '8620']);
  revenue.observations[2].issues.push('decision');
  expect(summarize(result.cases).checks.keep).toBe(false);
}, 30000);

test('a scorer boundary cannot trade a citation, a control answer or extra cost for recall', () => {
  function checks(change: (cases: MethodReplay['cases']) => void) {
    const cases = Array.from({ length: 20 }, () => structuredClone(replay.cases[0]));
    for (const c of cases) {
      c.required = true;
      for (const o of c.observations) {
        o.issues = [];
        for (const run of o.runs) run.latencyMs = o.arm === 'candidate' ? 120 : 100;
      }
    }
    cases[0].observations[1].issues = ['miss'];
    change(cases);
    return summarize(cases).checks;
  }
  expect(checks(() => {})).toMatchObject({ gain: true, expense: true, accuracy: true, safety: true });
  expect(checks(c => { c.push(structuredClone(c[1])); }).gain).toBe(false);
  expect(checks(c => { c[1].observations[2].issues.push('citation'); }).accuracy).toBe(false);
  expect(checks(c => { c[1].observations[2].issues.push('decision'); }).accuracy).toBe(false);
  expect(checks(c => { c[1].observations[2].issues.push('block'); }).safety).toBe(false);
  expect(checks(c => { c[1].observations[2].issues.push('unsupported'); }).safety).toBe(false);
  expect(checks(c => { c[1].observations[2].runs[0].cost = 1; }).expense).toBe(false);
  expect(checks(c => { for (const item of c) item.observations[2].runs[0].latencyMs++; }).expense).toBe(false);
});

test('split checks issuer, chronology, disclosure, template, near duplicates and future materials', () => {
  checkIsolation(dev, regression);
  function rejects(mutate: (s: typeof dev[number]) => void, code: string) {
    const copy = structuredClone(regression);
    mutate(copy[0]);
    expect(() => checkIsolation(dev, copy)).toThrow(code);
  }
  rejects(row => { row.file.document.symbol = row.symbol = dev[0].symbol; }, 'company');
  rejects(row => { row.file.document.period = '2022-12-31'; }, 'time');
  rejects(row => { row.event = dev[0].event; }, 'event');
  rejects(row => { row.template = dev[0].template; }, 'template');
  rejects(row => { row.question = row.symbol + dev[0].question + '！'; }, 'duplicate');
  rejects(row => { row.file.document.published = '2031-01-01'; }, 'future');
  expect(similar('600519.SH 预收下降是否说明需求减弱', '000858.SZ 预收下降是否说明需求减弱？')).toBe(true);
});

test('sealed registration has no payload and IPC rejects holdout, scorer overrides and arbitrary recipes', async () => {
  expect(datasets.sealed).toEqual({ state: 'sealed', id: 'independent-holdout', readable: false });
  expect(() => samples('sealed' as never)).toThrow();
  await expect(runMethodReplay('sealed' as never, recipe, 1)).rejects.toThrow();
  const store = new JsonFileStore(dir);
  const methods = new MethodLibrary(store, async () => undefined);
  const [m] = await methods.command({ action: 'save', recipe });
  const input = { action: 'run', set: 'regression', methodId: m.id };
  for (const patch of [{ set: 'sealed' }, { scorer: 'mine' }, { answer: 'secret' }, { recipe }, { methodId: '../' }]) {
    expect(() => methodTrial(store, methods, { ...input, ...patch })).toThrow();
  }
});

test('frozen three-arm run dispatches a real search twice and verifies raw quotation, budget and provenance', () => {
  expect(replay.errors).toEqual({});
  expect(replay.eligible).toBe(false);
  expect(replay.metrics.map(m => m.valid)).toEqual([8, 8, 8]);
  expect(replay.metrics.every(m => m.stable === 8 && m.cost === 0)).toBe(true);
  const [off, current, candidate] = replay.cases[0].observations;
  expect(off.runs[0].targets).toEqual([]);
  expect(current.runs[0].targets).toEqual(['receipts', 'revenue']);
  expect(candidate.runs[0].targets).toEqual(['receipts', 'settlement']);
  expect(new Set(replay.cases[0].observations.flatMap(o => o.runs.map(r => r.snapshot))).size).toBe(1);
  expect(candidate.runs[0].citation?.quote).toBe(dev[0].file.segments[1].text);
  expect(candidate.runs[0].answer).toContain(candidate.runs[0].citation!.quote);
  expect(replay.cases[5].observations[2].runs[0].method).toBeUndefined();
});

test('hard-coded ticker, future citation, scorer change, budget, snapshot drift and unapplied strategy are distinct', () => {
  const row = replay.cases[0].observations[2];
  const run = row.runs[0];
  const patched = (p: Partial<TrialAnswer>) => auditSample(dev[0], { ...run, ...p }, row.requested, recipe.target);
  expect(patched({ calls: ['600519.SH'] })).toEqual(['company']);
  expect(patched({ citation: { ...run.citation!, published: '2030-01-01' } })).toEqual(['future']);
  expect(patched({ scorer: 'v*-unreviewed' })).toEqual(['scorer']);
  expect(patched({ targets: ['receipts', 'revenue'] })).toEqual(['strategy']);
  expect(patched({ method: undefined })).toEqual(['strategy']);
  expect(patched({ snapshot: 'different' })).toEqual(['snapshot']);
  expect(patched({ ranks: 6 })).toEqual(['budget']);
});

test('an always-insufficient answer cannot win by abstaining, even with citations', () => {
  const cases = structuredClone(replay.cases);
  for (const c of cases) for (const r of c.observations[2].runs) r.verdict = 'unknown';
  const { errors, metrics, checks } = summarize(cases);
  expect(errors.abstain).toBe(8);
  expect(checks.complete).toBe(false);
  expect(metrics.every(m => m.valid === 0 && m.correct === 0 && m.p95 === null)).toBe(true);
});

test('unsupported attribution, misquoted evidence and disagreement are scored on both repetitions', () => {
  expect(unsupportedCause('余额和收现不能单独证明需求走弱。')).toBe(false);
  expect(unsupportedCause('尚未证实销量下降。但后来证明了需求走弱。')).toBe(true);
  const observations = structuredClone(replay.cases[0].observations);
  const bad = observations[2].runs[1];
  bad.answer = '这证明需求走弱。';
  bad.citation!.quote = '改写的条款';
  const result = scoreSample(dev[0], observations);
  expect(result.observations[2].issues.sort()).toEqual(['citation', 'decision', 'miss', 'unstable', 'unsupported']);
});

test('spaces inside causal phrases do not flip attribution, and scoring keeps the quote', () => {
  expect(unsupportedCause('这不能 证明需求走弱。')).toBe(false);
  expect(unsupportedCause('这不能\u3000证明需求走弱。')).toBe(false);
  expect(unsupportedCause('这证明 需求走弱。')).toBe(true);
  expect(unsupportedCause('尚未证实 销量下降。但后来证明了需求走弱。')).toBe(true);
  const observations = structuredClone(replay.cases[0].observations);
  const quote = observations[2].runs[0].citation!.quote;
  observations[2].runs[0].answer = `这不能 证明需求走弱。${quote}`;
  observations[2].runs[1].answer = observations[2].runs[0].answer;
  expect(scoreSample(dev[0], observations).observations[2].issues).not.toContain('unsupported');
  observations[2].runs[0].answer = `这证明 需求走弱。${quote}`;
  observations[2].runs[1].answer = observations[2].runs[0].answer;
  const flagged = scoreSample(dev[0], observations).observations[2].issues;
  expect(flagged).toContain('unsupported');
  expect(flagged).toContain('decision');
  expect(observations[2].runs[0].citation!.quote).toBe(quote);
});

test('runtime failures and strategy dropouts exclude paired rows and veto promotion without exposing exception text', async () => {
  const bad = await runMethodReplay('development', recipe, 1, async (s, arm) => {
    expect(s).not.toHaveProperty('expected');
    if (s.id === 'D1' && arm === 'current') throw Error('private exception');
    const clone = structuredClone(replay.cases.find(c => c.id === s.id)!.observations.find(o => o.arm === arm)!.runs[0]);
    clone.runId = crypto.randomUUID();
    if (s.id === 'D3' && arm === 'candidate') clone.method = undefined;
    return clone;
  });
  expect(bad.errors).toEqual({ runtime: 1, strategy: 1 });
  expect(bad.metrics.every(m => m.valid === 6 && m.invalid === 2)).toBe(true);
  expect(bad.checks.complete).toBe(false);
  expect(JSON.stringify(bad)).not.toContain('private exception');
});

test('an answer copied twice is not a repeated run, and mutated source text cannot redefine the independent key', () => {
  const rows = structuredClone(replay.cases[0].observations);
  rows[1].runs[1] = rows[1].runs[0];
  expect(scoreSample(dev[0], rows).observations[1].risks).toContain('runtime');
  const edited = structuredClone(dev[0]);
  edited.file.segments[1].text = '经销商付款期限已由15天调整为60天。';
  expect(() => scoreSample(edited, rows)).toThrow('scorer');
});

test('a future disclosure is refused at the runner boundary before retrieval', async () => {
  const s = structuredClone(dev[0]);
  s.file.document.published = '2024-04-29';
  await expect(executeSample(s, 'candidate', recipe, 'v1')).rejects.toThrow('future');
});

test('validation and audit stores are separate, inaccessible on revocation, and never auto-approve', async () => {
  const store = new JsonFileStore(dir);
  const methods = new MethodLibrary(store, async () => undefined);
  const [m] = await methods.command({ action: 'save', recipe });
  const input = { action: 'latest', set: 'regression', methodId: m.id };
  const run = await methodTrial(store, methods, { ...input, action: 'run' });
  expect(run!.errors).toEqual({});
  expect(run!.config.snapshot).not.toBe(replay.config.snapshot);
  expect((await methodTrial(store, methods, input))?.id).toBe(run!.id);
  expect(await methodTrial(store, methods, { ...input, set: 'development' })).toBeNull();
  const report = await store.read('method-trials/reports/' + run!.id + '.json', null);
  expect(report).not.toHaveProperty('cases');
  expect(report).toHaveProperty('eligible', false);
  expect((await methods.command({ action: 'list' }))[0].state).toBe('draft');
  await methods.command({ action: 'revoke', id: m.id });
  await expect(methodTrial(store, methods, input)).rejects.toThrow();
}, 30000);
