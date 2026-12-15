// Compiled Windows desktop, guarded offline profile. The CLI fixture timestamps
// its quote and final daily bar at 08:15 UTC, between the two local cutoffs.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT ?? 'artifacts/research-request');
mkdirSync(output, { recursive: true });
const profile = testProfile();
const symbol = '600519.SH';
const question = '截至当时，股价和日线趋势如何？';
const cutoff = '2026-11-02T10:00';
const quoteTime = Date.parse('2026-11-02T08:15:00Z');
const request = {
  version: 1, symbol, question, cutoff, timeZone: 'Asia/Shanghai', mode: 'standard',
  allowedSources: ['market'], strategyId: 'comprehensive', model: 'local',
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 16, modelCalls: 1 },
};
const recorded = [];
const layout = {};
const save = (name, data) => writeFileSync(join(output, name + '.json'), JSON.stringify(data, null, 2));

async function session(check) {
  const { application, page } = await launchOffline(profile);
  const { capture, resize, research } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const nav = section => id('desktop-nav-' + section).click();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  async function shot(name) {
    await capture(name);
    const metrics = await page.evaluate(() => {
      const boxes = {};
      const overflow = [];
      for (const selector of ['body', '.td-rail', '.td-main', '.td-scroll', '.td-assistant', '.td-entry-form',
        '[data-testid="request-plan"]', '[data-testid="request-permissions"]', '[data-testid="research-report"]',
        '[data-testid="request-context"]', '[data-testid="execution-record"]']) {
        const el = document.querySelector(selector);
        if (!el?.getClientRects().length) continue;
        const { x, y, width, height } = el.getBoundingClientRect();
        boxes[selector] = [x, y, width, height].map(Math.round);
        if (el.scrollWidth > el.clientWidth + 1) overflow.push(selector);
      }
      return { width: innerWidth, height: innerHeight, scale: devicePixelRatio, boxes, overflow };
    });
    layout[name] = metrics;
    save('layout', layout);
    assert.deepEqual(metrics.overflow, [], name + ' horizontal overflow');
    assert.equal(metrics.boxes['.td-main'][1], 0);
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }

  try {
    await resize(1536, 960);
    await check({ page, id, nav, research, resize, shot });
    assert.deepEqual(errors, []);
  } finally {
    await closeOffline(application);
  }
}

function context(text, input) {
  for (const field of [input.question, input.timeZone, ...input.cutoff.split('T')]) {
    assert.ok(text.includes(field), 'Missing ' + field + ' in ' + text);
  }
}

async function openSettings(id) {
  if (!await id('entry-budget').isVisible()) await id('entry-options').click();
}

