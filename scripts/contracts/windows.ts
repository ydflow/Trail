import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, normalize, resolve } from 'node:path';

function sha256(file: string) {
  assert(lstatSync(file).isFile(), 'Expected a regular file: ' + file);
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

// The checksum file is supplied by the caller. This checks integrity, not publisher identity.
function windowsFiles(manifest: string) {
  const files = new Map<string, { name: string; digest: string }>();
  const lines = readFileSync(manifest, 'utf8').replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  for (const line of lines) {
    const match = /^([a-f\d]{64})[ \t]+\*?([A-Za-z0-9][A-Za-z0-9_.-]*[A-Za-z0-9])$/i.exec(line);
    assert(match, 'Invalid digest or filename');
    const [, digest, name] = match;
    assert(!files.has(name.toLowerCase()), 'Duplicate filename');
    files.set(name.toLowerCase(), { name, digest: digest.toLowerCase() });
  }
  const setup = [...files.keys()].filter(s => /^trail-(?:preview-)?\d+\.\d+\.\d+[\w.-]*-windows-x64-setup\.exe$/.test(s));
  assert.equal(setup.length, 1, 'Expected one setup executable');
  assert(files.has(setup[0].replace(/-setup\.exe$/, '-portable.exe')), 'Missing matching portable executable');
  assert.equal([...files.keys()].filter(name => name.endsWith('.exe')).length, 2, 'Unexpected executable');
  return files;
}

export function verifyWindowsSums(manifest: string) {
  const files = windowsFiles(manifest);
  for (const { name, digest } of files.values()) {
    assert.equal(sha256(join(dirname(manifest), name)), digest, name);
  }
  return files.size;
}

// Records-only mode never reports the actual installers as verified.
export function verifyWindowsRecord(manifest: string) {
  const files = windowsFiles(manifest);
  const info = files.get('buildinfo.json');
  assert(info, 'Missing BUILDINFO.json');
  const path = join(dirname(manifest), info.name);
  assert.equal(sha256(path), info.digest, 'BUILDINFO.json');
  const record = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  const { version, artifacts, validation } = record;
  assert(typeof version === 'string' && /^\d+\.\d+\.\d+[\w.-]*$/.test(version));
  assert(record.arch === 'x64' && ['windows', 'win32'].includes(record.platform));
  const legacy = 'sourceTag' in record;
  const tag = legacy ? record.sourceTag : record.tag;
  const commit = legacy ? record.sourceCommit : record.commit;
  assert.equal(tag, 'v' + version + (legacy ? '' : '-windows'));
  assert(typeof commit === 'string' && /^[0-9a-f]{40}$/i.test(commit));
  if (legacy) assert(typeof validation?.localSmoke === 'string' && validation.localSmoke.trim());
  const required = new Set(['setup', 'portable'].map(kind => 'Trail-' + version + '-windows-x64-' + kind + '.exe'));
  assert(Array.isArray(artifacts) && artifacts.length === 2);
  for (const row of artifacts) {
    assert(required.delete(row.name), 'Unexpected or duplicate artifact');
    const entry = files.get(row.name.toLowerCase());
    assert(entry && entry.digest === row.sha256, 'Inconsistent artifact digest');
  }
  return { version, tag, commit };
}

export function checkPreviewPi(args: string[]) {
  const flags = args.slice(0, args.indexOf('--') < 0 ? args.length : args.indexOf('--'));
  const values = (option: string) => flags.flatMap((s, i) => s === option ? [flags[i + 1]]
    : s.startsWith(option + '=') ? [s.slice(option.length + 1)] : []);
  assert(values('--mode').length === 1 && values('--mode')[0] === 'rpc', 'Expected one --mode rpc');
  assert(values('--extension').some(p =>
    /^(?:\.\/)?extensions\/finagent\/index\.js$/i.test(p?.replaceAll('\\', '/') ?? '')),
  'Missing packaged Finagent extension');
}

function checkPreview() {
  const root = resolve(import.meta.dir, '../..');
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const app = join(root, 'apps/electron');
  const load = createRequire(join(app, 'package.json'));
  const { version, name, channel } = load('../../scripts/package-windows.cjs').windowsIdentity(load('./package.json'), true);
  const dir = join(root, 'dist/windows-v' + version);
  const resources = join(dir, 'win-unpacked/resources');
  const asar = load('@electron/asar');
  const extract = (file: string): Buffer => asar.extractFile(join(resources, 'app.asar'), normalize(file));
  const pkg = JSON.parse(extract('package.json').toString());
  assert.equal(pkg.name, name);
  assert.equal(pkg.version, version);
  assert.equal(pkg.trail.channel, channel);
  assert.equal(pkg.trail.buildSha, git('rev-parse', 'HEAD').trim());
  assert.equal(pkg.main, 'src/main/windows-entry.cjs');
  assert(extract(pkg.main).equals(readFileSync(join(root, 'scripts/windows-entry.cjs'))));
  for (const file of ['src/main/index.js', 'src/preload/index.cjs', 'dist/renderer/index.html']) {
    assert(extract(file).equals(readFileSync(join(app, file))), file);
  }
  const files = (base: string) => readdirSync(base, { recursive: true, withFileTypes: true })
    .flatMap(f => {
      assert(!f.isSymbolicLink(), f.name);
      return f.isFile() ? [join(f.parentPath, f.name).slice(base.length + 1).replaceAll('\\', '/')] : [];
    }).sort();
  for (const group of ['skills', 'filings', 'extensions']) {
    const before = join(group === 'skills' ? root : join(app, 'build'), group);
    const expected = group === 'skills' ? git('ls-files', '-z', 'skills').split('\0')
      .filter(f => f && !/\.test\./.test(f)).map(f => f.slice(7)).sort()
      : group === 'extensions' ? ['finagent/index.js', 'langsmith/index.js'] : files(before);
    const target = join(resources, group);
    assert.deepEqual(files(target), expected, group);
    for (const file of expected) assert.equal(sha256(join(target, file)), sha256(join(before, file)), file);
    console.log('PASS packaged ' + group, expected.length);
  }
  for (const kind of ['setup', 'portable']) {
    const file = 'Trail-Preview-' + version + '-windows-x64-' + kind + '.exe';
    console.log(sha256(join(dir, file)) + '  ' + file);
  }
}

if (import.meta.main) {
  const [mode, manifest, ...rest] = process.argv.slice(2);
  if (mode === '--verify' && manifest && !rest.length) console.log('PASS checked files', verifyWindowsSums(manifest));
  else if (mode === '--record' && manifest && !rest.length) console.log('PASS build record only', verifyWindowsRecord(manifest));
  else if (mode === '--preview' && !manifest) checkPreview();
  else if (mode === '--preview-pi' && !manifest) {
    assert(process.env.FINAGENT_PI_ARGS?.trim(), 'Missing explicit FINAGENT_PI_ARGS');
    const { readDefaultPiArgs } = await import('../../packages/shared/src/agent/pi-rpc-client');
    checkPreviewPi(readDefaultPiArgs());
  } else throw new Error('Expected --preview, --preview-pi or --record/--verify path/to/SHA256SUMS.txt');
}
