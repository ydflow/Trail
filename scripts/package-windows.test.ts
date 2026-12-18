import { expect, it } from 'bun:test';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const load = createRequire(import.meta.url);
const { windowsIdentity, checkTree, checkResources } = load('./package-windows.cjs');
const { previewProfile } = load('./windows-entry.cjs');
const temp = () => mkdtempSync(join(tmpdir(), 'trail-package-'));

it('isolates the preview installer without changing the existing release identity', () => {
  const source = load('../apps/electron/package.json');
  const release = windowsIdentity(source, false);
  expect(release).toEqual({ appId: source.build.appId, productName: 'Trail', name: 'trail-desktop',
    version: source.version, channel: source.trail.channel });
  const preview = windowsIdentity(source, true);
  expect(preview.channel).toBe('internal');
  for (const field of ['name', 'version', 'appId', 'productName']) {
    expect(preview[field]).not.toBe(release[field]);
  }
});

it('keeps the Windows desktop beta separate from the previous release and internal builds', () => {
  const source = load('../apps/electron/package.json');
  const beta = windowsIdentity(source, false, true);
  expect(beta.channel).toBe('beta');
  expect(beta.version).toMatch(/^2\.0\.0-beta\.\d+$/);
  expect(() => windowsIdentity(source, true, true)).toThrow();
  for (const preview of [false, true]) {
    expect(beta.appId).not.toBe(windowsIdentity(source, preview).appId);
    expect(beta.productName).not.toBe(windowsIdentity(source, preview).productName);
  }
  const root = temp();
  expect(previewProfile(root, true)).toBe(join(root, 'Trail Beta', 'profile-v2'));
  expect(previewProfile(root, true)).not.toBe(previewProfile(root));
});

it('rejects missing provenance, untracked sources and ignored secrets in generated output', () => {
  const dir = temp();
  execFileSync('git', ['init', '--quiet'], { cwd: dir });
  expect(() => checkTree(dir)).toThrow('skill index');
  writeFileSync(join(dir, 'source.ts'), '');
  expect(() => checkTree(dir)).toThrow('clean checkout');
  const generated = join(dir, 'build');
  mkdirSync(generated);
  writeFileSync(join(generated, 'index.js'), '');
  checkResources(generated);
  writeFileSync(join(generated, '.env.local'), '');
  expect(() => checkResources(generated)).toThrow('private');
});

it('reopens its own profile and rejects another format without changing it', () => {
  const root = temp();
  const dir = previewProfile(root);
  expect(previewProfile(root)).toBe(dir);
  const marker = join(dir, 'trail-profile.json');
  writeFileSync(marker, '{"format":12}');
  expect(() => previewProfile(root)).toThrow('Unsupported');
  expect(readFileSync(marker, 'utf8')).toBe('{"format":12}');
  expect(() => previewProfile('relative')).toThrow('local preview');
});

it('never stamps or converts an existing unmarked folder', () => {
  const root = temp();
  const dir = join(root, 'Trail Preview', 'profile-v2');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'old'), 'original');
  expect(() => previewProfile(root)).toThrow();
  expect(readFileSync(join(dir, 'old'), 'utf8')).toBe('original');
});
