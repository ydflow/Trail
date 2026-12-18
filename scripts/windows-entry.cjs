// Copied to src/main in the Windows ASAR. Select the profile before loading the kernel.
const fs = require('node:fs');
const path = require('node:path');

function previewProfile(root, deskBeta = false) {
  if (!path.isAbsolute(root) || /^[\\/]{2}/.test(root)) throw new Error('Expected a local preview root.');
  const base = path.join(root, deskBeta ? 'Trail Beta' : 'Trail Preview');
  const profile = path.join(base, 'profile-v2');
  for (const dir of [base, profile]) {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.lstatSync(dir).isSymbolicLink()) throw new Error('Linked preview profile.');
  }
  const marker = path.join(profile, 'trail-profile.json');
  if (!fs.readdirSync(profile).length) {
    fs.writeFileSync(marker, JSON.stringify({ format: 2 }), { flag: 'wx' });
  }
  if (!fs.lstatSync(marker).isFile() || JSON.parse(fs.readFileSync(marker, 'utf8')).format !== 2) {
    throw new Error('Unsupported preview profile. Use a new folder or a verified migration.');
  }
  return profile;
}

function start() {
  const { app } = require('electron');
  const env = process.env;
  const { name } = require('../../package.json');
  const beta = name === 'trail-beta';
  if (beta || name === 'trail-preview') {
    const profile = previewProfile(env.TRAIL_PREVIEW_ROOT || app.getPath('appData'), beta);
    app.setPath('userData', profile);
    app.setPath('sessionData', profile);
    // Never pick up the old profile, connection file or an implicit bunx download.
    env.FINAGENT_USER_DATA_DIR = profile;
    delete env.FINAGENT_ENV_FILE;
    delete env.TRAIL_MEM0_URL;
    delete env.TRAIL_MEM0_API_KEY;
    if (env.TRAIL_PREVIEW_ENV_FILE) env.FINAGENT_ENV_FILE = env.TRAIL_PREVIEW_ENV_FILE;
    if (beta) {
      // Relative arguments resolve under resources, even with spaces in the installation path.
      env.FINAGENT_ENV_FILE = path.join(profile, 'beta.env');
      env.FINAGENT_AGENT_PROVIDER = 'pi-runtime';
      env.FINAGENT_PI_COMMAND = process.execPath;
      env.FINAGENT_PI_ARGS = './pi/node_modules/@mariozechner/pi-coding-agent/dist/cli.js --mode rpc ' +
        '--no-extensions --extension ./extensions/finagent/index.js --extension ./pi/pi-presets.mjs ' +
        '--no-skills --no-prompt-templates --no-themes --no-context-files --no-tools';
      env.PI_CODING_AGENT_DIR = path.join(profile, 'pi');
      env.PI_OFFLINE = '1';
      env.PI_SKIP_VERSION_CHECK = '1';
      env.PI_TELEMETRY = '0';
      env.DO_NOT_TRACK = '1';
      env.NO_UPDATE_NOTIFIER = '1';
    } else if (env.TRAIL_PREVIEW_PI !== '1') env.FINAGENT_AGENT_PROVIDER = 'local';
    delete env.FINAGENT_DEMO_DATA;
    delete env.FINAGENT_CHANNEL;
    delete env.FINAGENT_BUILD_SHA;
  }
  if (!env.FINAGENT_PI_COMMAND && env.APPDATA) {
    const bunx = path.join(env.APPDATA, 'npm', 'node_modules', 'bun', 'bin', 'bunx.exe');
    if (fs.existsSync(bunx)) env.FINAGENT_PI_COMMAND = bunx;
  }
  if (env.LOCALAPPDATA) {
    const cli = path.join(env.LOCALAPPDATA, 'Programs', 'longbridge');
    if (fs.existsSync(path.join(cli, 'longbridge.exe'))) env.PATH = cli + path.delimiter + (env.PATH || '');
  }
  return import('./index.js');
}

if (require.main === module) {
  Promise.resolve().then(start).catch(() => {
    console.error('Trail failed to start. Check the Windows profile and packaged resources.');
    require('electron').app.exit(1);
  });
}
module.exports = { previewProfile };
