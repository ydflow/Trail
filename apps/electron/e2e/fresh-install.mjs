import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { _electron as electron } from 'playwright-core';
import { assertNoBundledLongBridge } from './longbridge-package.mjs';
import { closeOffline, offlineOptions, testProfile } from './offline-harness.mjs';

function macBinary() {
  const dist = resolve(import.meta.dirname, '../../../dist/electron');
  const { build: { productName } } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8'));
  const candidates = readdirSync(dist).filter(dir => dir.startsWith('mac')).map(dir =>
    join(dist, dir, productName + '.app', 'Contents', 'MacOS', productName)).filter(file => existsSync(file));
  assert.equal(candidates.length, 1, 'Expected one macOS app or an explicit executable argument');
  return candidates[0];
}

const target = process.argv[2];
const packaged = target === '--built' ? undefined : target ? resolve(target) : macBinary();
if (packaged) {
  const base = process.platform === 'darwin' ? dirname(dirname(packaged)) : dirname(packaged);
  assert.ok(existsSync(join(base, process.platform === 'darwin' ? 'Resources' : 'resources', 'app.asar')));
  assertNoBundledLongBridge(base);
}
const profile = testProfile('en-US', { fresh: true });
const options = offlineOptions(profile, { offline: true, packaged });
for (const restart of [false, true]) {
  const app = await electron.launch(options);
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(20000);
    const state = await app.evaluate(({ app }) => ({
      name: app.getName(), packaged: app.isPackaged, path: app.getPath('userData'), session: app.getPath('sessionData'),
    }));
    const preview = state.name === 'Trail Preview' || state.name === 'trail-preview';
    assert.equal(state.packaged, Boolean(packaged));
    assert.equal(state.path, preview ? join(dirname(profile), 'Trail Preview', 'profile-v2') : profile);
    assert.equal(state.session, state.path);
    await page.waitForFunction(() => Boolean(window.electronAPI?.onboarding));
    const flag = () => page.evaluate(() => window.electronAPI.onboarding.getCompleted());
    assert.deepEqual(await flag(), { ok: true, data: restart });
    const overlay = page.getByTestId('onboarding-overlay');
    const wizard = overlay.getByTestId('onboarding-wizard');
    if (!restart) {
      await wizard.waitFor();
      const next = wizard.getByTestId('onboarding-continue');
      assert.ok(await next.isDisabled());
      await wizard.getByTestId('disclaimer-accept').check();
      assert.ok(await next.isEnabled());
      await next.click();
      await wizard.getByText(/Connect AI|连接 AI/i).first().waitFor();
      await wizard.getByTestId('onboarding-skip').click();
      await overlay.waitFor({ state: 'detached' });
      await page.waitForFunction(async () => (await window.electronAPI.onboarding.getCompleted()).data === true);
      // Isolate the host's persisted flag from the renderer mirror on restart.
      await page.evaluate(() => localStorage.removeItem('trail.onboarding.completed.v1'));
    }
    await page.getByTestId('finance-workspace').waitFor();
    assert.equal(await overlay.count(), 0);
    assert.deepEqual(await flag(), { ok: true, data: true });
    console.log('PASS', packaged ? 'packaged' : 'built', restart ? 'persistent host flag' : 'disclaimer, connect step and skip');
  } finally {
    if (packaged) await app.close();
    else await closeOffline(app);
  }
}
