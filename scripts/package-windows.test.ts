import { expect, it } from 'bun:test';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const load = createRequire(import.meta.url);
const { windowsIdentity, checkTree, checkResources, copyPiDependencies } = load('./package-windows.cjs');
const { desktopProfile } = load('./windows-entry.cjs');
const previewProfile = (root: string) => desktopProfile(root, 'trail-preview');
const temp = () => mkdtempSync(join(tmpdir(), 'trail-package-'));

it('ships the Pi model manifest without copying other hidden files', () => {
  const runtime = temp();
  const pi = temp();
  const data = 'node_modules/@earendil-works/pi-ai/dist/providers/data';
  mkdirSync(join(runtime, data), { recursive: true });
  writeFileSync(join(runtime, data, '.manifest.json'), '{"schemaVersion":6}');
  writeFileSync(join(runtime, data, '.env.local'), 'private');
  writeFileSync(join(runtime, 'node_modules', '.manifest.json'), 'unrelated');
  copyPiDependencies(runtime, pi);
  expect(readFileSync(join(pi, data, '.manifest.json'), 'utf8')).toBe('{"schemaVersion":6}');
  expect(() => readFileSync(join(pi, data, '.env.local'))).toThrow('ENOENT');
  expect(() => readFileSync(join(pi, 'node_modules', '.manifest.json'))).toThrow('ENOENT');
});

it('fails packaging if the locked Pi runtime lacks its model manifest', () => {
  const runtime = temp();
  mkdirSync(join(runtime, 'node_modules'));
  expect(() => copyPiDependencies(runtime, temp())).toThrow('.manifest.json');
});

it('uses an independent stable identity and profile for Trail 2', () => {
  const source = load('../apps/electron/package.json');
  const release = windowsIdentity(source, false);
  expect(release).toEqual({ appId: source.build.appId + '.v2', productName: 'Trail 2', name: 'trail-desktop-v2',
    version: load('../package.json').version, channel: 'stable' });
  expect(release.version).toMatch(/^2\.\d+\.\d+$/);
  const root = temp();
  const profile = desktopProfile(root, release.name);
  expect(profile).toBe(join(root, 'Trail 2', 'profile-v2'));
  expect(desktopProfile(root, release.name)).toBe(profile);
  expect(() => desktopProfile(root, 'trail-desktop')).toThrow('Unknown');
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
  expect(desktopProfile(root, beta.name)).toBe(join(root, 'Trail Beta', 'profile-v2'));
  expect(desktopProfile(root, beta.name)).not.toBe(previewProfile(root));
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
  expect(() => previewProfile('relative')).toThrow('local profile');
});

it('never stamps or converts an existing unmarked folder', () => {
  const root = temp();
  const dir = join(root, 'Trail Preview', 'profile-v2');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'old'), 'original');
  expect(() => previewProfile(root)).toThrow();
  expect(readFileSync(join(dir, 'old'), 'utf8')).toBe('original');
});
