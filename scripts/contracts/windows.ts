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
export function verifyWindowsSums(manifest: string) {
  const files = new Set<string>();
  const lines = readFileSync(manifest, 'utf8').replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  for (const line of lines) {
    const match = /^([a-f\d]{64})[ \t]+\*?([A-Za-z0-9][A-Za-z0-9_.-]*[A-Za-z0-9])$/i.exec(line);
    assert(match, 'Invalid digest or filename');
    const [, digest, name] = match;
    assert(!files.has(name.toLowerCase()), 'Duplicate filename');
    assert.equal(sha256(join(dirname(manifest), name)), digest.toLowerCase(), name);
    files.add(name.toLowerCase());
  }
  const setup = [...files].filter(s => /^trail-(?:preview-)?\d+\.\d+\.\d+[\w.-]*-windows-x64-setup\.exe$/.test(s));
  assert.equal(setup.length, 1, 'Expected one setup executable');
  assert(files.has(setup[0].replace(/-setup\.exe$/, '-portable.exe')), 'Missing matching portable executable');
  return files.size;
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
  else if (mode === '--preview' && !manifest) checkPreview();
  else if (mode === '--preview-pi' && !manifest) {
    assert(process.env.FINAGENT_PI_ARGS?.trim(), 'Missing explicit FINAGENT_PI_ARGS');
    const { readDefaultPiArgs } = await import('../../packages/shared/src/agent/pi-rpc-client');
    checkPreviewPi(readDefaultPiArgs());
  } else throw new Error('Expected --preview, --preview-pi or --verify path/to/SHA256SUMS.txt');
}
