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
  expect(() => checkTree(dir)).toThrow(/clean checkout.*source\.ts/);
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

function bootEntry(name: string, extra: Record<string, string> = {}) {
  // Run the exact bootstrap with a recording Electron boundary. No inherited provider credentials.
  const root = temp();
  mkdirSync(join(root, 'node_modules/electron'), { recursive: true });
  mkdirSync(join(root, 'src/main'), { recursive: true });
  writeFileSync(join(root, 'node_modules/electron/index.js'),
    "exports.app = {getPath:k=>process.cwd(),setPath:(k,v)=>process.env[k]=v,exit:process.exit}");
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name, type: 'module' }));
  writeFileSync(join(root, 'src/main/windows-entry.cjs'), readFileSync(load.resolve('./windows-entry.cjs')));
  writeFileSync(join(root, 'src/main/index.js'), 'console.log(JSON.stringify(process.env))');
  const env = JSON.parse(execFileSync('node', ['src/main/windows-entry.cjs'], {
    cwd: root, encoding: 'utf8', env: {
      SystemRoot: process.env.SystemRoot, PATH: process.env.PATH,
      FINAGENT_USER_DATA_DIR: 'legacy', FINAGENT_ENV_FILE: 'legacy.env', FINAGENT_DEMO_DATA: '1',
      FINAGENT_CHANNEL: 'other', FINAGENT_BUILD_SHA: 'other', TRAIL_MEM0_API_KEY: 'fake',
      TRAIL_MEM0_URL: 'old', FINAGENT_PI_COMMAND: 'custom', ...extra,
    },
  }));
  return { root, env };
}

it('isolates preview profiles and only uses explicit preview configuration', () => {
  const { env, root } = bootEntry('trail-preview');
  for (const field of ['userData', 'sessionData', 'FINAGENT_USER_DATA_DIR']) {
    expect(env[field]).toBe(join(root, 'Trail Preview', 'profile-v2'));
  }
  expect(env.FINAGENT_AGENT_PROVIDER).toBe('local');
  for (const field of ['FINAGENT_DEMO_DATA', 'FINAGENT_ENV_FILE', 'FINAGENT_CHANNEL',
    'FINAGENT_BUILD_SHA', 'TRAIL_MEM0_API_KEY', 'TRAIL_MEM0_URL']) expect(env[field]).toBeUndefined();
  const target = temp();
  const args = '--mode rpc --extension ./extensions/finagent/index.js';
  const custom = bootEntry('trail-preview', {
    TRAIL_PREVIEW_ROOT: target, TRAIL_PREVIEW_ENV_FILE: 'new.env',
    TRAIL_PREVIEW_PI: '1', FINAGENT_AGENT_PROVIDER: 'pi-runtime', FINAGENT_PI_ARGS: args,
  }).env;
  expect(custom.userData).toBe(join(target, 'Trail Preview', 'profile-v2'));
  expect(custom.FINAGENT_ENV_FILE).toBe('new.env');
  expect(custom.FINAGENT_PI_COMMAND).toBe('custom');
  expect(custom.FINAGENT_PI_ARGS).toBe(args);
  expect(custom.FINAGENT_AGENT_PROVIDER).toBe('pi-runtime');
});

it('starts the packaged stable runtime in RPC mode with the packaged extension and its own profile', () => {
  const { env, root } = bootEntry('trail-desktop-v2', { TRAIL_PREVIEW_ROOT: temp(), FINAGENT_PI_ARGS: 'old' });
  expect(env.userData).toBe(join(root, 'Trail 2', 'profile-v2'));
  expect(env.FINAGENT_PI_ARGS.split(' ')).toEqual(expect.arrayContaining(['--mode', 'rpc', '--extension',
    './extensions/finagent/index.js', '--no-context-files', '--no-skills']));
  expect(env.PI_CODING_AGENT_DIR).toBe(join(env.userData, 'pi'));
  expect(env.PI_OFFLINE).toBe('1');
});
