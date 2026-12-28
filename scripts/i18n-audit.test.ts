import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expect, test } from 'bun:test';
import { join } from 'node:path';

const script = join(import.meta.dir, 'i18n-audit.ts');
const sample = join('packages', 'ui', 'src', 'components', 'Sample.tsx');

function audit(lines: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'trail-i18n-audit-'));
  try {
    const copy = join(root, 'scripts/i18n-audit.ts');
    cpSync(script, copy);
    mkdirSync(join(root, 'packages/ui/src/components'), { recursive: true });
    mkdirSync(join(root, 'packages/ui/src/lib'), { recursive: true });
    writeFileSync(join(root, sample), lines.join('\n'));
    const result = spawnSync(process.execPath, [copy, '--json'], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    return JSON.parse(result.stdout);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const hit = (line: number, kind: string, text: string) => ({ file: sample, line, kind, text, suspicious: true });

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

test('i18n audit records the literal of quoted and braced attributes', () => {
  expect(
    audit([
      '<>',
      "  <button aria-label={'Remove selected item'} title={'Open review details'} />",
      '  <input placeholder="Search saved studies" />',
      "  <input aria-label={t('archive.search')} />",
      '</>',
    ]),
  ).toEqual({
    total: 3,
    suspicious: 3,
    hits: [
      hit(2, 'attr', 'Remove selected item'),
      hit(2, 'attr', 'Open review details'),
      hit(3, 'attr', 'Search saved studies'),
    ],
  });
});

test('i18n audit reads every literal quote style up to its closing quote', () => {
  expect(
    audit([
      `<Field label='Say "hello" first' hint={"Don't close this window"} />`,
      '<Field message={ `Nothing found, try again…` } summary="Delete this study?" />',
    ]).hits,
  ).toEqual([
    hit(1, 'attr', 'Say "hello" first'),
    hit(1, 'attr', "Don't close this window"),
    hit(2, 'attr', 'Nothing found, try again…'),
    hit(2, 'attr', 'Delete this study?'),
  ]);
});

test('i18n audit skips translated, test id and excluded attributes', () => {
  expect(
    audit([
      `<input aria-label={t('archive.search')} title={t("Archive search")} placeholder={label} />`,
      '<div data-testid="Search results" data-title="Search results" className="Panel" />',
      `<input placeholder="600519.SH" title="AAPL" label={'Save'} hint="archive.search.hint" />`,
      '<input aria-label="Longbridge account" title={`${name} Details`} />',
    ]),
  ).toEqual({ total: 0, suspicious: 0, hits: [] });
});

test('i18n audit still extracts JSX text and toast messages', () => {
  expect(audit(['<p>Nothing saved yet</p>', "toast.error('Could not save the study');"]).hits).toEqual([
    hit(1, 'jsx-text', 'Nothing saved yet'),
    hit(2, 'toast', 'Could not save the study'),
  ]);
});
