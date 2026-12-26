import { expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyWindowsSums, checkPreviewPi } from './windows';

it('checks both Windows executables, optional attachments and manifest boundaries', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trail-hashes-'));
  try {
    const manifest = join(dir, 'SHA256SUMS.txt');
    const rows = ['setup.exe', 'portable.exe', 'BUILDINFO.json'].map((s, i) => {
      const name = i === 2 ? s : 'Trail-0.4.0-beta.2-windows-x64-' + s;
      writeFileSync(join(dir, name), s);
      return createHash('sha256').update(s).digest('hex').toUpperCase() + '  ' + name;
    });
    const check = (lines: string[]) => {
      writeFileSync(manifest, '\uFEFF' + lines.join('\r\n') + '\r\n');
      return verifyWindowsSums(manifest);
    };
    expect(check(rows)).toBe(3);
    expect(check(rows.slice(0, 2))).toBe(2);
    expect(() => check(rows.slice(1))).toThrow('setup');
    expect(() => check([rows[0], rows[2]])).toThrow('portable');
    expect(() => check([...rows, rows[2]])).toThrow('Duplicate');
    expect(() => check([...rows, rows[0].replace('  ', '  ../')])).toThrow('Invalid');
    expect(() => check([...rows, 'bad'])).toThrow('Invalid');
    writeFileSync(join(dir, 'BUILDINFO.json'), 'changed');
    expect(() => check(rows)).toThrow('BUILDINFO');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('requires RPC and the packaged Finagent extension before forwarding custom preview args', () => {
  const extension = ['--extension', './extensions/finagent/index.js'];
  expect(() => checkPreviewPi(['--mode', 'rpc', ...extension])).not.toThrow();
  expect(() => checkPreviewPi(['--mode=rpc', '--extension=.\\extensions\\finagent\\index.js'])).not.toThrow();
  for (const args of [
    ['--mode', 'rpc'], ['--mode', 'rpc', '--', ...extension],
    ['--mode=rpc', '--mode', 'interactive', ...extension], ['--mode', 'rpc', '--extension', '../extensions/finagent/index.js'],
    ['--mode', 'print', ...extension], ['--mode', 'rpc', '--extension'],
  ]) expect(() => checkPreviewPi(args)).toThrow();
});
