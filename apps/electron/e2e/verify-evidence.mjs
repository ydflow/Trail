// Actual Windows desktop, local PDFs and product IPC. Only the native chooser
// answer and market CLI are fixtures. No credentials, clipboard writes or network.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const lookup = process.argv.includes('--lookup');
const profile = testProfile();
const symbol = '600519.SH';
const output = resolve(process.env.TRAIL_TEST_OUTPUT);
mkdirSync(output, { recursive: true });
writeFileSync(join(profile, 'verify-ttm'), '');
const save = (file, data) => writeFileSync(join(output, file + '.json'), JSON.stringify(data, null, 2));
const layout = {};
const docs = [];
async function until(read) {
  const end = Date.now() + 45000;
  do {
    const value = await read();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  } while (Date.now() < end);
  throw new Error('Timed out waiting for the local desktop');
}
let original, blocked, corrected;

async function session(name, test) {
  const { application, page } = await launchOffline(profile);
  const { capture, resize, research } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const call = (group, method, data) => page.evaluate(([g, m, d]) => window.electronAPI[g][m](d), [group, method, data]);
  async function filings(input) {
    const result = await call('filings', 'command', input);
    assert.ok(result.ok, result.error?.code);
    return result.data;
  }
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  async function shot(file) {
    await capture(file);
    const metrics = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.td-rail,.td-main,.td-assistant,.td-document,.tv-row,.tv-aside,.tv-card,.tv-impact,.tv-formula,.td-scroll,.tk-document,.tk-assistant,.tk-flow,.tk-hit,.tk-controls')];
      return { width: innerWidth, height: innerHeight, dark: document.documentElement.classList.contains('dark'),
        columns: nodes.filter(n => n.matches('.td-rail,.td-main,.td-assistant')).map(n => n.getBoundingClientRect().width),
        overflow: nodes.filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map(n => n.className) };
    });
    save('layout', Object.assign(layout, { [file]: metrics }));
    assert.deepEqual(metrics.overflow, []);
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }
  async function refused(reportId) {
    for (const [group, method] of [['export', 'markdown'], ['export', 'shareCard'], ['thesis', 'saveFromReport']]) {
      const result = await call(group, method, { symbol, reportId });
      assert.equal(result.ok, false, method);
      assert.equal(result.error.code, 'REPORT_BLOCKED');
    }
  }
  const row = field => page.locator('[data-testid="check-row"][data-id="' + field + '"]');
  const checks = reportId => research('checkReport', { reportId, action: 'read' });
  const open = async reportId => {
    await id('desktop-nav-entry').click();
    await id('entry-open-' + reportId).click();
    await page.locator('[data-testid="research-report"][data-report-id="' + reportId + '"]').waitFor();
    await page.locator('[data-testid="open-checks"]:enabled').waitFor();
  };
  try {
    await resize(1536, 960);
    if (name === 'run') {
      await id('enable-trail-desktop').waitFor();
      if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
      await id('enable-trail-desktop').click();
    }
    await id('desktop').waitFor();
    await test({ id, page, application, research, resize, checks, row, call, shot, filings, open, refused });
    assert.deepEqual(errors, []);
    console.log('PASS', name);
  } catch (error) {
    await capture('failure-' + name).catch(() => {});
    console.log(await page.locator('.td-document').innerText({ timeout: 500 }).catch(() => 'no document'));
    throw error;
  } finally { save('audit-' + name, await closeOffline(application)); }
}

