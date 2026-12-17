// Run after bun run build. The production replay runner reads only the synthetic development set.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT);
mkdirSync(output, { recursive: true });
const profile = testProfile();
const combinations = process.argv.includes('--combinations');
const layout = {};
const save = (name, value) => writeFileSync(join(output, name + '.json'), JSON.stringify(value, null, 2));
let method, paused, final;
async function session(name, check) {
  const { application, page } = await launchOffline(profile);
  const { capture, resize, research } = researchControls(application, page, output);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const id = key => page.getByTestId(key);
  const state = value => page.locator('[data-testid=desktop-lab][data-state=' + value + ']').waitFor({ timeout: 120000 });
  const read = (patch = {}) => page.evaluate(input => window.electronAPI.evaluation.lab(input),
    { action: 'load', methodId: method?.id, combinations, ...patch });
  const shot = async key => {
    await capture(key);
    const metrics = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.td-main,.td-scroll,.td-rail,.td-bar,.el,.el-box,.el-title,.el-tabs,.el-modal,.lm,.mt-drill,.ec-aside,.ec-results,.ec-combo')];
      return { width: innerWidth, height: innerHeight, scale: devicePixelRatio, dark: document.documentElement.classList.contains('dark'),
        sizes: Object.fromEntries(boxes.slice(0,5).map(n => [n.className, n.clientWidth])),
        overflow: boxes.filter(n => n.clientWidth && n.scrollWidth > n.clientWidth+1).map(n => n.className) };
    });
    layout[key] = metrics;
    save('layout', layout);
    console.log('Capture', key);
    assert.deepEqual(metrics.overflow, []);
    assert.equal(await id('error-boundary-fallback').count(), 0);
  };
  try {
    await resize(1536,960);
    if (name === 'start') {
      await id('enable-trail-desktop').waitFor();
      if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
      await id('enable-trail-desktop').click();
    }
    await id('desktop').waitFor();
    await check({ id, page, state, resize, shot, research, read });
    assert.deepEqual(errors, []);
    console.log('PASS', name);
  } catch (error) {
    await capture('failed-' + name).catch(() => undefined);
    console.error(errors, (await page.locator('body').innerText()).slice(-650));
    throw error;
  } finally { await closeOffline(application); }
}

if (combinations) await searchComponents();
else {
  await session('start', startMethods);
  await session('resume', resumeMethods);
}
console.log('PASS', Object.keys(layout).length, 'states');

async function startMethods({ id, page, state, read, research, shot }) {
  await id('desktop-nav-methods').click();
  await page.locator('[data-testid=method-new]:enabled').waitFor();
  await id('method-new').press('Enter');
  await id('method-save').click();
  await id('method-version').waitFor();
  [method] = await research('methods', { action: 'list' });
  await shot('18-source');
  await id('method-trial').click();
  await id('trial-run').waitFor();
  await shot('19-ready');
  await id('trial-lab').click();
  await state('empty');
  assert.equal((await read({ set: 'sealed' })).ok, false);
  assert.equal((await read({ action: 'start', seed: 3, scorer: 'custom' })).ok, false);
  await shot('23-empty');
  await id('lab-new').click();
  await id('lab-seed').fill('-1');
  await id('lab-start').click();
  assert.equal((await read()).data.run, null);
  await page.keyboard.press('Escape');
  await id('lab-new').click();
  await shot('23-setup');
  await id('lab-start').click();
  await state('running');
  await page.waitForFunction(() => document.querySelector('[data-testid=desktop-lab]')?.innerText.includes('已完成 2 次') || document.querySelector('[data-testid=lab-metrics]'));
  await id('lab-pause').press('Enter');
  await state('paused');
  paused = (await read()).data.run;
  assert.ok(paused.candidates[0].traces.length > 0);
  assert.equal((await read({ action: 'advance', id: paused.id, revision: 0 })).ok, false);
  await shot('23-paused');
}

