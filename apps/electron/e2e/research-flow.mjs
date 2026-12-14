// Full renderer → IPC → research → storage flow. The CLI is the only data fixture.
import assert from 'node:assert/strict';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_EVIDENCE_DIR ?? process.env.TRAIL_TEST_OUTPUT ?? 'artifacts/research-flow');
mkdirSync(output, { recursive: true });
const profile = testProfile();
const symbol = '600519.SH';
const layout = {};
const events = [];

async function session(check) {
  const { application, page } = await launchOffline(profile);
  const { resize, research, capture } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const nav = section => id('desktop-nav-' + section).click();
  const archive = report => id('desktop-list-archive').locator('button[data-report-id="' + report.id + '"]');
  const reportPage = report => page.locator('[data-testid="research-report"][data-report-id="' + report.id + '"]');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  async function shot(name) {
    await capture(name);
    const metrics = await page.evaluate(() => {
      const boxes = {};
      const overflow = [];
      for (const selector of ['body', '.td-rail', '.td-main', '.td-assistant', '.td-scroll',
        '[data-testid="research-progress"]', '[data-testid="research-report"]',
        '[data-testid="evidence-panel"]', '[data-testid="report-comparison"]']) {
        const element = [...document.querySelectorAll(selector)].find(item => item.getClientRects().length);
        if (!element) continue;
        const rect = element.getBoundingClientRect();
        boxes[selector] = [rect.x, rect.y, rect.width, rect.height].map(Math.round);
        if (element.scrollWidth > element.clientWidth + 1) overflow.push(selector);
      }
      return { width: innerWidth, height: innerHeight, scale: devicePixelRatio, boxes, overflow };
    });
    layout[name] = metrics;
    writeFileSync(join(output, 'layout.json'), JSON.stringify(layout, null, 2));
    assert.deepEqual(metrics.overflow, [], name + ' horizontal overflow');
    for (const selector of ['.td-rail', '.td-main']) {
      assert.equal(metrics.boxes[selector][1], 0, name + ' scrolled the desktop shell');
    }
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }

  async function published(pe) {
    await id('report-evidence').waitFor();
    const reportId = await id('research-report').getAttribute('data-report-id');
    const run = (await research('listRuns')).find(item => item.reportId === reportId);
    assert.equal(run.status, 'completed');
    assert.equal(run.symbol, symbol);
    assert.equal(run.strategyId, 'value');
    const report = await research('getReport', { reportId });
    assert.equal(report.id, reportId);
    assert.equal(report.strategyId, run.strategyId);
    assert.deepEqual(report.capabilityRuns.map(item => item.capabilityId).sort(),
      ['company.dividends', 'company.financials', 'company.profile', 'company.valuation']);
    assert.ok(report.capabilityRuns.every(item => item.status === 'success'));
    const refs = report.sections.flatMap(section => section.evidence);
    assert.match(refs.find(ref => ref.capabilityId === 'company.profile').summary, /Currency: CNY\b/);
    const valuation = refs.find(ref => ref.capabilityId === 'company.valuation');
    assert.ok(valuation.summary.includes('PE: ' + pe + '.00'));
    assert.equal(await id('context-chip').getAttribute('data-report-id'), reportId);
    return { run, report };
  }

  async function evidence(report, narrow = false) {
    const refs = report.sections.flatMap(section => section.evidence);
    const index = refs.findIndex(item => item.capabilityId === 'company.valuation');
    assert.ok(index >= 0);
    const ref = refs[index];
    await id('report-evidence').getByRole('button').nth(index).click();
    const panel = page.locator('[data-testid="evidence-panel"]:visible');
    await panel.waitFor();
    const text = await panel.innerText();
    assert.ok(text.includes(ref.runId) && text.includes(report.id), text);
    assert.match(text, /原文/);
    const normalize = value => value.replace(/\s+/g, ' ').trim();
    assert.ok(normalize(text).includes(normalize(ref.summary)), text);
    const time = await page.evaluate(ms => new Date(ms).toLocaleString('zh-CN'), ref.fetchedAt);
    const source = report.capabilityRuns.find(item => item.runId === ref.runId);
    assert.ok(source.provider && text.includes(source.provider) && text.includes(ref.capabilityId), text);
    assert.ok(text.includes(time), text);
    if (narrow) {
      await panel.scrollIntoViewIfNeeded();
    } else {
      assert.equal(await id('context-chip').getAttribute('data-evidence-run-id'), ref.runId);
      assert.equal(await id('context-chip').getAttribute('data-report-id'), report.id);
    }
    return ref;
  }

  try {
    await resize(1536, 960);
    const result = await check({ page, id, nav, resize, shot, research, published, archive, reportPage, evidence });
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await closeOffline(application);
  }
}