await session('run', async ({ application, page, filings, research, checks, row, call, open, id, shot, refused, resize }) => {
  const refs = [];
  const paths = ['Q1', 'Q3'].map(q => resolve(process.env.TRAIL_FILING_ORIGINALS, '600519-2026-' + q + '.pdf'));
  await application.evaluate(({ dialog }, filePaths) => {
    const original = dialog.showOpenDialog;
    dialog.showOpenDialog = async () => {
      dialog.showOpenDialog = original;
      return { canceled: false, filePaths };
    };
  }, paths);
  const { tickets } = await filings({ action: 'pick' });
  assert.equal(tickets.length, 2);
  for (const [i, { ticket }] of tickets.entries()) {
    const period = i ? '2026-09-30' : '2026-03-31';
    const published = i ? '2026-10-31' : '2026-04-25';
    const { job } = await filings({ action: 'import', ticket, symbol, period, published });
    const doc = await until(async () => {
      const { jobs, documents } = await filings({ action: 'list', symbol });
      const item = jobs.find(j => j.id === job.id);
      assert.notEqual(item.state, 'failed');
      return documents.find(d => d.id === item.documentId && d.period === period);
    });
    docs.push(doc.id);
    for (const [number, field] of [[7, '合同负债'], [1, '营业收入']]) {
      const { segments } = await filings({ action: 'open', documentId: doc.id, symbol, page: number });
      const key = segments.find(s => s.text.trim() === field);
      const cell = segments.find(s => s.table === key.table && s.row === key.row && s.column === 2);
      refs.push({ documentId: doc.id, segmentId: cell.id });
    }
  }
  const request = {
    version: 1, symbol, question: '两期合同负债、营业收入和股价分别是多少？核对估值。', model: 'local',
    timeZone: 'Asia/Shanghai', mode: 'standard', allowedSources: ['market', 'company'], strategyId: 'comprehensive',
    permissions: { personalNotes: false, portfolio: false, externalModel: false },
    options: { tools: ['market.quote', 'company.profile', 'company.valuation'] },
    budget: { modelCalls: 1, toolCalls: 3 }, filingRefs: refs,
  };
  const plan = await research('preview', request);
  const run = await research('start', { request, planId: plan.id });
  original = await until(async () => (await research('getRun', { runId: run.id })).reportId);
  const report = await research('getReport', { reportId: original });
  const audit = await checks(original);
  save('verification', { runId: run.id, strategy: plan.request.strategyId, calls: report.capabilityRuns, audit });
  assert.equal(audit.blocked, false);
  const delta = audit.claims.find(c => c.field === '合同负债' && c.sources.length === 2);
  assert.equal(delta?.status, 'supported');
  assert.equal(delta.sources[0].basis, 'balance');
  assert.equal(audit.claims.filter(c => c.field === '营业收入' && c.sources[0].basis === 'quarter').length, 3);
  assert.equal(audit.claims.find(c => c.id === 'peTtm')?.expected, '25.00');
  await open(original);
  if (lookup) {
    const { verifyLookup } = await import('./verify-lookup.mjs');
    return verifyLookup({ docs, report, research, call, filings, page, id, shot, resize, save });
  }
  await row(delta.id).click();
  await id('filing-highlight').waitFor();
  await shot('07-source');
  await page.locator('.tv-periods button').last().click();
  await id('filing-highlight').waitFor();
  assert.match(await id('filing-location').innerText(), /合同负债/);
  await shot('07-denominator');
  await id('check-question').fill('怎么计算？');
  await id('check-question').press('Enter');
  assert.ok((await page.locator('.tv-ask').innerText()).includes(delta.formula));
  await shot('07-followup');
  await id('check-question').fill('这说明需求走弱吗');
  await id('check-question').press('Enter');
  assert.match(await page.locator('.tv-ask').innerText(), /不足/);
  await id('open-checks').click();
  await row('peTtm').click();
  await id('check-edit').click();
  await id('draft-value').fill('250.00');
  await id('draft-save').click();
  await id('open-checks').getByText('已拦截').waitFor();
  blocked = await id('research-report').getAttribute('data-report-id');
  assert.notEqual(original, blocked);
  await refused(blocked);
  assert.equal((await call('research', 'checkReport', { reportId: blocked, action: 'correct', claimId: 'peTtm', value: '19' })).ok, false);
  await id('open-checks').click();
  const bad = await checks(blocked);
  const error = bad.claims.find(c => c.status === 'contradicted');
  assert.ok(bad.blocked && error.inSummary && error.draft === '250.00');
  assert.match(await id('check-formula').innerText(), /5\.14 = 25\.00/);
  await shot('17-blocked');
  await page.locator('.tv-impact summary').click();
  await shot('17-impact');
  await id('workspace-theme-toggle').click();
  await resize(900, 700);
  await shot('17-narrow');
  await resize(1536, 960);
  await id('workspace-theme-toggle').click();
  await id('checks-correct').click();
  await page.locator('[data-testid="research-report"]:not([data-report-id="' + blocked + '"])').waitFor();
  await id('export-menu-trigger').waitFor();
  corrected = await id('research-report').getAttribute('data-report-id');
  const ok = await checks(corrected);
  assert.ok(!ok.blocked && ok.claims.find(c => c.id === 'peTtm')?.status === 'supported');
  save('versions', { original, blocked, corrected, error, correctedCheck: ok.claims.find(c => c.id === 'peTtm') });
  assert.equal((await checks(blocked)).blocked, true);
  const result = await call('export', 'markdown', { reportId: corrected });
  assert.ok(result.ok && result.data.includes(corrected) && result.data.includes(delta.formula));
  assert.ok(!result.data.includes('250.00') && !result.data.includes(request.question) && !result.data.includes('.pdf'));
  await id('open-checks').click();
  await row('peTtm').click();
  await shot('17-corrected');
  await id('checks-supported').click();
  await id('checks-issues').click();
  await id('checks-all').click();
  await id('checks-rework').click();
  assert.equal(await id('entry-question').inputValue(), request.question);
  await shot('02-rework');
});

await session('restart', async ({ id, open, checks, refused, shot, filings, row, research, call }) => {
  if (lookup) {
    const { verifyRevocation } = await import('./verify-lookup.mjs');
    return verifyRevocation({ docs, original, id, open, call, research, shot, filings, refused });
  }
  await open(corrected);
  await row('delta-合同负债').click();
  await id('filing-highlight').waitFor();
  await shot('07-restart');
  await id('report-version').selectOption(blocked);
  await id('open-checks').getByText('已拦截').waitFor();
  await refused(blocked);
  await id('desktop-nav-entry').click();
  await filings({ action: 'delete', symbol, documentId: docs[0] });
  const missing = await checks(corrected);
  assert.ok(missing.blocked);
  assert.ok(!missing.claims.some(c => c.sources.some(s => s.ref?.documentId === docs[0])));
  await refused(corrected);
  await open(corrected);
  await shot('07-missing');
});
console.log('PASS', Object.keys(layout).length, lookup ? 'lookup states' : 'desktop states and three linked versions');