async function resumeMethods({ id, page, state, read, research, resize, shot }) {
  await id('desktop-nav-methods').click();
  await id('method-version').waitFor();
  await id('method-lab').click();
  await state('paused');
  assert.deepEqual((await read()).data.run, paused);
  await id('lab-continue').click();
  await state('running');
  await shot('23-running');
  await state('complete');
  final = (await read()).data.run;
  save('run', final);
  assert.deepEqual(final.candidates[0].traces.slice(0,paused.candidates[0].traces.length), paused.candidates[0].traces);
  assert.equal(final.candidates[0].reason, 'baseline');
  assert.equal(final.eligible, false);
  assert.equal(final.sealed, true);
  assert.ok(final.candidates.some(c => c.generation >= 2 && c.metrics));
  assert.equal(final.candidates.flatMap(c => c.traces).length, new Set(final.candidates.flatMap(c => c.traces.map(r => r.runId))).size);
  await shot('23-overview');
  await id('lab-point-1').press('Enter');
  assert.equal(await id('lab-trace').count(), 2);
  await shot('23-lineage');
  await id('trace-D3').click();
  await id('lab-trace').first().locator('summary').click();
  await shot('23-trace');
  await page.keyboard.press('Escape');
  await id('lab-gate-0').click();
  await id('lab-detail').waitFor();
  await shot('23-duplicate');
  await page.keyboard.press('Escape');
  await id('lab-candidate').selectOption('C01');
  await id('lab-limits').click();
  await id('lab-conditions').waitFor();
  await shot('23-settings');
  await page.keyboard.press('Escape');
  await id('lab-history').click();
  await id('lab-inventory').waitFor();
  await shot('23-history');
  await id('lab-rerun').click();
  await state('running');
  await id('lab-pause').press('Enter');
  await state('paused');
  const fresh = (await read()).data;
  assert.equal(fresh.history.length, 2);
  assert.equal(fresh.run.manifest.seed, final.manifest.seed);
  assert.notEqual(fresh.run.id, final.id);
  await id('lab-history').click();
  await id('lab-record').last().click();
  await state('complete');
  assert.equal(await id('desktop-lab').getAttribute('data-id'), final.id);
  await id('lab-compare').click();
  await id('lab-comparison').locator('article').last().waitFor();
  assert.match(await id('lab-comparison').innerText(), /C01/);
  await shot('19-lab');
  await id('lab-back').click();
  await state('complete');
  await resize(900,700);
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await shot('23-narrow-dark');
  await id('lab-lineage').click();
  await id('lab-detail').waitFor();
  await shot('23-detail-dark');
  await page.keyboard.press('Escape');
  await id('desktop-nav-settings').click();
  await page.getByRole('combobox', { name: '语言' }).click();
  await page.getByRole('option', { name: 'English' }).click();
  await id('desktop-nav-lab').click();
  await state('complete');
  await shot('23-english');
  assert.equal((await research('methods', { action: 'list' }))[0].state, 'draft');
  await research('methods', { action: 'delete', id: method.id });
  assert.equal((await read()).ok, false);
  await id('lab-history').click();
  await id('lab-rerun').click();
  await state('error');
  assert.equal(await id('lab-metrics').count(), 0);
  await shot('23-denied');
  await id('lab-builtin').click();
  await state('empty');
}