const { first, second, cancelledId, selected } = await session(async ({
  page, id, nav, resize, shot, research, published, archive, reportPage, evidence,
}) => {
  await id('enable-trail-desktop').waitFor();
  if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
  await id('sidebar').getByRole('button', { name: '新建会话', exact: true }).first().click();
  await id('agent-input').waitFor();
  const sessionId = await page.locator('.trail-session-row--active').getAttribute('data-session-id');
  assert.ok(sessionId);
  await id('enable-trail-desktop').click();
  await page.locator('[data-symbol="688981.SH"]').waitFor();
  assert.deepEqual(await page.locator('.td-watch-row [data-symbol]').evaluateAll(
    rows => rows.map(row => row.dataset.symbol)), [symbol, '300750.SZ', '600276.SH', '688981.SH']);
  await page.exposeFunction('recordResearchProgress', item => { events.push(item); });
  await page.evaluate(() => {
    window.electronAPI.research.onProgress(({ id, status, completedCapabilities, reportId }) =>
      window.recordResearchProgress({ id, status, completedCapabilities, reportId }));
  });

  await nav('entry');
  await id('entry-ticker').fill(symbol);
  await id('entry-submit').click();
  await id('strategy-card-value').click();
  await id('research-panel').getByRole('button', { name: '深度研究', exact: true }).click();
  const { run: initial, report: first } = await published(12);
  // A real saved and edited thesis gives the desk one item needing review.
  await id('research-next-action').getByRole('button', { name: '保存为投资逻辑', exact: true }).click();
  await id('thesis-saved-banner').waitFor();
  const edited = await page.evaluate(async symbol => {
    const { data: [thesis] } = await window.electronAPI.thesis.list(symbol);
    return window.electronAPI.thesis.update({ ...thesis, summary: thesis.summary + ' 复核估值。' });
  }, symbol);
  assert.ok(edited.ok && edited.data.lastReviewedAt < edited.data.updatedAt);
  await nav('desk');
  await archive(first).waitFor();
  await page.locator('.td-focus .td-link b', { hasText: /^1$/ }).waitFor();
  await shot('01-desk');
  await page.locator('.td-focus .td-link b').click();
  await id('thesis-open-report').waitFor();
  assert.equal(await id('thesis-open-report').getAttribute('title'), first.id);
  await nav('desk');
  console.log('PASS first run, archive, edited thesis and review count', initial.id, first.id);

  // Hold only valuation. Other calls, progress and cancellation stay in the normal runner.
  const hold = join(profile, 'hold-valuation');
  writeFileSync(hold, '');
  let cancelledId;
  try {
    await id('desk-start').click();
    const progress = id('research-progress');
    await progress.locator('[role="progressbar"][aria-valuenow="3"][aria-valuemax="4"]').waitFor();
    cancelledId = await progress.getAttribute('data-run-id');
    const active = await research('getRun', { runId: cancelledId });
    assert.equal(active.status, 'fetching');
    assert.deepEqual(active.completedCapabilities.sort(), ['company.dividends', 'company.financials', 'company.profile']);
    assert.equal(active.strategyId, 'value');
    assert.equal(await id('context-chip').getAttribute('data-run-id'), cancelledId);
    await shot('05-progress');
    await nav('desk');
    const task = id('desktop-list-tasks').locator('button[data-run-id="' + cancelledId + '"]');
    await task.locator('[data-status="fetching"]').waitFor();
    assert.match(await task.innerText(), /3\s*\/\s*4/);
    await shot('01-running');
    await task.click();
    await progress.waitFor();
    assert.equal(await progress.getAttribute('data-run-id'), cancelledId);
    console.log('PASS progress 3/4, active desk task and return', cancelledId);
    await resize(900, 700);
    await page.locator('.td-rail[data-collapsed="true"]').waitFor();
    await shot('05-progress-narrow');
    await id('cancel-research').click();
    await id('retry-research').waitFor();
    const cancelled = await research('getRun', { runId: cancelledId });
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.reportId, undefined);
    assert.deepEqual((await research('listReports', { symbol })).map(item => item.id), [first.id]);
    console.log('PASS cancelled without publishing a report', cancelledId);
  } finally {
    renameSync(hold, join(profile, 'revised-valuation'));
  }
  await shot('05-cancelled-narrow');
  await resize(1536, 960);
  await id('context-chip').waitFor();
  await shot('05-cancelled');
  await id('retry-research').click();
  const { run: retried, report: second } = await published(45);
  assert.equal(new Set([initial.id, cancelledId, retried.id]).size, 3);
  assert.notEqual(first.id, second.id);
  assert.ok(events.some(item => item.id === cancelledId && item.status === 'fetching' && item.completedCapabilities.length === 3));
  assert.ok(events.some(item => item.id === cancelledId && item.status === 'cancelled'));
  assert.ok(events.some(item => item.id === retried.id && item.status === 'completed' && item.reportId === second.id));
  await shot('07-report');
  const selected = await evidence(second);
  await shot('07-evidence');
  console.log('PASS retry completed, evidence ID and fetch time', retried.id, second.id, selected.runId);
  // A location answer must carry both identifiers in its own persisted text.
  const question = '这条证据里的估值来自哪里？';
  await id('agent-input').fill(question);
  await id('agent-input').press('Enter');
  await id('run-footer').waitFor();
  const answers = id('agent-panel').locator('.trail-message-list');
  await answers.getByText(selected.runId, { exact: false }).first().waitFor();
  const messages = await page.evaluate(sessionId => window.electronAPI.kernel.getMessages(sessionId), sessionId);
  assert.equal(messages.ok, true);
  assert.ok(messages.data.some(item => item.role === 'user' && item.content === question));
  const reply = messages.data.findLast(item => item.role === 'assistant');
  assert.ok(reply.content.includes(second.id) && reply.content.includes(selected.runId));
  assert.ok((await answers.innerText()).includes(second.id));
  assert.equal(await id('context-chip').getAttribute('data-evidence-run-id'), selected.runId);
  await shot('07-assistant');
  console.log('PASS local reply links the selected report and capability run', second.id, selected.runId);
  assert.deepEqual(await evidence(second), selected);
  await id('context-chip').getByRole('button').click();
  assert.equal(await id('context-chip').getAttribute('data-report-id'), null);
  assert.equal(await id('context-chip').getAttribute('data-evidence-run-id'), null);
  assert.ok(!(await id('context-chip').innerText()).includes(symbol));
  await reportPage(second).waitFor();
  await page.locator('[data-testid="evidence-panel"]:visible').waitFor();
  await shot('07-cleared');
  console.log('PASS detached context retains report and evidence');

  await id('open-comparison').click();
  await id('what-changed').waitFor();
  assert.equal(await id('report-comparison').getAttribute('data-previous-id'), first.id);
  assert.equal(await id('report-comparison').getAttribute('data-current-id'), second.id);
  assert.equal(await id('context-chip').getAttribute('data-previous-id'), first.id);
  assert.equal(await id('context-chip').getAttribute('data-report-id'), second.id);
  assert.equal(await id('context-chip').getAttribute('data-evidence-run-id'), null);
  const diff = await research('getDiff', { symbol, previousReportId: first.id, currentReportId: second.id });
  assert.ok(diff.changes.some(change => change.label === 'PE ratio' && change.before === 12 && change.after === 45));
  assert.match(await id('what-changed').innerText(), /12(?:\.00)?\D+45/);
  await shot('09-comparison');
  await id('report-back').click();
  await id('report-evidence').waitFor();
  await reportPage(second).waitFor();
  assert.equal(await id('context-chip').getAttribute('data-previous-id'), null);
  console.log('PASS A → B review PE 12 → 45, restored B');
  const runs = await research('listRuns');
  assert.equal(runs.length, 3);
  writeFileSync(join(output, 'identity.json'), JSON.stringify({
    runs, events, reports: [first, second].map(({ id, generatedAt, strategyId, capabilityRuns }) =>
      ({ id, generatedAt, strategyId, capabilityRuns })), selectedRunId: selected.runId, diff,
  }, null, 2));
  return { first, second, cancelledId, selected };
});

