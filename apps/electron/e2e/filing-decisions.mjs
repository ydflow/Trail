// Real local PDFs and isolated CPU inference. The market CLI and OS picker are fixtures.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';
import { benchmark } from './retrieval-gold.mjs';
import { filingOutput } from './filing-output.mjs';

const output = filingOutput(process.env.TRAIL_TEST_OUTPUT);
const profile = testProfile();
const save = (name, value) => writeFileSync(join(output, name + '.json'), JSON.stringify(value, null, 2));
const { symbol } = benchmark;
const question = '合同负债下降能说明需求走弱吗？经销商付款条件是否变更？';
const gold = ['p58-s11', 'p102-s100', 'p122-s18'];
const files = [
  { file: process.env.TRAIL_ANNUAL, period: '2025-12-31', published: '2026-04-17', ref: gold[0],
    hash: '474905deeaf0f875fc0a1b097a626c0c7852c427faadc5d7fc7816cbf45ea288' },
  ...['Q1', 'Q3'].map((q, i) => ({
    file: join(process.env.TRAIL_FILING_ORIGINALS, '600519-2026-' + q + '.pdf'),
    period: benchmark.periods[i], published: benchmark.dates[i], hash: benchmark.hashes[i],
    ref: i ? 'p7-s9' : 'p7-s3',
  })),
];
const layout = {};
let original;

async function session(label, decisions, run) {
  const { application, page } = await launchOffline(profile, { decisions });
  const child = application.process();
  const { capture, resize, research } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const invoke = async (method, input) => {
    const reply = await page.evaluate(([m, data]) => window.electronAPI.filings[m](data), [method, input]);
    assert.ok(reply.ok, reply.error?.code);
    return reply.data;
  };
  const filing = data => invoke('command', data);
  async function shot(name) {
    console.log('Capture', name);
    await capture(name);
    const measurements = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('.td-rail,.td-main,.td-assistant,.td-scroll,.td-document,.tk-controls,.tk-flow,.tk-hit,.tk-assistant,.tp-models,.tx-map nav,.tx-map button,.tx-probe,.tx-branch,.tx-budget,.tx-review,.jg,.jg-stage,.jg-tools,.jg-dock,.jg-card,.jg-meta,.rv,.rv-aside,.rv nav,.rv-versions,.rv-card,.rv-refs,.ar-series,.ft,.ft-banner,.ft-steps,.ft-trials,.ft-inbox,.lm,.lm-rule,.lm-list,.lm-fields,.lm-row,.lm-panel,.lm-chat')];
      return { width: innerWidth, height: innerHeight, dark: document.documentElement.classList.contains('dark'),
        columns: nodes.filter(n => n.matches('.td-rail,.td-main,.td-assistant')).map(n => n.getBoundingClientRect().width),
        overflow: nodes.filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map(n => n.className) };
    });
    layout[name] = measurements;
    save('layout', layout);
    assert.deepEqual(measurements.overflow, []);
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }
  const open = async reportId => {
    await id('desktop-nav-entry').click();
    await id('entry-open-' + reportId).click();
    await page.locator('[data-testid="research-report"][data-report-id="' + reportId + '"]').waitFor();
    await page.locator('[data-testid="open-checks"]:enabled').waitFor();
  };
  const assistant = async () => {
    await id('agent-lookup').click();
    await id('lookup-symbol').fill(symbol);
    await id('lookup-file').nth(2).waitFor();
    for (const box of await id('lookup-file').all()) await box.check();
    await id('lookup-mode').selectOption('multi');
    await id('lookup-question').fill(question);
    await id('lookup-submit').click();
    await id('decision-map').waitFor({ timeout: 30000 });
  };
  try {
    await resize(1536, 960);
    if (label === 'run') {
      await id('enable-trail-desktop').or(id('desktop')).first().waitFor();
      if (await id('enable-trail-desktop').isVisible()) {
        if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
        await id('enable-trail-desktop').click();
      }
      await id('desktop-nav-entry').click();
      await id('desktop-welcome').or(id('entry-ticker')).first().waitFor();
      if (await id('desktop-welcome').isVisible()) await id('disclaimer-accept').click();
      await id('entry-ticker').waitFor();
    }
    await id('desktop').waitFor();
    page.on('dialog', async d => { console.log('Unexpected dialog', d.type()); await d.dismiss(); });
    await run({ application, page, research, id, filing, invoke, resize, shot, assistant, open, profile });
    assert.deepEqual(errors, []);
    console.log('PASS', label);
  } catch (e) {
    console.log(String(e));
    await capture('failure-' + label).catch(() => {});
    console.log(errors, (await page.locator('body').innerText().catch(() => '')).slice(-560));
    throw e;
  } finally {
    if (child.exitCode === null && !child.signalCode) {
      save('audit-' + label, await closeOffline(application));
    }
  }
}

