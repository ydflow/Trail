import { expect, it } from 'bun:test';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';

const root = join(import.meta.dir, '../..');

it('keeps vendor ingestion types behind the Langfuse adapter', () => {
  const forbidden = /\bLangfuse(?:Ingestion\w*|ObservationLevel|ScoreInput)\b/;
  const violations: string[] = [];
  let callSites = 0;
  for (const dir of ['apps/electron/src', 'packages/shared/src', 'packages/ui/src', 'packages/core/src', 'scripts/eval']) {
    for (const name of new Bun.Glob('**/*.{ts,tsx}').scanSync(join(root, dir))) {
      const path = join(dir, name).replaceAll('\\', '/');
      if (path.includes('/evaluation/langfuse/') || /\.(?:test|spec)\.tsx?$/.test(path)) continue;
      const source = readFileSync(join(root, path), 'utf8');
      if (!/langfuse/i.test(source)) continue;
      callSites++;
      const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest);
      function visit(node: ts.Node) {
        if (ts.isIdentifier(node) && forbidden.test(node.text)) violations.push(path + ' ' + node.text);
        if (ts.isStringLiteralLike(node) && /langfuse\/protocol(?:\.ts)?$/.test(node.text)) violations.push(path);
        ts.forEachChild(node, visit);
      }
      visit(ast);
    }
  }
  expect(callSites).toBeGreaterThan(0);
  expect(violations).toEqual([]);
});

type Event = { type: string; body: { id: string; traceId?: string; name: string; value?: number } };

for (const script of ['eval:smoke', 'eval:full']) {
  it(script + ' writes registry scores to the case trace without exposing credentials', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'trail-cli-tracing-'));
    const events: Event[] = [];
    const secret = 'fixture-secret-' + crypto.randomUUID();
    const server = Bun.serve({
      hostname: '127.0.0.1', port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === '/chat/completions') {
          const content = JSON.stringify({ score: 0.625, reason: 'isolated test', evidence: ['run-0'] });
          return Response.json({ choices: [{ message: { content } }] });
        }
        if (path === '/api/public/ingestion') {
          const { batch } = await request.json() as { batch: Event[] };
          events.push(...batch);
          return Response.json({ errors: [] });
        }
        return new Response('unexpected route', { status: 404 });
      },
    });
    try {
      const base = server.url.origin;
      const result = join(dir, 'report.json');
      const child = Bun.spawn([process.execPath, 'run', script, '--mode', 'fixture', '--case', 'fv1-market-001',
        '--judge-provider', 'openai-compatible', '--judge-model', 'local-judge', '--judge-base-url', base,
        '--store', join(dir, 'store'), '--out', result], {
        cwd: root, env: {
          PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: dir, TMP: dir, TMPDIR: dir,
          HOME: dir, USERPROFILE: dir, LANGFUSE_TRACING: 'true', LANGFUSE_HOST: base,
          LANGFUSE_PUBLIC_KEY: 'fixture-public', LANGFUSE_SECRET_KEY: secret, FINAGENT_JUDGE_API_KEY: secret,
        }, stdout: 'pipe', stderr: 'pipe',
      });
      const [code, stdout, stderr] = await Promise.all([
        child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
      ]);
      expect([stdout, stderr, JSON.stringify(events)].some(text => text.includes(secret))).toBe(false);
      expect(code, stdout + stderr).toBe(0);
      const raw = readFileSync(result, 'utf8');
      expect(raw.includes(secret)).toBe(false);
      const { results, runs } = JSON.parse(raw);
      expect(runs).toHaveLength(1);
      const roots = events.filter(e => e.type === 'trace-create');
      expect(roots).toHaveLength(1);
      expect(roots[0].body.id).toBe(runs[0].id);
      const writes = events.filter(e => e.type === 'score-create');
      for (const name of ['task_completion', 'groundedness']) {
        const measurement = results[0].scores.find((s: { metric: string }) => s.metric === name);
        expect(measurement.score).toBeTypeOf('number');
        expect(writes.filter(e => e.body.name === name).map(e => [e.body.traceId, e.body.value]))
          .toEqual([[runs[0].id, measurement.score]]);
      }
    } finally {
      server.stop(true);
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30000);
}
