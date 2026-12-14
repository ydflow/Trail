import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { resolveElectronBinary } from './electron-harness.mjs';
import { seedLocale } from './seed-locale.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, '..');
const repoRoot = resolve(appRoot, '../..');

export function testProfile(locale = 'zh-CN') {
  const root = mkdtempSync(join(tmpdir(), 'trail-offline-'));
  const profile = join(root, 'profile');
  mkdirSync(profile);
  seedLocale(profile, locale);
  writeFileSync(join(profile, 'onboarding.json'), JSON.stringify({ completed: true }));
  return profile;
}

export async function launchOffline(profile) {
  const home = dirname(profile);
  const envFile = join(home, 'fixture.env');
  writeFileSync(envFile, 'TRAIL_OFFLINE_PROBE=isolated\n');
  const system = ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'DISPLAY', 'XAUTHORITY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR'];
  const application = await electron.launch({
    executablePath: resolveElectronBinary(appRoot, repoRoot),
    args: [join(here, 'offline-main.mjs'), '--disable-gpu', '--disable-background-networking',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:1'],
    cwd: repoRoot,
    env: {
      ...Object.fromEntries(system.filter(k => process.env[k]).map(k => [k, process.env[k]])),
      PATH: home, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home,
      TMPDIR: home, TEMP: home, TMP: home, TEST_NODE: process.execPath,
      FINAGENT_AGENT_PROVIDER: 'local', FINAGENT_FORCE_PROD_LOAD: '1',
      FINAGENT_E2E: '1', FINAGENT_E2E_HIDDEN: '1',
      FINAGENT_USER_DATA_DIR: profile, FINAGENT_ENV_FILE: envFile,
    },
    timeout: 30000,
  });
  try {
    const page = await application.firstWindow();
    page.setDefaultTimeout(12000);
    await page.waitForFunction(() => Boolean(window.electronAPI?.research));
    const info = await application.evaluate(({ app, screen }) => ({
      userData: app.getPath('userData'), sessionData: app.getPath('sessionData'),
      probe: process.env.TRAIL_OFFLINE_PROBE, electron: process.versions.electron,
      chromium: process.versions.chrome, scale: screen.getPrimaryDisplay().scaleFactor,
    }));
    assert.equal(info.userData, profile);
    assert.equal(info.sessionData, profile);
    assert.equal(info.probe, 'isolated');
    console.log('Isolated launch', { ...info, userData: profile.slice(tmpdir().length), sessionData: 'same as userData' });
    return { application, page };
  } catch (error) {
    await application.close();
    throw error;
  }
}

export async function closeOffline(application, probes = 0) {
  const audit = await application.evaluate(() => globalThis.offlineAudit);
  await application.close();
  console.log('Synthetic CLI only', audit);
  assert.equal(audit.network, probes);
  assert.equal(audit.rejectedCommands, 0);
  return audit;
}
