import { expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { filingOutput } from '../../apps/electron/e2e/filing-output.mjs';

it('keeps filing captures outside the checkout and refuses earlier evidence', () => {
  const home = mkdtempSync(join(tmpdir(), 'trail-capture-'));
  try {
    const repo = join(home, 'checkout');
    const child = join(repo, 'screens');
    const output = join(home, 'checkout-qa', 'screens');
    mkdirSync(repo);
    expect(() => filingOutput(undefined, repo)).toThrow('TRAIL_TEST_OUTPUT');
    expect(() => filingOutput(repo, repo)).toThrow('outside');
    expect(() => filingOutput(child, repo)).toThrow('outside');
    expect(existsSync(child)).toBe(false);
    expect(filingOutput(output, repo)).toBe(output);
    expect(filingOutput(output, repo)).toBe(output);
    const old = join(output, 'audit.json');
    writeFileSync(old, 'original');
    expect(() => filingOutput(output, repo)).toThrow('empty');
    expect(readFileSync(old, 'utf8')).toBe('original');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

it('both local decision entry points validate the output before starting Electron', () => {
  const repo = join(import.meta.dir, '../..');
  for (const name of ['filing-decisions', 'decision-models']) {
    const result = Bun.spawnSync(['node', join(repo, 'apps/electron/e2e', name + '.mjs')], {
      cwd: repo, env: { ...process.env, TRAIL_TEST_OUTPUT: repo }, timeout: 10000,
    });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString(), name).toContain('Filing evidence must stay outside the checkout');
  }
});

it('rejects a substituted annual disclosure before opening a desktop or loading a model', () => {
  const repo = join(import.meta.dir, '../..');
  const home = mkdtempSync(join(tmpdir(), 'trail-pdf-substitute-'));
  try {
    const wrong = join(home, 'unrelated.pdf');
    writeFileSync(wrong, '%PDF-1.4\nwrong annual\n%%EOF');
    for (const name of ['filing-decisions', 'decision-models']) {
      const result = Bun.spawnSync(['node', join(repo, 'apps/electron/e2e', name + '.mjs')], {
        cwd: repo, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
          TRAIL_TEST_OUTPUT: join(home, name), TRAIL_ANNUAL: wrong, TRAIL_FILING_ORIGINALS: home,
          ELECTRON_BINARY: join(home, 'absent.exe') },
        timeout: 10000,
      });
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString(), name).toContain('Unexpected filing original for 2025-12-31');
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
