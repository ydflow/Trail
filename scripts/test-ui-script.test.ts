import { expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

it('runs UI tests in isolation, like the full unit test run', () => {
  expect(pkg.scripts['test:ui']).toBe('bun test --isolate packages/ui');
});

it('passes the UI suite when run through the root test:ui script', () => {
  const result = spawnSync('bun', ['run', 'test:ui'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 300_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const summary = output.match(/\d+ pass[\s\S]*?\n[^\n]*\d+ fail/)?.[0] ?? output.slice(-500);
  expect(result.error).toBeUndefined();
  expect(result.status, `bun run test:ui output:\n${summary}`).toBe(0);
}, 300_000);