await session(async ({ page, id, nav, shot, resize, research, archive, reportPage, evidence }) => {
  await id('desktop').waitFor();
  await nav('archive');
  assert.deepEqual(await research('listReports', { symbol }), [second, first]);
  assert.equal((await research('getRun', { runId: cancelledId })).status, 'cancelled');
  await archive(second).click();
  await reportPage(second).waitFor();
  assert.deepEqual(await evidence(second), selected);
  await shot('07-restart');
  await id('report-version').selectOption(first.id);
  await reportPage(first).waitFor();
  await id('report-evidence').waitFor();
  assert.equal(await id('context-chip').getAttribute('data-report-id'), first.id);
  assert.equal(await id('context-chip').getAttribute('data-evidence-run-id'), null);
  assert.equal(await id('evidence-panel').count(), 0);
  console.log('PASS restart, original report and evidence, switching to A clears B evidence');
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await evidence(first);
  await shot('07-dark');
  await resize(900, 700);
  await page.locator('.td-rail[data-collapsed="true"]').waitFor();
  await id('report-version').selectOption(second.id);
  await reportPage(second).waitFor();
  assert.deepEqual(await evidence(second, true), selected);
  await shot('07-narrow');
  await id('open-comparison').click();
  await id('what-changed').waitFor();
  await shot('09-narrow');
  console.log('PASS dark theme and narrow 900 × 700 evidence and comparison');
});