async function importFiles({ application, filing }, files) {
  await application.evaluate(({ dialog }, filePaths) => {
    const original = dialog.showOpenDialog;
    dialog.showOpenDialog = async () => {
      dialog.showOpenDialog = original;
      return { canceled: false, filePaths };
    };
  }, files.map(f => resolve(f.file)));
  const { tickets } = await filing({ action: 'pick' });
  assert.equal(tickets.length, files.length);
  for (const [i, { ticket }] of tickets.entries()) {
    const f = files[i];
    const { job } = await filing({ action: 'import', ticket, symbol, period: f.period, published: f.published });
    const deadline = Date.now() + 60000;
    while (!f.id) {
      const { jobs, documents } = await filing({ action: 'list', symbol });
      const item = jobs.find(j => j.id === job.id);
      assert.notEqual(item.state, 'failed', item.error);
      const doc = documents.find(d => d.id === item.documentId);
      if (doc) {
        assert.equal(doc.hash, f.hash);
        f.id = doc.id;
      }
      assert.ok(Date.now() < deadline);
      if (!doc) await new Promise(done => setTimeout(done, 100));
    }
  }
  console.log('Imported', files.length);
}

async function prepare(ctx, selected = files) {
  const { page, id } = ctx;
  await importFiles(ctx, selected);
  await id('desktop-nav-entry').click();
  await id('entry-ticker').fill(symbol);
  await id('entry-question').fill(question);
  await id('entry-attachment').click();
  await id('entry-filings').click();
  for (const { id: doc, ref } of selected) {
    console.log('Select', ref);
    await page.locator('[data-testid="filing-document"][data-document-id="' + doc + '"]').getByTestId('filing-open').click();
    await page.locator('[data-testid="filing-canvas"][data-page="1"][data-ready="true"]').waitFor();
    await id('filing-page').fill(ref.slice(1).split('-')[0]);
    await id('filing-page').press('Enter');
    await page.locator('[data-testid="filing-segment"][data-segment-id="' + ref + '"]').click();
    await id('filing-highlight').waitFor();
    await id('filing-toggle').click();
    assert.equal(await id('filing-toggle').getAttribute('aria-pressed'), 'true');
    await id('filing-back').click();
  }
  await id('filing-close').click();
  await id('entry-options').click();
  await id('entry-strategy').selectOption('value');
  await id('entry-submit').click();
  assert.equal(await id('plan-decision').inputValue(), '');
  await id('plan-decision').selectOption('multi');
  await page.locator('[data-testid="plan-decision"]:enabled').waitFor();
  assert.equal(await id('plan-decision').inputValue(), 'multi');
}

