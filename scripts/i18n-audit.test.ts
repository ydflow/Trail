import { spawnSync } from 'node:child_process';
import { expect, test } from 'bun:test';
import { join } from 'node:path';

const script = join(import.meta.dir, 'i18n-audit.ts');

test('i18n audit emits only parseable JSON on stdout with --json', () => {
  const result = spawnSync(process.execPath, [script, '--json'], { encoding: 'utf8' });

  expect(result.status).toBe(0);
  expect(result.stderr).toMatch(/^i18n-audit: scanned /);
  const report = JSON.parse(result.stdout);
  expect(report).toHaveProperty('total');
  expect(report).toHaveProperty('suspicious');
  expect(report).toHaveProperty('hits');
});

test('i18n audit keeps human-readable output by default', () => {
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });

  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/^i18n-audit: scanned /);
  expect(result.stdout).toContain('Top files by suspicious candidate strings:');
  expect(result.stderr).toBe('');
});
