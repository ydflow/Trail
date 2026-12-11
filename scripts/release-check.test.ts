import { expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

it('stops at the first release gate when Bun cannot launch', () => {
  const node = Bun.which('node');
  if (!node) throw new Error('Node is required to run release-check.mjs');

  const result = spawnSync(node, [join(import.meta.dir, 'release-check.mjs')], {
    encoding: 'utf8',
    env: { PATH: import.meta.dir },
  });
  if (result.error) throw result.error;

  expect(result.status).toBe(1);
  expect(result.stdout).toContain('=== release:check 1/8');
  expect(result.stdout).not.toContain('=== release:check 2/8');
  expect(result.stderr).toContain('FAIL  unit/integration tests (spawnSync bun ENOENT');
  expect(result.stderr).toContain('stopped at gate 1/8');
  expect(result.stderr).toContain('NOT RELEASEABLE.');
});
