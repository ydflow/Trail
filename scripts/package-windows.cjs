// Build the renderer, main and extensions in a clean checkout first. Never publish.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');

function windowsIdentity(source, preview, deskBeta = false) {
  if (deskBeta && preview) throw new Error('Choose one Windows channel.');
  if (deskBeta) return {
    appId: source.build.appId + '.beta2', productName: 'Trail Beta',
    name: 'trail-beta', version: '2.0.0-beta.1', channel: 'beta',
  };
  return preview
    ? { appId: source.build.appId + '.preview', productName: 'Trail Preview',
        name: 'trail-preview', version: '2.0.0-internal.1', channel: 'internal' }
    : { appId: source.build.appId + '.v2', productName: 'Trail 2',
        name: 'trail-desktop-v2', version: source.version, channel: source.trail.channel };
}

function checkTree(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const changes = git('status', '--porcelain', '--untracked-files=all');
  if (changes) {
    const sample = changes.split(/\r?\n/, 5).join(', ');
    throw new Error('Use a clean checkout including all required sources before packaging. Changed paths: ' + sample);
  }
  const skills = git('ls-files', '-z', 'skills').split('\0').filter(Boolean);
  if (!skills.includes('skills/index.json')) throw new Error('Missing tracked skill index.');
  return { sha: git('rev-parse', 'HEAD'), skills };
}

function checkResources(dir) {
  if (fs.lstatSync(dir).isSymbolicLink()) throw new Error('Linked output directory');
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.name.startsWith('.') || /\.(?:env|pem|pfx|key|db|sqlite|pdf|log|jsonl|map)$/i.test(item.name)
        || /^(credentials|auth|sessions?)\.json$/i.test(item.name) || item.isSymbolicLink()) {
      throw new Error('Unexpected private or linked build resource in ' + dir);
    }
    if (item.isDirectory()) checkResources(path.join(dir, item.name));
    else if (!item.isFile()) throw new Error('Unexpected build resource type.');
  }
}

const piModelManifest = 'node_modules/@earendil-works/pi-ai/dist/providers/data/.manifest.json';

function copyPiDependencies(runtime, pi) {
  fs.cpSync(path.join(runtime, 'node_modules'), path.join(pi, 'node_modules'), {
    recursive: true, filter(file) {
      if (path.basename(file).startsWith('.') || /\.(?:exe|map|d\.ts)$/i.test(file)) return false;
      if (file.endsWith('koffi.node') && path.basename(path.dirname(file)) !== 'win32_x64') return false;
      if (fs.lstatSync(file).isSymbolicLink()) throw new Error('Unexpected dependency link.');
      return true;
    },
  });
  checkResources(pi);
  // Pi imports this JSON at startup. Keep the general hidden-file filter strict.
  const manifest = path.join(runtime, piModelManifest);
  if (!fs.lstatSync(manifest, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Missing or linked Pi model manifest: ' + piModelManifest);
  }
  fs.copyFileSync(manifest, path.join(pi, piModelManifest), fs.constants.COPYFILE_EXCL);
}

// Install only the locked Pi runtime in a fresh project, outside the monorepo.
function stagePi(root, out) {
  const files = path.join(root, 'scripts/windows-pi');
  const runtime = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'trail-pi-deps-'));
  for (const file of ['package.json', 'bun.lock']) fs.copyFileSync(path.join(files, file), path.join(runtime, file));
  // npm's Windows shim is a .cmd file. Use the actual binary without invoking a shell.
  const npmBun = process.env.APPDATA && path.join(process.env.APPDATA, 'npm/node_modules/bun/bin/bun.exe');
  const bun = npmBun && fs.existsSync(npmBun) ? npmBun : 'bun';
  execFileSync(bun, ['install', '--frozen-lockfile', '--production', '--ignore-scripts', '--linker=hoisted'],
    { cwd: runtime, stdio: ['ignore', 'inherit', 'inherit'] });
  const pi = path.join(out, 'pi');
  fs.mkdirSync(pi);
  for (const file of ['llm-presets.json', 'pi-presets.mjs']) fs.copyFileSync(path.join(files, file), path.join(pi, file));
  copyPiDependencies(runtime, pi);
  const agent = path.join(pi, 'node_modules/@earendil-works/pi-coding-agent');
  if (require(path.join(agent, 'package.json')).version !== require(path.join(files, 'package.json')).dependencies['@earendil-works/pi-coding-agent']
      || !fs.statSync(path.join(agent, 'dist/cli.js')).isFile()) throw new Error('Wrong Pi runtime');
  // electron-builder filters a matcher root's node_modules directory.
  // Give the runtime its own matcher so its locked transitive dependencies survive.
  return [
    { from: pi, to: 'pi', filter: ['llm-presets.json', 'pi-presets.mjs'] },
    { from: path.join(pi, 'node_modules'), to: 'pi/node_modules' },
  ];
}

