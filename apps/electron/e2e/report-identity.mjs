// Verify identity through real research, persisted files, IPC and both UIs.
// Run after building Electron. Only the external CLI uses fixed responses.
import assert from 'node:assert/strict';
import { mkdirSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_EVIDENCE_DIR ?? process.env.TRAIL_TEST_OUTPUT ?? 'artifacts/report-identity');
mkdirSync(output, { recursive: true });
const profile = testProfile();
const symbol = '600519.SH';
const other = '300750.SZ';
const { application, page } = await launchOffline(profile);
const id = key => page.getByTestId(key);
const nav = key => id('desktop-nav-' + key).click();
const errors = [];
page.on('pageerror', error => errors.push(error.message));

const { research, resize, capture } = researchControls(application, page, output);

async function generate(label, symbol, strategyId) {
  const { id: runId } = await research('start', { symbol, strategyId });
  const deadline = Date.now() + 30_000;
  let run;
  do {
    assert.ok(Date.now() < deadline, 'Research timeout ' + runId);
    await delay(100);
    run = await research('getRun', { runId });
  } while (!['completed', 'partial', 'failed', 'cancelled'].includes(run.status));
  assert.ok(run.reportId, run.error ?? run.status);
  const report = await research('getReport', { reportId: run.reportId });
  assert.equal(report.id, run.reportId);
  assert.equal(report.symbol, symbol);
  assert.equal(report.strategyId, strategyId);
  assert.equal(report.runStatus, run.status);
  const evidence = report.sections.flatMap(section => section.evidence);
  assert.ok(evidence.length);
  if (strategyId === 'value') {
    assert.match(evidence.find(ref => ref.capabilityId === 'company.profile').summary, /Currency: CNY\b/);
  }
  // The fixture deliberately has no earnings forecast.
  assert.equal(run.status, strategyId === 'value' ? 'completed' : 'partial');
  assert.deepEqual(run.failedCapabilities, strategyId === 'value' ? [] : ['company.earnings']);
  console.log(label, symbol, runId, report.id, strategyId, report.runStatus,
    report.capabilityRuns.map(item => [item.capabilityId, item.status, item.runId]));
  return report;
}

const entry = (section, report) => id('desktop-list-' + section).locator('button[data-report-id="' + report.id + '"]');

async function expectReport(report) {
  const body = page.locator('[data-testid="research-report"][data-report-id="' + report.id + '"]');
  await body.waitFor();
  assert.ok((await body.innerText()).includes(report.summary), report.id);
  assert.equal(await id('research-report').count(), 1);
}

async function expectComparison(previous, current, version, screenshot) {
  await id('open-comparison').or(id('report-comparison')).first().waitFor();
  if (await id('open-comparison').isVisible()) await id('open-comparison').click();
  const pair = page.locator('[data-testid="report-comparison"][data-previous-id="' + previous.id +
    '"][data-current-id="' + current.id + '"]');
  await pair.waitFor();
  await id('what-changed').waitFor();
  assert.deepEqual(await pair.locator('.trail-version-pair b').allTextContents(),
    ['v' + (version - 1), 'v' + version]);
  await pair.scrollIntoViewIfNeeded();
  await capture(screenshot);
  console.log('PASS', screenshot, previous.id, '→', current.id);
}

