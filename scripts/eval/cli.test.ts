import { expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadCommittedBaseline, parseCommittedBaseline } from './baseline.ts';
import { embeddedDatasets } from '../../packages/shared/src/evaluation/datasets/index.ts';
import { resolveJudgeConfig } from '../../packages/shared/src/evaluation/judge-client.ts';
import { evaluationBackend, experimentExitCode, parseFlags, replayExitCode } from './run.ts';
import { summarizeExperiment } from '../../packages/shared/src/evaluation/aggregate.ts';

const root = join(import.meta.dir, '../..');
const committed = join(import.meta.dir, 'ci-baselines');
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

it('checks committed baselines against their dataset registry and rejects malformed metrics', async () => {
  const files = readdirSync(committed).filter(f => f.endsWith('.json'));
  expect(files).toContain('trail-agent-v1.json');
  for (const file of files) {
    const id = file.slice(0, -5);
    const data = json(join(committed, file));
    const found = await loadCommittedBaseline(id);
    expect(found).toBeDefined();
    expect(found?.datasetId).toBe(id);
    expect(embeddedDatasets.find(d => d.id === id)?.load().version).toBe(found!.datasetVersion);
    expect(new Date(found!.createdAt).toISOString().length).toBe(24);
    for (const invalid of [
      { createdAt: '2020-01-01' }, { createdAt: 1700000000 }, { datasetId: '../x' }, { datasetVersion: '' },
      { metrics: {} }, { metrics: [] }, { metrics: { unknown: 0.77 } }, { metrics: { tool_recall: NaN } },
      { thresholds: { task_completion: -0.001 } }, { thresholds: { argument_validity: 1.1 } },
    ]) expect(parseCommittedBaseline(id, { ...data, ...invalid })).toBeUndefined();
  }
  expect(await loadCommittedBaseline('../ci-baselines/trail-agent-v1')).toBeUndefined();
});

it('resolves fixture defaults, local paths, judge endpoints and relay headers', () => {
  const defaults = parseFlags([]);
  expect(defaults).toMatchObject({ mode: 'fixture', dataset: 'trail-agent-v1', smoke: false });
  expect(defaults.storeDir.endsWith(join('.finagent', 'eval'))).toBe(true);
  expect(parseFlags(['--mode=live', '--preflight-only', '--baseline=b', '--save-baseline', 'next',
    '--judge-provider=anthropic', '--model', 'x/y', '--provider=x', '--strategy=value', '--timeout-ms=135',
    '--store=path', '--out', 'report.json'])).toMatchObject({
    mode: 'live', preflightOnly: true, baseline: 'b', saveBaseline: 'next', judgeProvider: 'anthropic',
    model: 'x/y', provider: 'x', strategy: 'value', timeoutMs: 135, storeDir: 'path', out: 'report.json',
  });
  for (const provider of ['anthropic', 'openai-compatible']) {
    const env = { FINAGENT_JUDGE_PROVIDER: provider, FINAGENT_JUDGE_MODEL: 'test', FINAGENT_JUDGE_API_KEY: 'synthetic',
      ANTHROPIC_BASE_URL: 'a', OPENAI_BASE_URL: 'b', FINAGENT_JUDGE_HEADERS: '{"x-route":"alpha","ignored":5}' };
    expect(resolveJudgeConfig(env)).toMatchObject({
      provider, baseUrl: provider === 'anthropic' ? 'a' : 'b', headers: { 'x-route': 'alpha' },
    });
    expect(resolveJudgeConfig(env)?.headers).toEqual({ 'x-route': 'alpha' });
    const override = { ...env, FINAGENT_JUDGE_BASE_URL: 'c', FINAGENT_JUDGE_HEADERS: '[' };
    expect(resolveJudgeConfig(override)?.baseUrl).toBe('c');
    expect(resolveJudgeConfig(override)?.headers).toBeUndefined();
    expect(resolveJudgeConfig(override, { baseUrl: 'd' })?.baseUrl).toBe('d');
  }
});

