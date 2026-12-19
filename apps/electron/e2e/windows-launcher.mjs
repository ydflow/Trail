// Exercise the two Windows source-launcher choices without using the operator's profile.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';
import { resolveElectronBinary } from './electron-harness.mjs';
import { researchControls } from './offline-harness.mjs';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(desktop, '../..');
const entry = join(desktop, 'launcher/start.cjs');
const home = mkdtempSync(join(tmpdir(), 'trail-launch-'));
const output = process.env.TRAIL_TEST_OUTPUT || home;
mkdirSync(output, { recursive: true });
const env = {
  ...Object.fromEntries(['SystemRoot', 'SystemDrive', 'WINDIR', 'COMSPEC', 'PATHEXT'].map(k => [k, process.env[k]])),
  TEMP: home, TMP: home, HOME: home, APPDATA: home, LOCALAPPDATA: home, USERPROFILE: home, PATH: home,
  FINAGENT_E2E_HIDDEN: '1', FINAGENT_ENV_FILE: join(home, 'not-a-profile.env'), DEEPSEEK_API_KEY: 'synthetic',
};
const launch = args => _electron.launch({
  executablePath: resolveElectronBinary(desktop, root), cwd: root, env,
  args: [...args, '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--proxy-server=http://127.0.0.1:1', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});

async function pick(action, screenshot = false) {
  const app = await launch([entry]);
  try {
    const page = await app.firstWindow();
    await page.getByRole('heading', { name: '选择启动方式' }).waitFor();
    assert.equal(await page.getByRole('link').count(), 2);
    assert.ok(await page.locator('img').evaluate(img => img.complete && img.naturalWidth > 0));
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), false);
    if (screenshot) await researchControls(app, page, output).capture('launcher');
    // Keep Playwright attached across the handoff. Launch exactly the requested arguments below.
    await app.evaluate(({ app }) => {
      app.relaunch = opts => { globalThis.requested = opts.args; };
      app.once('before-quit', e => { if (globalThis.requested) e.preventDefault(); });
    });
    await action(page);
    await app.evaluate(async () => {
      for (let i = 0; i < 100 && !globalThis.requested; i++) await new Promise(resolve => setTimeout(resolve, 20));
    });
    const args = await app.evaluate(() => globalThis.requested);
    assert.equal(args?.[0], entry);
    return args;
  } finally { await app.close(); }
}

async function verify(args, demo) {
  assert.equal(args[1], demo ? '--trail-showcase' : '--workspace');
  const app = await launch(args);
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(15000);
    const profile = join(home, demo ? '研迹2.0-宣传演示' : '研迹2.0');
    const info = await app.evaluate(({ app }) => ({
      data: app.getPath('userData'), session: app.getPath('sessionData'), file: process.env.FINAGENT_ENV_FILE,
      inherited: !!process.env.DEEPSEEK_API_KEY,
    }));
    assert.deepEqual(info, { data: profile, session: profile, file: join(profile, demo ? 'demo.env' : 'trail.env'), inherited: !demo });
    await page.getByTestId('desktop').waitFor();
    assert.equal(new URL(page.url()).hash, demo ? '#showcase' : '#workspace');
    assert.equal(await page.getByTestId('sample-desk').count(), demo ? 1 : 0);
    await researchControls(app, page, output).capture(demo ? 'demo' : 'workspace');
    await page.getByTestId('desktop-nav-entry').click();
    if (demo) await page.locator('.tour-question').waitFor();
    else await page.getByTestId('desktop-welcome').waitFor();
    assert.equal(await page.locator('.tour-canvas').count(), demo ? 1 : 0);
    console.log('PASS', args[1], 'isolated profile, desktop, new research');
  } finally { await app.close(); }
}

await verify(await pick(page => page.getByRole('link', { name: /宣传演示/ }).click({ noWaitAfter: true }), true), true);
await verify(await pick(page => page.keyboard.press('2')), false);