function prepare(root, preview, deskBeta) {
  const { sha, skills } = checkTree(root);
  const app = path.join(root, 'apps/electron');
  const electronRequire = createRequire(path.join(app, 'package.json'));
  const source = electronRequire('./package.json');
  const { appId, productName, name, version, channel } = windowsIdentity(source, preview, deskBeta);
  const target = preview ? 'Trail-Preview' : 'Trail';
  const artifact = target + '-${version}-windows-${arch}';
  const renderer = path.join(app, 'dist/renderer');
  const desktop = !preview;
  if (fs.existsSync(path.join(renderer, 'desk-preview.json')) !== desktop) {
    throw new Error('Set TRAIL_DESK_V2=1 for Windows stable and beta builds. Unset it for --preview.');
  }
  const main = ['src/main/index.js', 'src/preload/index.cjs'];
  const extensions = ['finagent/index.js', 'langsmith/index.js'];
  const required = [
    ...main, 'dist/renderer/index.html', 'dist/renderer/pdfjs/LICENSE',
    ...extensions.map(file => 'build/extensions/' + file),
    ...['pdf-worker.mjs', 'retrieval-worker.mjs', 'geometry.cjs', 'decisions.py', 'minilm-worker.mjs',
      'tokenizers.min.mjs', 'ort.node.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm',
      'onnxruntime-LICENSE', 'tokenizers-LICENSE']
      .map(file => 'build/filings/' + file),
  ];
  for (const file of required) {
    if (!fs.lstatSync(path.join(app, file)).isFile()) throw new Error('Missing build output ' + file);
  }
  for (const dir of [renderer, path.join(app, 'build/filings'), path.join(app, 'build/extensions')]) {
    checkResources(dir);
  }

  // Always stage into an empty directory. Never copy ignored files from skills/.
  const stage = path.join(root, 'artifacts/release-v' + version);
  fs.mkdirSync(stage, { recursive: true });
  const out = fs.mkdtempSync(path.join(stage, 'windows-'));
  const appDir = path.join(out, 'app');
  const resources = path.join(out, 'skills');
  for (const rel of skills) {
    if (/\.test\./.test(rel)) continue;
    const sourcePath = path.join(root, rel);
    if (fs.realpathSync(sourcePath) !== sourcePath || !fs.lstatSync(sourcePath).isFile()) {
      throw new Error('Unexpected linked skill.');
    }
    const dest = path.join(out, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(sourcePath, dest);
  }
  checkResources(resources);
  for (const rel of main) {
    const dest = path.join(appDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(app, rel), dest);
  }
  const pkg = {
    name, version, author: 'ydflow', description: 'Trail · 研迹 — AI investment research desktop',
    type: 'module', main: 'src/main/windows-entry.cjs', private: true,
    trail: { channel, buildSha: sha, sourceVersion: source.version, packagingRevision: 'windows.5' },
  };
  fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify(pkg, null, 2));
  fs.copyFileSync(path.join(root, 'scripts/windows-entry.cjs'), path.join(appDir, pkg.main));
  fs.cpSync(renderer, path.join(appDir, 'dist/renderer'), { recursive: true });
  const config = {
    appId, productName, electronVersion: electronRequire('electron/package.json').version,
    electronDist: path.join(path.dirname(electronRequire.resolve('electron/package.json')), 'dist'),
    directories: { output: path.join(root, 'dist/windows-v' + version), buildResources: path.join(app, 'assets') },
    // The process bundles are self-contained. Do not let the builder walk up
    // to the workspace lockfile and silently include Vite and its native tools.
    files: ['package.json', ...main, pkg.main, 'dist/renderer/**/*', '!node_modules/**/*'],
    extraResources: [
      { from: path.join(root, 'docs/third-party/lobe-icons-LICENSE.txt'), to: 'licenses/lobe-icons.txt' },
      { from: path.join(root, 'docs/third-party/magpie-LICENSE.txt'), to: 'licenses/magpie.txt' },
      { from: resources, to: 'skills' },
      ...(desktop ? stagePi(root, out) : []),
      { from: path.join(app, 'build/extensions'), to: 'extensions', filter: extensions },
      { from: path.join(app, 'build/filings'), to: 'filings' },
    ],
    asar: true, npmRebuild: false, toolsets: { winCodeSign: '1.1.0' },
    win: {
      target: ['nsis', 'portable'].map(target => ({ target, arch: ['x64'] })),
      icon: path.join(root, 'packages/ui/src/assets/trail-logo.png'),
      artifactName: artifact + '.${ext}', requestedExecutionLevel: 'asInvoker',
    },
    nsis: {
      oneClick: false, perMachine: false, allowElevation: false, allowToChangeInstallationDirectory: true,
      createDesktopShortcut: false, createStartMenuShortcut: !preview,
      shortcutName: productName,
      deleteAppDataOnUninstall: false, runAfterFinish: false, artifactName: artifact + '-setup.${ext}',
    },
    portable: { requestExecutionLevel: 'user', artifactName: artifact + '-portable.${ext}' },
  };
  const file = path.join(out, 'electron-builder.json');
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
  return { appDir, sha, version, electronVersion: config.electronVersion, config: file };
}

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const args = process.argv.slice(2);
  if (args.some(arg => !['--preview', '--desk-beta', '--prepare-only'].includes(arg))) throw new Error('Unknown packaging option');
  const prepared = prepare(root, args.includes('--preview'), args.includes('--desk-beta'));
  console.log(JSON.stringify(prepared, null, 2));
  if (!args.includes('--prepare-only')) {
    const electronRequire = createRequire(path.join(root, 'apps/electron/package.json'));
    execFileSync(process.execPath, [
      electronRequire.resolve('electron-builder/cli.js'), '--projectDir', prepared.appDir,
      '--config', prepared.config, '--win', '--x64', '--publish', 'never',
    ], { cwd: root, stdio: 'inherit', env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' } });
    if (!args.includes('--preview')) {
      const rootDir = path.join(root, 'dist/windows-v' + prepared.version, 'win-unpacked/resources/pi');
      for (const file of ['llm-presets.json', 'pi-presets.mjs', 'node_modules/@earendil-works/pi-coding-agent/dist/cli.js', piModelManifest]) {
        if (!fs.statSync(path.join(rootDir, file)).isFile()) throw new Error('Missing packaged runtime file ' + file);
      }
    }
  }
}

module.exports = { prepare, windowsIdentity, checkTree, checkResources, copyPiDependencies };
