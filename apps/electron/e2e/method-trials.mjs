// Real Electron UI, isolated fixture profile. The offline drill uses synthetic statements only.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT);
mkdirSync(output, { recursive: true });
const save = (name, data) => writeFileSync(join(output, name + '.json'), JSON.stringify(data, null, 2));
const profile = testProfile();
const layout = {};
const snapshots = {};
let method;

async function session(label, verify) {
  const { application, page } = await launchOffline(profile);
  const { capture, resize, research } = researchControls(application, page, output);
  const id = name => page.getByTestId(name);
  const ready = () => page.locator('[data-testid=method-trial][data-state=ready]').waitFor({ timeout: 60000 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const trial = (set, patch) => page.evaluate(input => window.electronAPI.evaluation.methodTrial(input),
    { action: 'latest', set, methodId: method?.id, ...patch });
  async function shot(name) {
    await capture(name);
    const bounds = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.td-rail,.td-main,.td-bar,.td-assistant,.td-scroll,.mt-drill,.mt-table,.mt-charts,.mt-bar,.mt-side,.mt-modal,.lm,.lm-rule,.lm-row,.lm-panel,.lm-fields')];
      return { size: [innerWidth,innerHeight], dark: document.documentElement.classList.contains('dark'),
        columns: nodes.filter(n => n.matches('.td-rail,.td-main,.td-assistant')).map(n => n.getBoundingClientRect().width),
        overflow: nodes.filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map(n => n.className) };
    });
    console.log('Capture', name);
    layout[name] = bounds;
    save('layout', layout);
    assert.deepEqual(bounds.overflow, []);
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }
  try {
    await resize(1536,960);
    if (label === 'run') {
      await id('enable-trail-desktop').waitFor();
      if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
      await id('enable-trail-desktop').click();
    }
    await id('desktop').waitFor();
    await verify({ page, id, research, resize, ready, trial, shot });
    assert.deepEqual(errors, []);
    console.log('PASS', label);
  } catch (error) {
    await capture('failure-' + label).catch(() => undefined);
    console.error(errors, (await page.locator('body').innerText()).slice(-750));
    throw error;
  } finally {
    const audit = await closeOffline(application);
    assert.equal(audit.localDecisions ?? 0, 0);
  }
}

await session('run', async ({ page, id, research, resize, ready, trial, shot }) => {
  await id('desktop-nav-evaluation').click();
  await id('open-method-trial').click();
  await ready();
  await shot('19-empty');
  await id('trial-library').click();
  await page.locator('[data-testid=method-new]:enabled').waitFor();
  await id('method-new').press('Enter');
  await id('method-skip').selectOption('confirmed');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  assert.deepEqual(await research('methods', { action: 'list' }), []);
  await id('method-new').click();
  await id('method-skip').selectOption('direct');
  await id('method-save').press('Enter');
  await id('method-version').waitFor();
  [method] = await research('methods', { action: 'list' });
  assert.equal(method.state, 'draft');
  await id('method-delete').click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  assert.equal((await research('methods', { action: 'list' })).length, 1);
  await id('method-trial').press('Enter');
  await ready();
  await shot('19-ready');
  for (const set of ['development', 'regression', 'regression']) {
    await id('trial-' + set).click();
    await ready();
    const previous = snapshots[set];
    await id('trial-run').click();
    await id('trial-report').waitFor({ timeout: 60000 });
    await ready();
    const { ok, data } = await trial(set);
    assert.ok(ok);
    assert.equal(data.set, set);
    assert.equal(data.eligible, false);
    assert.equal(data.sealed, true);
    assert.deepEqual(data.errors, {});
    assert.equal(data.id, await id('trial-report').getAttribute('data-id'));
    assert.equal(data.cases.length, 8);
    assert.ok(data.cases.every(c => c.observations.length === 3 && c.observations.every(o => o.runs.length === 2)));
    assert.ok(data.metrics.every(m => m.valid === 8 && m.stable === 8 && m.cost === 0));
    if (previous) {
      assert.notEqual(previous.id, data.id);
      assert.deepEqual(previous.config, data.config);
      assert.deepEqual(previous.metrics.map(({p95, ...rest}) => rest), data.metrics.map(({p95, ...rest}) => rest));
    }
    snapshots[set] = data;
    save(previous ? 'regression-repeat' : set, data);
    console.log(set, data.metrics.map(m => [m.arm, m.recalled, m.required, m.correct, m.unsupported, m.p95]));
    await shot(previous ? '19-trial' : '19-' + set);
  }
  assert.notEqual(snapshots.development.config.snapshot, snapshots.regression.config.snapshot);
  await id('trial-settings').click();
  await id('trial-config').waitFor();
  await shot('19-config');
  await page.keyboard.press('Escape');
  await id('trial-definitions').click();
  await shot('19-definitions');
  await page.keyboard.press('Escape');
  for (const key of ['recalled','retained','cited','correct','missed','blocked','unsupported','stable','p95','cost','invalid']) {
    await id('trial-metric-' + key).click();
    await id('trial-definition').waitFor();
    assert.match(await id('trial-definition').innerText(), /分母/);
    await id('trial-case-R6').click();
    assert.equal(await id('trial-answer').count(), 3);
    if (key === 'blocked') await shot('19-block');
    await page.keyboard.press('Escape');
  }
  await id('trial-failure-R1').click();
  await id('trial-answers').waitFor();
  await shot('19-answers');
  await page.keyboard.press('Escape');
  await id('trial-sealed').click();
  await id('trial-locked').waitFor();
  assert.equal(await id('trial-run').count(), 0);
  assert.equal((await trial('sealed', { action: 'run' })).ok, false);
  assert.equal((await trial('development', { expected: 'deny' })).ok, false);
  await shot('19-sealed');
  await id('trial-regression').click();
  await ready();
  await resize(900, 700);
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await shot('19-narrow-dark');
  await id('trial-chart-recalled').press('Enter');
  await id('trial-definition').waitFor();
  await shot('19-narrow-cases');
  await page.keyboard.press('Escape');
  await id('desktop-nav-settings').click();
  await page.getByRole('combobox', { name: '语言' }).click();
  await page.getByRole('option', { name: 'English' }).click();
  await id('desktop-nav-methods').click();
  await id('method-version').waitFor();
  await shot('18-english');
  await id('method-trial').click();
  await ready();
  await id('trial-report').waitFor();
  await shot('19-english');
  assert.equal((await research('methods', {action:'list'}))[0].state, 'draft');
});
await session('restart', async ({ id, ready, trial, research, shot }) => {
  await id('desktop-nav-evaluation').click();
  await id('open-method-trial').click();
  await ready();
  await id('trial-regression').click();
  await ready();
  assert.equal(await id('trial-report').getAttribute('data-id'), snapshots.regression.id);
  await shot('19-restart');
  await research('methods', { action: 'delete', id: method.id });
  assert.equal((await trial('regression')).ok, false);
  await id('trial-run').click();
  await id('method-trial').page().locator('[data-testid=method-trial][data-state=error]').waitFor();
  assert.equal(await id('trial-report').count(), 0);
  await shot('19-denied');
});
console.log('PASS', Object.keys(layout).length, 'method and evaluation states');
