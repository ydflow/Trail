import { expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { queryLangSmithRuns } from './trace-smoke.mjs';

const cwd = join(import.meta.dirname, '../..');

it('verifies actual pinned Pi extension configuration in an empty home', async () => {
  const file = createRequire(import.meta.url).resolve('@langchain/langsmith-pi-extension');
  const { getConfig } = await import(pathToFileURL(join(dirname(file), 'config.js')).href);
  const dir = mkdtempSync(join(tmpdir(), 'trail-trace-config-'));
  const config = env => getConfig({ env, cwd: dir, home: dir });
  try {
    expect(await config({})).toMatchObject({ enabled: false, project: 'pi-coding-agent' });
    for (const value of ['true', '1', 'yes', 'on', ' ON ', 'false', '0', 'off', 'unknown']) {
      expect((await config({ TRACE_TO_LANGSMITH: value })).enabled).toBe(['true', '1', 'yes', 'on', ' ON '].includes(value));
    }
    const common = { LANGSMITH_API_KEY: 'common', LANGSMITH_ENDPOINT: 'http://127.0.0.1:3', LANGSMITH_PROJECT: 'general' };
    expect(await config(common)).toMatchObject({ api_key: 'common', api_url: common.LANGSMITH_ENDPOINT, project: 'general' });
    expect(await config({ ...common, LANGSMITH_PI_API_KEY: 'pi', LANGSMITH_PI_ENDPOINT: 'http://127.0.0.1:4',
      LANGSMITH_PI_PROJECT: 'custom', LANGSMITH_PI_METADATA: '{"kind":"fixture"}' })).toMatchObject({
      api_key: 'pi', api_url: 'http://127.0.0.1:4', project: 'custom', metadata: { kind: 'fixture' },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('proves a no-key skip before starting Pi, real RPC exchange, query matching and safe failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'trail-trace-smoke-'));
  const marker = join(dir, 'prompt.log');
  const key = 'local-' + crypto.randomUUID();
  const calls = [];
  let status = 200;
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    calls.push([request.method, new URL(request.url).pathname, request.headers.get('x-api-key') === key]);
    if (status !== 200) return new Response(key, { status });
    return Response.json({ runs: [{}, { metadata: { thread_id: 'other' } },
      { extra: { metadata: { thread_id: 'local-thread' } } }] });
  } });
  const run = async options => {
    const proc = Bun.spawn([process.execPath, '--no-env-file', 'scripts/eval/trace-smoke.mjs'], {
      cwd, stdout: 'pipe', stderr: 'pipe', timeout: 15000, env: {
        PATH: dir, SystemRoot: process.env.SystemRoot, TMP: dir, TEMP: dir, HOME: dir, USERPROFILE: dir, TMPDIR: dir,
        FINAGENT_PI_COMMAND: process.execPath, FINAGENT_PI_ARGS: '--no-env-file scripts/eval/trace-rpc.fixture.mjs',
        TRAIL_TRACE_MARKER: marker, LANGSMITH_PI_ENDPOINT: server.url.origin + '/', ...options,
      },
    });
    const [code, out, err] = await Promise.all([proc.exited, new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
    expect((out + err).includes(key)).toBe(false);
    return { code, text: out + err };
  };
  try {
    const skip = await run({ FINAGENT_PI_COMMAND: join(dir, 'invalid'), ANTHROPIC_API_KEY: ' ' });
    expect(skip.code, skip.text).toBe(0);
    expect(skip.text).toContain('skipped: no LLM credential');
    expect(existsSync(marker)).toBe(false);
    const common = { FINAGENT_LLM_ENV_KEYS: ' UNSET, SYNTHETIC_MODEL ', SYNTHETIC_MODEL: 'inert' };
    const base = await run(common);
    expect(base.code, base.text).toBe(0);
    expect(base.text).toContain('skipped (no LANGSMITH_PI_API_KEY)');
    expect(JSON.parse(readFileSync(marker, 'utf8'))).toMatchObject({
      enabled: 'false', project: 'trail-agent', metadata: { app: 'trail', purpose: 'trace-smoke' },
    });
    expect(calls).toEqual([]);
    const matched = await run({ ...common, LANGSMITH_API_KEY: key });
    expect(matched.code, matched.text).toBe(0);
    expect(matched.text).toContain('1 with thread_id=local-thread');
    expect(calls).toEqual([['POST', '/runs/query', true]]);
    const env = { LANGSMITH_PI_ENDPOINT: server.url.origin, LANGSMITH_PI_API_KEY: key };
    await expect(queryLangSmithRuns(undefined, env)).rejects.toThrow('Missing Pi session id');
    expect((await queryLangSmithRuns('wrong-session', env)).matchedThread).toBe(0);
    status = 503;
    const denied = await run({ ANTHROPIC_API_KEY: 'inert', LANGSMITH_PI_API_KEY: key, LANGSMITH_API_KEY: 'wrong' });
    expect(denied.code, denied.text).toBe(1);
    expect(denied.text).toContain('HTTP 503');
    expect(calls.at(-1)).toEqual(['POST', '/runs/query', true]);
  } finally {
    server.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
}, 60000);