async function searchComponents() {
  await session('start', async ({ id, page, state, read, shot }) => {
    await id('desktop-nav-lab').click();
    await state('empty');
    await id('lab-search').press('Enter');
    await page.locator('[data-mode=combinations] [data-testid=combo-conditions]').waitFor();
    await state('empty');
    assert.equal((await read({ action: 'start', seed: 3, combinations: { tool: 'network' } })).ok, false);
    assert.equal((await read({ action: 'start', seed: 3, ranker: 'custom' })).ok, false);
    await shot('24-empty');
    await id('lab-new').click();
    await page.keyboard.press('Escape');
    assert.equal((await read()).data.run, null);
    await id('lab-new').click();
    await shot('24-setup');
    await id('lab-start').click();
    await state('running');
    await id('combo-card').waitFor({ timeout: 120000 });
    await id('lab-pause').press('Enter');
    await state('paused');
    paused = (await read()).data.run;
    const partial = paused;
    assert.equal(partial.candidates.length, 5);
    assert.equal((await read({ combinations: false, id: partial.id })).ok, false);
    await shot('24-paused');
    await id('lab-overview').click();
    await state('empty');
  });
  await session('resume', async ({ id, page, state, read, resize, shot }) => {
    await id('desktop-nav-lab').click();
    await state('empty');
    await id('lab-combos').click();
    await state('paused');
    const partial = (await read()).data.run;
    assert.deepEqual(partial, paused);
    await id('lab-continue').click();
    await state('complete');
    const run = (await read()).data.run;
    save('run', run);
    // The baseline's relative rank changes when the remaining arms finish.
    assert.equal(partial.candidates[0].rank, 1);
    assert.equal(run.candidates[0].rank, 4);
    assert.deepEqual({ ...run.candidates[0], rank: 1 }, partial.candidates[0]);
    assert.ok(run.sealed && !run.eligible && !run.attempts.length);
    assert.equal(run.candidates.flatMap(c => c.traces).length, 144);
    assert.equal(await id('combo-card').getAttribute('data-id'), 'C03');
    assert.match(await id('combo-why').innerText(), /C06/);
    await shot('24-combinations');
    await id('combo-process').click();
    assert.equal(await id('lab-detail').getAttribute('data-id'), 'C06');
    await shot('24-budget');
    await id('trace-D3').click();
    assert.equal(await id('lab-question').innerText(), (await read()).data.questions.D3);
    assert.equal(await id('combo-execution').count(), 2);
    await id('lab-trace').first().locator('summary').click();
    await shot('24-trace');
    await page.keyboard.press('Escape');
    await id('combo-sort').selectOption('price');
    assert.equal(await page.locator('.ec-results-table tbody tr button').first().innerText(), 'C01');
    await id('combo-row-C06').press('Enter');
    assert.match(await id('combo-why').innerText(), /8\.5/);
    await shot('24-cost');
    await id('combo-point-C03').press('Enter');
    assert.equal(await id('combo-card').getAttribute('data-id'), 'C03');
    await id('combo-point-C03').press('Enter');
    assert.equal(await id('combo-card').getAttribute('data-id'), 'C05');
    await id('combo-point-C03').press('Enter');
    assert.equal(await id('combo-card').getAttribute('data-id'), 'C07');
    assert.match(await id('combo-why').innerText(), /不计入/);
    await shot('24-model');
    await id('combo-traces').click();
    assert.match(await id('lab-trace').first().innerText(), /fts5-cosine/);
    await shot('24-model-trace');
    await page.keyboard.press('Escape');
    await id('combo-conditions').click();
    await shot('24-settings');
    await page.keyboard.press('Escape');
    await id('combo-row-C08').click();
    await id('lab-compare').click();
    await id('lab-comparison').locator('article').last().waitFor();
    assert.match(await id('lab-comparison').innerText(), /C08/);
    await shot('19-combinations');
    await id('lab-back').click();
    await state('complete');
    assert.equal(await id('combo-card').getAttribute('data-id'), 'C08');
    await resize(900,700);
    await id('workspace-theme-toggle').click();
    await page.locator('html.dark').waitFor();
    await shot('24-narrow-dark');
    await id('combo-row-C03').press('Enter');
    await id('combo-process').scrollIntoViewIfNeeded();
    await shot('24-plot-dark');
    await id('desktop-nav-settings').click();
    await page.getByRole('combobox', { name: '语言' }).click();
    await page.getByRole('option', { name: 'English' }).click();
    await id('desktop-nav-lab').click();
    await state('complete');
    await shot('24-english');
    await id('combo-row-C03').press('Enter');
    await id('combo-traces').click();
    assert.doesNotMatch(await id('lab-detail').innerText(), /lab\.[a-zA-Z]/);
    await shot('24-english-detail');
    assert.deepEqual((await read()).data.run, run);
    await page.keyboard.press('Escape');
    await id('lab-overview').click();
    await state('empty');
    assert.equal((await read({ combinations: false })).data.run, null);
  });
}
