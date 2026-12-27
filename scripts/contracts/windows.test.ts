import { expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyWindowsSums, verifyWindowsRecord, checkPreviewPi } from './windows';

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
    writeFileSync(join(dir, 'extra.exe'), 'setup.exe');
    expect(() => check([...rows, rows[0].split('  ')[0] + '  extra.exe'])).toThrow('executable');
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

it('cross-checks the source, acceptance scope and executable digests even without the installers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trail-build-info-'));
  try {
    const info = join(dir, 'BUILDINFO.json');
    const manifest = join(dir, 'SHA256SUMS.txt');
    const version = '0.4.0-beta.2';
    const artifacts = ['setup', 'portable'].map((kind, i) => ({
      name: 'Trail-' + version + '-windows-x64-' + kind + '.exe', sha256: String(i).repeat(64),
    }));
    const commit = 'a'.repeat(40);
    const record = {
      version, sourceTag: 'v' + version, sourceCommit: commit, platform: 'win32', arch: 'x64',
      validation: { localSmoke: 'isolated launch' }, artifacts,
    };
    function check(values: object) {
      const body = JSON.stringify(values);
      writeFileSync(info, body);
      writeFileSync(manifest, [
        ...artifacts.map(row => row.sha256 + '  ' + row.name),
        createHash('sha256').update(body).digest('hex') + '  BUILDINFO.json',
      ].join('\n'));
      return verifyWindowsRecord(manifest);
    }
    expect(check(record)).toEqual({ version, commit, tag: 'v' + version });
    writeFileSync(info, '{}');
    expect(() => verifyWindowsRecord(manifest)).toThrow('BUILDINFO');
    expect(() => check({ ...record, validation: {} })).toThrow();
    expect(() => check({ ...record, sourceCommit: 'short' })).toThrow();
    expect(() => check({ ...record, sourceTag: 'v2.0.0' })).toThrow();
    expect(() => check({ ...record, artifacts: [artifacts[0], artifacts[0]] })).toThrow();
    expect(() => check({ ...record, artifacts: artifacts.map(row => ({ ...row, sha256: 'b'.repeat(64) })) })).toThrow();
    const stable = { version, artifacts, platform: 'windows', arch: 'x64', commit, tag: 'v' + version + '-windows' };
    expect(check(stable).tag).toBe(stable.tag);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
