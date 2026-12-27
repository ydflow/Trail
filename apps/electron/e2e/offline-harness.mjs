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

export function testProfile(locale = 'zh-CN', { fresh = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'trail-offline-'));
  const profile = join(root, 'profile');
  mkdirSync(profile);
  seedLocale(profile, locale);
  if (!fresh) writeFileSync(join(profile, 'onboarding.json'), JSON.stringify({ completed: true }));
  return profile;
}

export function offlineOptions(profile, { notes = false, decisions = false, showcase = false, demoOnly = false, visible = false, offline = false, packaged } = {}) {
  const home = dirname(profile);
  const envFile = join(home, 'fixture.env');
  writeFileSync(envFile, 'TRAIL_OFFLINE_PROBE=isolated\n');
  const system = ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'DISPLAY', 'XAUTHORITY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR'];
  return {
    executablePath: packaged ?? resolveElectronBinary(appRoot, repoRoot),
    args: [...(packaged ? [] : [join(here, 'offline-main.mjs')]), ...(showcase ? ['--trail-showcase'] : []), '--disable-gpu', '--disable-background-networking',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:1'],
    cwd: packaged ? home : repoRoot,
    env: {
      ...Object.fromEntries(system.filter(k => process.env[k]).map(k => [k, process.env[k]])),
      ...(decisions && { TRAIL_DECISION_PYTHON: process.env.TRAIL_DECISION_PYTHON,
        TRAIL_DECISION_DIR: process.env.TRAIL_DECISION_DIR }),
      PATH: home, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home,
      TMPDIR: home, TEMP: home, TMP: home, TEST_NODE: process.execPath,
      FINAGENT_AGENT_PROVIDER: 'local', FINAGENT_FORCE_PROD_LOAD: '1',
      FINAGENT_E2E: '1', FINAGENT_E2E_HIDDEN: visible ? '0' : '1',
      ...(demoOnly && { FINAGENT_DEMO_DATA: '1' }),
      ...((demoOnly || offline) && { TRAIL_OFFLINE_NO_MARKET: '1' }),
      ...(packaged && { TRAIL_PREVIEW_ROOT: home, TRAIL_PREVIEW_ENV_FILE: envFile }),
      ...(notes && { TRAIL_MEM0_URL: 'http://127.0.0.1:1' }), // network guard fails any actual request
      FINAGENT_USER_DATA_DIR: profile, FINAGENT_ENV_FILE: envFile,
    },
    timeout: 30000,
  };
}

export async function launchOffline(profile, options) {
  const application = await electron.launch(offlineOptions(profile, options));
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

// Native capture works in hidden Electron windows where page.screenshot can stall.
export function researchControls(application, page, output) {
  async function research(method, input) {
    const response = await page.evaluate(([method, input]) => window.electronAPI.research[method](input), [method, input]);
    assert.equal(response.ok, true, response.error?.message);
    return response.data;
  }

  async function resize(width, height) {
    await application.evaluate(({ BrowserWindow }, [w, h]) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.webContents.setBackgroundThrottling(false);
      win.setContentSize(w, h);
    }, [width, height]);
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
  }

  async function capture(name) {
    await page.mouse.move(1, 1);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled(document.getAnimations()
        .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map(animation => animation.finished));
    });
    const png = await application.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const [width, height] = win.getContentSize();
      const snap = () => win.webContents.capturePage({ x: 0, y: 0, width, height }, { stayHidden: true, stayAwake: true });
      await snap();
      await win.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
      return (await snap()).toPNG().toString('base64');
    });
    assert.ok(png.length > 1000);
    writeFileSync(join(output, name + '.png'), Buffer.from(png, 'base64'));
  }

  return { research, resize, capture };
}
