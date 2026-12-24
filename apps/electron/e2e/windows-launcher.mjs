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

// A fresh personal profile must remain useful without credentials, a report or a feed.
async function checkFirstUse(app, page) {
  const id = key => page.getByTestId(key);
  const { resize, capture, research } = researchControls(app, page, output);
  const open = async key => {
    await id('desktop-nav-' + key).click();
    await id(key + '-start').waitFor();
    assert.doesNotMatch(await id(key + '-start').innerText(), /workspaceStart\./);
    assert.equal(await page.locator('.td-main').evaluate(el => el.scrollWidth > el.clientWidth + 1), false, key);
  };
  await id('desk-start').waitFor();
  assert.equal(await page.locator('.td-quote').count(), 0);
  await id('start-sample').click();
  await id('sample-desk').waitFor();
  await id('exit-sample').click();
  await id('desk-start').waitFor();
  for (const key of ['archive', 'tasks', 'methods', 'portfolio', 'evaluation', 'discover']) await open(key);
  assert.equal(await id('study-result').count(), 0);
  await id('study-missing').click();
  assert.equal(await id('study-missing').getAttribute('aria-expanded'), 'true');
  await open('thesis');
  await open('graph');
  assert.match(await id('graph-start').innerText(), /600519\.SH/);
  await id('graph-topic-profit').press('Enter');
  assert.equal(await id('graph-topic-profit').getAttribute('aria-pressed'), 'true');
  const question = await page.locator('.gs-compose p').innerText();
  await resize(1100, 730);
  await capture('graph-start');
  assert.equal(await page.locator('.td-scroll').evaluate(el => el.scrollWidth > el.clientWidth + 1), false);
  await id('graph-start-research').click();
  await id('desktop-welcome').waitFor();
  await id('disclaimer-accept').press('Space');
  await id('entry-question').waitFor();
  assert.equal(await id('entry-question').inputValue(), question);
  assert.equal(await id('entry-ticker').inputValue(), '600519.SH');
  await id('entry-question').fill('保留未完成的问题');
  await open('graph');
  await id('graph-topic-inventory').click();
  await id('graph-start-research').click();
  assert.equal(await id('entry-question').inputValue(), '保留未完成的问题');
  assert.equal((await research('listRuns')).length, 0);
  assert.equal((await research('listReportVersions', {})).length, 0);
  console.log('PASS empty workspace, isolated samples, question, symbol, draft and no automatic runs');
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
    if (!demo) await page.getByTestId('desk-start').waitFor();
    await researchControls(app, page, output).capture(demo ? 'demo' : 'workspace');
    if (demo) {
      await page.getByTestId('desktop-nav-entry').click();
      await page.locator('.tour-question').waitFor();
    } else await checkFirstUse(app, page);
    assert.equal(await page.locator('.tour-canvas').count(), demo ? 1 : 0);
    console.log('PASS', args[1], 'isolated profile, desktop, new research');
  } finally { await app.close(); }
}

await verify(await pick(page => page.getByRole('link', { name: /宣传演示/ }).click({ noWaitAfter: true }), true), true);
await verify(await pick(page => page.keyboard.press('2')), false);