it('runs a gated fixture, reuses a saved baseline and blocks invalid comparisons before any case', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trail-eval-cli-'));
  const store = join(dir, 'store');
  const file = join(store, 'evaluation', 'store.json');
  const out = join(dir, 'report.json');
  const cli = (...args: string[]) => {
    const result = Bun.spawnSync([process.execPath, '--no-env-file', 'scripts/eval/run.ts', '--store', store, ...args], {
      cwd: root, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        TEMP: dir, TMP: dir, TMPDIR: dir, HOME: dir, USERPROFILE: dir },
      stdout: 'pipe', stderr: 'pipe', timeout: 30000,
    });
    return { status: result.exitCode, log: result.stdout.toString() + result.stderr.toString() };
  };
  try {
    for (const args of [['--preflight-only'], ['--mode', 'other'], ['--case', 'does-not-exist'], ['--baseline', 'missing'],
      ['--baseline', 'trail-agent-v1', '--dataset', 'trail-agent-v1-zh']]) {
      const invalid = cli(...args);
      expect(invalid.status, invalid.log).toBe(1);
      expect(existsSync(file)).toBe(false);
    }
    const valid = cli('--smoke', '--baseline', 'trail-agent-v1', '--save-baseline', 'candidate', '--out', out);
    expect(valid.status, valid.log).toBe(0);
    expect(valid.log).toContain('judge metrics not measured (no judge configured)');
    expect(valid.log).toMatch(/tool_recall\s+[\d.]+\s+\(n=\d+\)/);
    const report = json(out);
    expect(report).toMatchObject({ exitCode: 0, gatePassed: true, validity: 'valid' });
    expect(report.execution.evaluated).toBeGreaterThan(1);
    expect(report.execution.requested).toBe(report.results.length);
    expect(report.runs.length).toBe(report.results.length);
    const saved = json(file);
    expect(saved.baselines).toHaveLength(1);
    const baseline = saved.baselines[0];
    expect(baseline.name).toBe('candidate');
    expect(baseline.metrics.tool_recall).toBeLessThan(1);
    const rerun = cli('--smoke', '--baseline', baseline.id, '--out', out);
    expect(rerun.status, rerun.log).toBe(0);
    baseline.metrics.tool_recall = 1;
    baseline.thresholds.tool_recall = 0;
    writeFileSync(file, JSON.stringify(saved));
    expect(cli('--smoke', '--baseline', baseline.id, '--out', out).status).toBe(1);
    expect(json(out)).toMatchObject({ exitCode: 1, gatePassed: false, validity: 'valid' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120000);

it('separates cancelled, invalid, inconclusive, unranked and regressed runs', () => {
  const summary = summarizeExperiment([], [], []);
  expect(experimentExitCode({ status: 'cancelled' }, false)).toBe(3);
  expect(experimentExitCode({ status: 'failed' }, true)).toBe(2);
  for (const validity of ['invalid', 'inconclusive'] as const) {
    expect(experimentExitCode({ status: 'completed', summary: { ...summary, validity } }, false)).toBe(2);
  }
  expect(replayExitCode(false)).toBe(2);
  expect(replayExitCode(true)).toBe(0);
});

it('keeps fixture tracing local, requires both live opt-in and key, and honors endpoint selection', () => {
  const env = { LANGSMITH_API_KEY: 'fixture', LANGSMITH_PI_ENDPOINT: 'http://127.0.0.1:1', LANGSMITH_PI_PROJECT: 'test' };
  expect(evaluationBackend('live', env).kind).toBe('none');
  expect(evaluationBackend('live', { TRACE_TO_LANGSMITH: '1' }).kind).toBe('none');
  for (const enabled of ['true', '1']) {
    const configured = { ...env, TRACE_TO_LANGSMITH: enabled };
    expect(evaluationBackend('fixture', configured).kind).toBe('local');
    expect(evaluationBackend('live', configured)).toMatchObject({
      kind: 'langsmith', project: 'test', apiBase: env.LANGSMITH_PI_ENDPOINT,
    });
  }
});

it('keeps the bilingual smoke independent of ambient judges, tracing and the English baseline', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trail-zh-'));
  const baseline = join(committed, 'trail-agent-v1.json');
  const before = readFileSync(baseline);
  try {
    const result = Bun.spawnSync([process.execPath, '--no-env-file', 'scripts/eval/i18n-smoke.mjs'], {
      cwd: root, stdout: 'pipe', stderr: 'pipe', timeout: 30000,
      env: { PATH: dir, HOME: dir, USERPROFILE: dir, TEMP: dir, TMP: dir, TMPDIR: dir, SystemRoot: process.env.SystemRoot,
        FINAGENT_JUDGE_PROVIDER: 'anthropic', FINAGENT_JUDGE_BASE_URL: 'http://127.0.0.1:1',
        LANGFUSE_TRACING: 'true', LANGFUSE_HOST: 'http://127.0.0.1:1' },
    });
    const log = result.stdout.toString() + result.stderr.toString();
    expect(result.exitCode, log).toBe(0);
    expect(log).toContain('Dataset trail-agent-v1-zh@');
    expect(log).toContain('fixture mode');
    expect(log).toContain('No judge configured');
    expect(log).toContain('validity: valid');
    expect(readFileSync(baseline)).toEqual(before);
    expect(readdirSync(dir).filter(path => path.startsWith('trail-i18n-smoke-'))).toEqual([]);
    expect(existsSync(join(dir, '.finagent'))).toBe(false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 40000);
