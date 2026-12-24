// Exercise the compiled desktop on an isolated profile. The watchlist uses the
// offline CLI. The replay itself runs inside the normal evaluation IPC handler.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT ?? 'artifacts/research-replay');
mkdirSync(output, { recursive: true });
const profile = testProfile();
const layout = {};
const expected = {
  value: ['company.profile', 'company.valuation', 'company.financials', 'company.dividends'],
  growth: ['company.valuation', 'company.financials', 'company.earnings'],
};

async function session(restart) {
  const { application, page } = await launchOffline(profile);
  const { capture, resize, research } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  async function shot(name) {
    await capture(name);
    const metrics = await page.evaluate(() => {
      const boxes = {};
      const overflow = [];
      for (const selector of ['body', '.td-rail', '.td-main', '.td-scroll', '[data-testid="evaluation-center"]',
        '[data-testid="replay-results"]', '[data-testid="replay-detail"]']) {
        const el = document.querySelector(selector);
        if (!el?.getClientRects().length) continue;
        const { x, y, width, height } = el.getBoundingClientRect();
        boxes[selector] = [x, y, width, height].map(Math.round);
        if (el.scrollWidth > el.clientWidth + 1) overflow.push(selector);
      }
      return { width: innerWidth, height: innerHeight, scale: devicePixelRatio, boxes, overflow };
    });
    layout[name] = metrics;
    writeFileSync(join(output, 'layout.json'), JSON.stringify(layout, null, 2));
    assert.deepEqual(metrics.overflow, [], name + ' horizontal overflow');
    assert.equal(metrics.boxes['.td-main'][1], 0);
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }

  async function select(strategy) {
    await id('replay-' + strategy).click();
    const detail = id('replay-detail');
    assert.equal(await id('replay-' + strategy).getAttribute('aria-pressed'), 'true');
    const body = await detail.innerText();
    const calls = await detail.locator('.td-replay-call').evaluateAll(rows =>
      rows.map(row => ({ id: row.querySelector('p').innerText, capability: row.querySelector('div').firstChild.textContent })));
    assert.deepEqual(calls.map(call => call.capability).sort(), [...expected[strategy]].sort());
    assert.equal(new Set(calls.map(call => call.id)).size, calls.length);
    assert.ok(calls.every(call => call.id));
    assert.ok(!body.includes(strategy === 'value' ? 'company.earnings' : 'company.dividends'));
    const runId = await detail.getAttribute('data-run-id');
    const reportId = await detail.getAttribute('data-report-id');
    assert.ok(runId && reportId && body.includes(runId) && body.includes(reportId));
    console.log('Selected', strategy, runId, reportId);
    return { strategy, runId, reportId, body, calls };
  }

  async function run(previous) {
    await id('run-replay').click();
    await page.waitForFunction(prior => {
      const current = document.querySelector('[data-testid="replay-results"]')?.dataset.replayId;
      return current && current !== prior;
    }, previous);
    const replayId = await id('replay-results').getAttribute('data-replay-id');
    assert.ok(replayId);
    return replayId;
  }

  async function checkArchive() {
    assert.deepEqual(await research('listRuns'), []);
    assert.deepEqual(await research('listReports', { symbol: '600519.SH' }), []);
    assert.deepEqual(errors, []);
  }

  try {
    await resize(1536, 960);
    if (!restart) {
      await id('enable-trail-desktop').waitFor();
      if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
      await id('enable-trail-desktop').click();
    }
    await id('desktop-nav-evaluation').click();
    await id('evaluation-center').waitFor();
    if (!restart) await shot('19-overview');
    assert.equal(await id('open-replay').count(), 1, 'Missing research replay entry');
    await id('open-replay').click();
    await id('run-replay').waitFor();
    await shot(restart ? '19-restart' : '19-ready');
    assert.equal(await id('replay-results').count(), 0);
    await checkArchive();
    if (restart) {
      console.log('PASS restart opens an idle replay and no replay data leaked to personal reports');
      return;
    }
    const first = await run();
    const value = await select('value');
    await shot('19-value');
    const growth = await select('growth');
    await shot('19-growth');
    const detail = id('replay-detail');
    const config = detail.locator(':scope > details');
    await config.locator('summary').click();
    const plans = await config.locator('p').allInnerTexts();
    assert.deepEqual(plans, [expected.growth.join(' · '), expected.growth.join(' · ')]);
    await config.locator('summary').click();
    const sections = detail.locator('article details');
    assert.equal(await sections.count(), growth.calls.length);
    const last = sections.last();
    await last.locator('summary').click();
    assert.ok((await last.innerText()).includes(growth.calls.find(call => call.capability === 'company.earnings').id));
    await shot('19-evidence');
    assert.notEqual(value.runId, growth.runId);
    assert.notEqual(value.reportId, growth.reportId);
    assert.deepEqual(await select('value'), value);
    assert.equal(await detail.locator('article details[open]').count(), 0);
    console.log('PASS desktop comparison and selection retain the right calls and report IDs', first);

    const second = await run(first);
    const rerun = await select('value');
    assert.notEqual(value.runId, rerun.runId);
    assert.notEqual(value.reportId, rerun.reportId);
    writeFileSync(join(output, 'selection.json'), JSON.stringify({ first, value, growth, second, rerun }, null, 2));
    console.log('PASS rerun creates new replay, run and report IDs', second);

    // Independently verify what crosses the bridge, including references that
    // are not expanded in the compact desktop comparison.
    const response = await page.evaluate(() => window.electronAPI.evaluation.runResearchReplay());
    assert.equal(response.ok, true, response.error?.message);
    const replay = response.data;
    writeFileSync(join(output, 'ipc.json'), JSON.stringify(replay, null, 2));
    assert.equal(replay.valid, true);
    assert.equal(replay.symbol, '600519.SH');
    assert.ok((await page.locator('.td-main').innerText()).includes(replay.question));
    assert.deepEqual(replay.runs.map(item => item.requested.strategyId).sort(), ['growth', 'value']);
    for (const item of replay.runs) {
      const strategy = item.requested.strategyId;
      const ids = expected[strategy];
      assert.equal(item.effective.strategyId, strategy);
      assert.deepEqual(item.effective.capabilityIds, ids);
      assert.deepEqual(item.calls.map(call => call.capabilityId).sort(), [...ids].sort());
      assert.ok(item.calls.length <= replay.budget.toolCalls);
      assert.equal(item.report.strategyId, strategy);
      assert.equal(item.report.runStatus, 'completed');
      assert.deepEqual(item.report.capabilityRuns.map(call => call.capabilityId), ids);
      const refs = item.report.sections.flatMap(section => section.evidence);
      for (const call of item.calls) {
        assert.equal(call.status, 'success');
        assert.ok(refs.some(ref => ref.runId === call.id && ref.capabilityId === call.capabilityId));
      }
    }
    console.log('PASS separate IPC replay, requested and effective strategy, actual calls and linked citations', replay.id);
    await id('workspace-theme-toggle').click();
    await page.locator('html.dark').waitFor();
    await shot('19-dark');
    await resize(900, 700);
    await page.locator('.td-rail[data-collapsed="true"]').waitFor();
    await select('growth');
    await shot('19-narrow-dark');
    await id('workspace-theme-toggle').click();
    await page.locator('html.dark').waitFor({ state: 'detached' });
    await shot('19-narrow');
    await checkArchive();
    console.log('PASS dark and light layouts, narrow selection, no writes to research archive');
  } finally {
    await closeOffline(application);
  }
}

await session(false);
await session(true);