try {
  await resize(1536, 960);
  await id('enable-trail-desktop').waitFor();
  if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();

  // Distinct strategies make B's visible summary and evidence different from C.
  const a = await generate('A', symbol, 'growth');
  const b = await generate('B', symbol, 'value');
  const c = await generate('C', symbol, 'growth');
  const single = await generate('Single', other, 'value');
  assert.notEqual(b.summary, c.summary);
  assert.deepEqual((await research('listReports', { symbol })).map(report => report.id), [c.id, b.id, a.id]);
  await id('sidebar').getByRole('button', { name: '今日', exact: true }).first().click();
  const row = id('today-view').getByRole('listitem').filter({ hasText: b.summary });
  await row.getByRole('button').click();
  await expectReport(b);
  await id('research-report').evaluate(body => body.scrollIntoView({ block: 'start' }));
  await capture('classic-B');
  await expectComparison(a, b, 2, 'classic-AB');
  await id('report-version').selectOption(c.id);
  await expectReport(c);
  await expectComparison(b, c, 3, 'classic-BC');
  const latest = await research('getDiff', { symbol });
  assert.deepEqual([latest.previousReportId, latest.currentReportId], [b.id, c.id]);
  console.log('PASS symbol-only diff still returns B → C');

  await id('enable-trail-desktop').click();
  await nav('archive');
  await entry('archive', b).waitFor();
  assert.equal(await id('desktop-list-archive').locator('[data-item="' + symbol + '"]').count(), 3);
  await capture('archive');
  await entry('archive', b).click();
  await expectReport(b);
  assert.equal(await id('report-version').inputValue(), b.id);
  const bookmark = id('report-bookmark');
  assert.equal(await bookmark.count(), 1, 'report bookmark missing');
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'false');
  await bookmark.press('Space');
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'true');
  await capture('07-bookmarked-B');
  await id('report-version').selectOption(c.id);
  await expectReport(c);
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'false');
  await page.reload();
  await nav('archive');
  await entry('archive', b).waitFor();
  await id('archive-bookmarked').click();
  await entry('archive', c).waitFor({ state: 'detached' });
  assert.equal(await id('desktop-list-archive').locator('button[data-report-id]').count(), 1);
  await capture('14-bookmarked-B');
  await entry('archive', b).click();
  await expectReport(b);
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'true');
  await bookmark.click();
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'false');
  await nav('archive');
  await entry('archive', b).waitFor();
  await id('archive-bookmarked').click();
  await entry('archive', b).waitFor({ state: 'detached' });
  assert.equal(await id('desktop-list-archive').locator('button[data-report-id]').count(), 0);
  await id('archive-all').click();
  await entry('archive', b).click();
  await expectReport(b);
  console.log('PASS bookmark follows B across versions and reload, filter clears on removal');
  await id('research-next-action').getByRole('button', { name: '保存为投资逻辑', exact: true }).click();
  await id('thesis-saved-banner').waitFor();
  const saved = await page.evaluate(symbol => window.electronAPI.thesis.list(symbol), symbol);
  assert.equal(saved.ok, true);
  assert.equal(saved.data.length, 1);
  const [thesis] = saved.data;
  assert.equal(thesis.sourceReportId, b.id);
  assert.equal(thesis.summary, b.summary);
  assert.deepEqual(thesis.evidenceRefs, b.sections.flatMap(section => section.evidence));
  await capture('saved-B');
  console.log('PASS archive B saved with original evidence', thesis.id, thesis.sourceReportId,
    thesis.evidenceRefs.map(ref => ref.runId));

  await nav('thesis');
  await id('thesis-open-report').waitFor();
  assert.equal(await id('thesis-open-report').getAttribute('title'), b.id);
  await id('thesis-panel').locator('.trail-thesis-subtitle[title="' + b.id + '"]').waitFor();
  await capture('thesis-B');
  await id('thesis-open-report').click();
  await expectReport(b);
  await expectComparison(a, b, 2, 'desktop-AB');

  await nav('graph');
  const graph = id('desktop-graph');
  await graph.locator('.jg-meta button').first().click();
  await page.getByText(b.summary, { exact: true }).first().waitFor();
  await page.getByRole('dialog').getByRole('button', { name: '返回图谱' }).click();
  assert.equal(await page.locator('.td-recent[title^="' + symbol + ' · "]').count(), 1);
  await id('graph-report').click();
  await expectReport(b);
  console.log('PASS historical graph returns B without duplicating latest report');

  await nav('tasks');
  await entry('tasks', c).click();
  await expectReport(c);
  await expectComparison(b, c, 3, 'desktop-BC');

  await nav('archive');
  await entry('archive', single).click();
  await expectReport(single);
  assert.equal(await id('what-changed').count(), 0);
  assert.equal(await id('report-comparison').count(), 0);
  assert.equal(await research('getDiff', { symbol: other }), undefined);
  await capture('single');
  const mismatch = await page.evaluate(input => window.electronAPI.research.getDiff(input),
    { symbol, previousReportId: single.id, currentReportId: b.id });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.error.code, 'REPORT_NOT_FOUND');
  console.log('PASS single version, cross-symbol comparison rejected', mismatch.error.code);

  // Move only the test profile's B payload, leaving its index and C intact.
  await nav('archive');
  await entry('archive', b).waitFor();
  assert.match(b.id, /^[a-zA-Z0-9_-]+$/);
  const file = join(profile, 'store', 'research', 'reports', b.id + '.json');
  renameSync(file, file + '.held');
  try {
    await entry('archive', b).click();
    await id('report-unavailable').waitFor();
    assert.equal(await id('research-report').count(), 0);
    assert.equal(await id('research-next-action').count(), 0);
    assert.equal(await id('report-comparison').count(), 0);
    const missing = await page.evaluate(input => window.electronAPI.research.getDiff(input),
      { symbol, previousReportId: a.id, currentReportId: b.id });
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, 'REPORT_NOT_FOUND');
    const rejected = await page.evaluate(input => window.electronAPI.thesis.saveFromReport(input),
      { symbol, reportId: b.id });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.error.code, 'REPORT_NOT_FOUND');
    await capture('missing-B');
    console.log('PASS missing B blocked, no C fallback or cached A → B', missing.error.code);
  } finally {
    renameSync(file + '.held', file);
  }
  await id('research-panel').getByRole('button', { name: '重试', exact: true }).click();
  await expectReport(b);
  await capture('restored-B');
  console.log('PASS retry restored B', b.id);
  assert.deepEqual(errors, []);
} finally {
  const { fixtures } = await closeOffline(application);
  for (const method of ['static', 'calc-index', 'financial-report', 'dividend']) assert.ok(fixtures[method]);
}