async function checkInitial(ctx) {
  const { id, page, filing, invoke, research, resize, shot, assistant } = ctx;
  await prepare(ctx);
  await shot('03-plan');
  await id('plan-permissions').click();
  await id('permission-tab-models').click();
  await shot('04-model');
  await id('permissions-back').click();
  await id('plan-start').click();
  await id('decision-progress').waitFor({ timeout: 25000 });
  await shot('05-running');
  await id('report-lookup').waitFor({ timeout: 45000 });
  original = await id('research-report').getAttribute('data-report-id');
  const report = await research('getReport', { reportId: original });
  save('run', { reportId: original, runId: report.verification.runId, plan: report.plan.id,
    strategy: report.strategyId, tools: report.capabilityRuns, trace: report.retrieval, usage: report.usage });
  assert.equal(report.retrieval.method, 'sag2-v1');
  assert.equal(report.usage.modelCalls, 4);
  await shot('07-report');
  await id('open-execution').click();
  await id('trace-decisions').locator('summary').click();
  await shot('16-decisions');
  await id('execution-back').click();
  await id('report-lookup').click();
  await id('decision-round').nth(2).waitFor();
  for (const [i, ref] of gold.entries()) {
    await id('decision-round').nth(i).click();
    await page.locator('[data-testid="filing-viewer"][data-segment-id="' + ref + '"]').waitFor();
    await id('filing-highlight').waitFor();
    assert.equal(await id('filing-highlight').getAttribute('data-page'), ref.slice(1).split('-')[0]);
    await shot('21-round-' + (i + 1));
  }
  await id('lookup-round-only').check();
  assert.equal(await id('lookup-hit').count(), 1);
  await page.locator('.tx-map summary').click();
  await shot('21-reasons');
  await page.locator('.tx-map summary').click();
  await id('lookup-round-only').uncheck();
  await id('lookup-back').click();
  await assistant();
  assert.equal(await id('decision-map').getAttribute('data-method'), 'multi');
  await id('decision-map').scrollIntoViewIfNeeded();
  await shot('21-assistant');
  await id('lookup-close').click();

  const results = {};
  for (const query of [question, '经销商付款条件变更条款']) {
    const rows = [];
    for (const decision of [undefined, 'single', 'multi']) {
      const result = await invoke('search', { symbol, documentIds: files.map(f => f.id), query,
        cutoffMs: Date.parse('2026-11-01T23:59:59.999+08:00'), ...(decision && { decision }) });
      const locations = [];
      for (const { ref, page: n } of result.hits) {
        const source = await filing({ action: 'open', symbol, ...ref });
        assert.equal(source.page, n);
        assert.ok(source.segments.some(s => s.id === ref.segmentId));
        locations.push(ref.segmentId);
      }
      assert.equal(result.stop, 'insufficient');
      assert.equal(new Set(locations).size, locations.length);
      if (query === question && decision === 'multi') assert.ok(gold.every(k => locations.includes(k)));
      rows.push({ mode: decision ?? 'keyword', locations, ms: result.elapsedMs, stop: result.stop,
        calls: result.path?.calls ?? 0, cost: 0, path: result.path });
      results[query] = rows;
      save('comparison', results);
    }
  }
  const early = await invoke('search', { symbol, documentIds: files.map(f => f.id), query: question,
    decision: 'multi', cutoffMs: Date.parse('2026-04-16T23:59:59+08:00') });
  assert.equal(early.hits.length + early.path.calls, 0);
  await id('report-lookup').click();
  await id('decision-map').waitFor();
  await resize(900, 700);
  await id('workspace-theme-toggle').click();
  await shot('21-narrow-dark');
  await id('workspace-theme-toggle').click();
}

async function checkRestart({ id, open, assistant, shot, filing, research, invoke }) {
  await open(original);
  await id('report-lookup').click();
  await id('decision-round').nth(2).waitFor();
  await id('decision-round').last().click();
  await id('filing-highlight').waitFor();
  await shot('21-restart');
  await id('lookup-back').click();
  await assistant();
  assert.equal(await id('decision-map').getAttribute('data-method'), 'keyword');
  assert.equal(await id('decision-map').getAttribute('data-stop'), 'disabled');
  await id('decision-map').scrollIntoViewIfNeeded();
  await shot('21-disabled');
  await id('lookup-close').click();
  await filing({ action: 'delete', symbol, documentId: files[0].id });
  assert.ok((await research('checkReport', { reportId: original, action: 'read' })).blocked);
  const remaining = await invoke('search', { reportId: original, query: question });
  assert.equal(remaining.path, undefined);
  assert.ok(!remaining.hits.some(h => h.ref.documentId === files[0].id));
}

if (process.argv.includes('--holdings')) {
  const { verifyHoldingReview } = await import('./holding-review.mjs');
  await verifyHoldingReview({ session, prepare, save });
} else if (process.argv.includes('--tracking')) {
  const { verifyTracking } = await import('./verify-tracking.mjs');
  await verifyTracking({ session, prepare, importFiles, save, files });
} else if (process.argv.includes('--review')) {
  const { verifyReview } = await import('./verify-review.mjs');
  await verifyReview({ session, prepare, save });
} else if (process.argv.includes('--graph')) {
  const { verifyGraph } = await import('./verify-graph.mjs');
  await verifyGraph({ session, prepare, save, files });
} else if (process.argv.includes('--learning')) {
  const { verifyLearning } = await import('./verify-learning.mjs');
  await verifyLearning({ session, prepare, save, files });
} else if (process.argv.includes('--probe')) {
  const { verifyProbe } = await import('./verify-probe.mjs');
  await verifyProbe({ session, prepare, save, files });
} else {
  await session('run', true, checkInitial);
  await session('restart', false, checkRestart);
}
console.log('PASS', Object.keys(layout).length, 'filing decision states');