await session(async ({ page, id, nav, research, shot }) => {
  await id('enable-trail-desktop').waitFor();
  if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
  await id('enable-trail-desktop').click();
  await id('desktop').waitFor();

  const plan = await research('preview', request);
  const denied = [];
  for (const [method, input, code] of [
    ['start', { symbol, strategyId: 'unknown' }, 'RESEARCH_STRATEGY_INVALID'],
    ['preview', { ...request, strategyId: 'unknown' }, 'RESEARCH_STRATEGY_INVALID'],
    ['preview', { ...request, permissions: { ...request.permissions, externalModel: true } }, 'RESEARCH_PERMISSION_DENIED'],
    ['preview', { ...request, allowedSources: ['portfolio'] }, 'RESEARCH_PERMISSION_DENIED'],
    ['start', { request: { ...request, permissions: { ...request.permissions, personalNotes: true } }, planId: plan.id }, 'RESEARCH_PERMISSION_DENIED'],
    ['start', { request: { ...request, timeZone: 'UTC' }, planId: plan.id }, 'RESEARCH_PLAN_CHANGED'],
  ]) {
    const response = await page.evaluate(([method, input]) => window.electronAPI.research[method](input), [method, input]);
    assert.equal(response.ok, false, JSON.stringify(input));
    assert.equal(response.error.code, code);
    denied.push({ method, input, error: response.error });
  }
  save('denied', denied);
  assert.deepEqual(await research('listRuns'), []);
  console.log('PASS legacy and versioned invalid strategy, unauthorized sources, model and notes, stale plan rejected before scheduling');

  // Capture the actual task context even if the local data returns within a
  // single frame. This observer never holds a call or modifies the renderer.
  await page.evaluate(() => {
    window.taskContexts = {};
    new MutationObserver(() => {
      const task = document.querySelector('[data-testid="research-progress"]');
      const context = task?.querySelector('[data-testid="request-context"]');
      if (context) window.taskContexts[task.dataset.runId] = context.innerText;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });

  async function trial(name, input, expectedMs, firstCapability) {
    await nav('entry');
    await id('entry-ticker').fill(symbol);
    await id('entry-question').fill(input.question);
    await openSettings(id);
    await id('entry-cutoff').fill(input.cutoff);
    await id('entry-zone').selectOption(input.timeZone);
    await id('entry-source-company').uncheck();
    await id('entry-source-research').uncheck();
    assert.equal(await id('entry-strategy').inputValue(), input.strategyId);
    assert.equal(await id('entry-mode').inputValue(), input.mode);
    if (!recorded.length) await shot('02-entry');
    await id('entry-submit').click();
    await id('request-plan').waitFor();
    context(await id('request-plan').innerText(), input);
    if (!recorded.length) {
      await shot('03-plan');
      await id('plan-permissions').click();
      await id('request-permissions').waitFor();
      await shot('04-permissions');
      await id('permissions-back').click();
      await id('plan-back').click();
      assert.equal(await id('entry-question').inputValue(), input.question);
      await openSettings(id);
      assert.equal(await id('entry-cutoff').inputValue(), input.cutoff);
      assert.equal(await id('entry-zone').inputValue(), input.timeZone);
      assert.equal(await id('entry-source-research').isChecked(), false);
      assert.equal(await id('entry-source-company').isChecked(), false);
      await id('entry-submit').click();
      await id('request-plan').waitFor();
      console.log('PASS permissions and plan round trip retains question, time and sources');
    }
    const expected = await research('preview', { ...input, options: { maxMinutes: 5 } });
    assert.equal(expected.cutoffMs, expectedMs);
    assert.equal(expected.capabilityIds[0], firstCapability);
    assert.ok(expected.capabilityIds.every(capability => capability.startsWith('market.')));
    assert.equal((await research('listRuns')).length, recorded.length);
    await id('plan-start').click();
    await page.waitForFunction(previous => {
      const id = document.querySelector('[data-testid="research-report"]')?.dataset.reportId;
      return id && !previous.includes(id);
    }, recorded.map(item => item.report.id), { timeout: 45000 });
    const reportId = await id('research-report').getAttribute('data-report-id');
    const report = await research('getReport', { reportId });
    const run = (await research('listRuns')).find(item => item.reportId === reportId);
    assert.ok(run);
    const task = await page.evaluate(id => window.taskContexts[id], run.id);
    recorded.push({ run, report, task });
    save('runs', recorded);
    assert.deepEqual(run.plan, expected);
    assert.deepEqual(report.plan, expected);
    assert.deepEqual(run.plannedCapabilities, expected.capabilityIds);
    assert.deepEqual(report.capabilityRuns.map(item => item.capabilityId), expected.capabilityIds);
    assert.equal(report.sections[0].key, firstCapability);
    assert.equal(report.usage.modelCalls, 1);
    assert.ok(report.usage.toolCalls > 0 && report.usage.toolCalls <= input.budget.toolCalls);
    context(task, input);
    context(await id('research-report').getByTestId('request-context').innerText(), input);
    const quote = report.capabilityRuns.find(item => item.capabilityId === 'market.quote');
    const bars = report.capabilityRuns.find(item => item.capabilityId === 'market.kline');
    const admitted = quoteTime <= expectedMs;
    assert.equal(quote.status === 'success', admitted);
    assert.equal(bars.status, 'success');
    assert.equal(bars.marketTime, admitted ? quoteTime : quoteTime - 86400000);
    const refs = report.sections.flatMap(section => section.evidence);
    assert.equal(refs.some(ref => ref.runId === quote.runId), admitted);
    assert.equal(report.materials.some(item => item.runId === quote.runId), admitted);
    assert.ok(refs.every(ref => report.materials.some(item => item.runId === ref.runId)));
    const summary = refs.find(ref => ref.runId === bars.runId).summary;
    assert.match(summary, admitted ? /30 (?:条|available).*0 (?:条|excluded)/ : /29 (?:条|available).*1 (?:条|excluded)/);
    if (!admitted) assert.equal(quote.error, 'AS_OF_FUTURE');
    await shot('07-' + name);
    await id('open-execution').click();
    const record = id('execution-record');
    await record.waitFor();
    const text = await record.innerText();
    for (const capability of expected.capabilityIds) assert.ok(text.includes(capability), capability);
    await shot('16-' + name);
    if (!recorded[1]) {
      await record.getByRole('button', { name: /market\.kline/ }).click();
      assert.ok((await record.innerText()).includes(bars.runId));
      assert.ok((await record.innerText()).includes(report.materials.find(item => item.runId === bars.runId).digest));
      await shot('16-material');
    }
    await id('execution-back').click();
    assert.equal(await id('research-report').getAttribute('data-report-id'), reportId);
    console.log('PASS', name, input.question, input.timeZone, input.cutoff, firstCapability, quote.status, run.id, reportId);
  }

  await nav('entry');
  await id('entry-ticker').fill(symbol);
  await id('entry-question').fill(question);
  await openSettings(id);
  await id('entry-budget').selectOption('1');
  await id('entry-submit').click();
  await page.getByRole('alert').first().waitFor();
  assert.equal(await id('request-plan').count(), 0);
  await shot('02-budget');
  await id('entry-budget').selectOption('16');
  await id('entry-strategy').selectOption('value');
  await id('entry-mode').selectOption('quick');
  await id('entry-submit').click();
  await id('request-plan').waitFor();
  assert.equal(await page.locator('.td-plan-path li').count(), 3);
  await id('plan-back').click();
  await openSettings(id);
  await id('entry-strategy').selectOption('comprehensive');
  await id('entry-mode').selectOption('standard');
  assert.equal((await research('listRuns')).length, 0);
  console.log('PASS budget rejection and strategy/quick changes without scheduling');
  await trial('early', request, Date.parse('2026-11-02T02:00Z'), 'market.quote');
  const utc = { ...request, timeZone: 'UTC' };
  await trial('utc', utc, Date.parse('2026-11-02T10:00Z'), 'market.quote');
  await trial('trend', { ...utc, question: '日线走势是否有行情支持？' }, Date.parse('2026-11-02T10:00Z'), 'market.kline');
  await trial('later', { ...request, cutoff: '2026-11-03T10:00' }, Date.parse('2026-11-03T02:00Z'), 'market.quote');
  assert.equal(new Set(recorded.map(item => item.run.plan.id)).size, recorded.length);
  assert.equal((await research('listRuns')).length, recorded.length);
});

await session(async ({ page, id, nav, research, resize, shot }) => {
  await id('desktop').waitFor();
  const { run, report } = recorded[0];
  assert.deepEqual((await research('getRun', { runId: run.id })).plan, run.plan);
  assert.deepEqual((await research('getReport', { reportId: report.id })).plan, report.plan);
  await nav('tasks');
  const entry = id('desktop-list-tasks').locator('button[data-run-id="' + run.id + '"]');
  await entry.waitFor();
  await shot('16-tasks');
  await entry.click();
  await page.locator('[data-testid="research-report"][data-report-id="' + report.id + '"]').waitFor();
  context(await id('research-report').getByTestId('request-context').innerText(), request);
  await id('open-execution').click();
  await id('execution-record').waitFor();
  await shot('16-restart');
  console.log('PASS restart opens exact historical task and evidence limits', run.id, report.id);
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await shot('16-dark');
  await resize(900, 700);
  await page.locator('.td-rail[data-collapsed="true"]').waitFor();
  await shot('16-narrow-dark');
  await id('execution-back').click();
  await nav('entry');
  await id('entry-ticker').fill(symbol);
  await id('entry-question').fill(question);
  await openSettings(id);
  await id('entry-cutoff').fill(cutoff);
  await id('entry-zone').selectOption(request.timeZone);
  await id('entry-source-company').uncheck();
  await id('entry-source-research').uncheck();
  await shot('02-narrow-dark');
  await id('entry-submit').click();
  await id('request-plan').waitFor();
  await shot('03-narrow-dark');
  await id('plan-permissions').click();
  await id('request-permissions').waitFor();
  await shot('04-narrow-dark');
  await id('permissions-back').click();
  assert.equal((await research('listRuns')).length, recorded.length);
  console.log('PASS narrow and dark request, plan, permission and execution screens without new runs');
});
