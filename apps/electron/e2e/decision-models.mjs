// Built desktop, isolated profile, real MiniLM files. Replace HTTP only, including all paid services.
// Set TRAIL_DECISION_DIR to the two pinned files, TRAIL_ANNUAL to the 600519 2025 PDF used by filing-decisions.
import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { annualOriginal, checkOriginal, filingOutput } from './filing-output.mjs';
import { launchOffline, closeOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = process.env.TRAIL_TEST_OUTPUT ? filingOutput(process.env.TRAIL_TEST_OUTPUT) : undefined;
checkOriginal({ ...annualOriginal, file: process.env.TRAIL_ANNUAL });
const profile = testProfile();
const { application, page } = await launchOffline(profile);
const { research, resize, capture } = researchControls(application, page, output ?? dirname(profile));
const id = key => page.getByTestId(key);
const symbol = '600519.SH';
const question = '合同负债下降能说明需求走弱吗？经销商付款条件是否变更？';
const api = async (method, input) => {
  const result = await page.evaluate(([method, data]) => window.electronAPI.filings[method](data), [method, input]);
  assert.ok(result.ok, result.error?.code);
  return result.data;
};
const audit = () => application.evaluate(() => globalThis.decisionAudit);
try {
  await resize(1420, 940);
  await application.evaluate(({ net, dialog }, [root, pdf, expectedQuestion]) => {
    const fs = process.getBuiltinModule('fs');
    const path = process.getBuiltinModule('path');
    const calls = globalThis.decisionAudit = { downloads: 0, batches: 0, confirmations: 0, allow: false };
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [pdf] });
    dialog.showMessageBox = async (_, options) => {
      const lines = options.detail?.split('\n') ?? [];
      if (!lines.some(line => line === 'https://api.zleap.com')) return { response: 0 };
      const budget = calls.confirmations < 2 ? 3 : 1;
      if (!lines.includes(expectedQuestion) || !lines.includes('600519.SH') || !lines.includes('Zleap · Zev-1')
        || !options.detail.includes('最多 ' + budget + ' 次') || !options.detail.includes('1 份原件')
        || options.defaultId !== 0 || options.cancelId !== 0) throw Error('Incomplete or unsafe consent prompt');
      calls.confirmations++;
      return { response: calls.allow ? 1 : 0 };
    };
    net.fetch = async (url, init) => {
      if (url.startsWith('https://huggingface.co/')) {
        calls.downloads++;
        const name = new URL(url).pathname.split('/').pop();
        if (!['tokenizer.json', 'model_quint8_avx2.onnx'].includes(name)) throw Error('Unexpected download');
        return new Response(fs.readFileSync(path.join(root, name)));
      }
      if (url !== 'https://api.zleap.com/v1/systemone' || init.headers.Authorization !== 'Bearer fixture-only') {
        throw Error('Unexpected provider');
      }
      calls.batches++;
      const questions = JSON.parse(init.body).questions;
      return Response.json({ answers: Object.fromEntries(Object.keys(questions).map(name => [name, { type: 'noul', noul: .85 }])) });
    };
  }, [resolve(process.env.TRAIL_DECISION_DIR), resolve(process.env.TRAIL_ANNUAL), question]);
  if (!await id('desktop').count()) {
    await page.locator('[data-testid="desktop"],[data-testid="enable-trail-desktop"]').first().waitFor();
    if (!await id('desktop').count()) await id('enable-trail-desktop').click();
  }
  await id('desktop-nav-settings').click();
  if (await id('desktop-welcome').count()) await id('disclaimer-accept').click();
  await page.getByRole('tab', { name: '模型服务' }).click();
  await id('decision-install').click();
  await id('decision-local-test').waitFor({ timeout: 30000 });
  assert.equal(await id('decision-default').inputValue(), 'local');
  assert.equal((await audit()).downloads, 2);
  await id('decision-cloud').click();
  assert.ok(await id('decision-provider').locator('option').count() >= 10);
  await id('decision-provider').selectOption('dtmaas');
  assert.equal(await id('decision-endpoint').inputValue(), 'https://maas-api.antdigital.com/v1/systemone');
  await id('decision-model').selectOption('lingdt-decision-1.1-4b');
  await id('decision-provider').selectOption('siliconflow');
  assert.equal(await id('decision-model').inputValue(), 'BAAI/bge-reranker-v2-m3');
  await id('decision-key').fill('never-reuse');
  await id('decision-provider').selectOption('zleap');
  assert.equal(await id('decision-key').inputValue(), '');
  await id('decision-key').fill('fixture-only');
  await id('decision-test').click();
  await id('decision-settings').getByRole('status').waitFor();
  await id('decision-save').click();
  await id('decision-cloud').waitFor();
  assert.equal(await id('decision-default').inputValue(), 'zleap');
  assert.equal((await audit()).batches, 1);
  const state = await api('decisions', { action: 'status' });
  assert.ok(!JSON.stringify(state).includes('fixture-only'));
  assert.ok(!readFileSync(join(profile, 'decision-models.json'), 'utf8').includes('fixture-only'));

  const { tickets } = await api('command', { action: 'pick' });
  const { job } = await api('command', { action: 'import', symbol, ticket: tickets[0].ticket,
    period: '2025-12-31', published: '2026-04-17' });
  let document;
  for (let i = 0; !document && i < 300; i++) {
    const data = await api('command', { action: 'list', symbol });
    const current = data.jobs.find(j => j.id === job.id);
    assert.notEqual(current.state, 'failed');
    document = data.documents.find(d => d.id === current.documentId);
    if (!document) await page.waitForTimeout(150);
  }
  assert.equal(document?.hash, annualOriginal.hash);
  await id('desktop-nav-entry').click();
  await id('entry-ticker').fill(symbol);
  await id('entry-question').fill(question);
  await id('entry-attachment').click();
  await id('entry-filings').click();
  await id('filing-open').first().click();
  await page.locator('[data-testid="filing-canvas"][data-page="1"][data-ready="true"]').waitFor();
  await id('filing-page').fill('58');
  await id('filing-page').press('Enter');
  await page.locator('[data-testid="filing-segment"][data-segment-id="p58-s11"]').click();
  await id('filing-toggle').click();
  await id('filing-back').click();
  await id('filing-close').click();
  await id('entry-options').click();
  await id('entry-strategy').selectOption('value');
  await id('entry-submit').click();
  assert.equal(await id('plan-decision').inputValue(), 'multi');
  const revision = state.routes[0].revision;
  const select = async value => {
    await id('decision-picker').selectOption(value);
    await page.locator('[data-testid="plan-decision"]:enabled').waitFor();
    assert.equal(await id('decision-picker').inputValue(), value);
  };
  assert.equal(await id('decision-picker').inputValue(), revision);
  await select('local');
  await select(revision);
  await capture('decision-plan');
  await id('plan-start').click();
  await page.locator('[data-testid="request-plan"] [role="alert"]').first().waitFor();
  assert.equal((await audit()).confirmations, 1);
  assert.equal((await audit()).batches, 1);
  await application.evaluate(() => { globalThis.decisionAudit.allow = true; });
  await select('local');
  await select(revision);
  await id('plan-start').click();
  await id('report-lookup').waitFor({ timeout: 40000 });
  const reportId = await id('research-report').getAttribute('data-report-id');
  const report = await research('getReport', { reportId });
  assert.equal(report.plan.request.options.decisionRoute.revision, revision);
  assert.equal(report.retrieval.method, 'sag2-v1');
  const before = await audit();
  assert.equal(before.confirmations, 2);
  assert.ok(before.batches >= 3 && before.batches <= 4);
  const direct = { symbol, documentIds: [document.id], query: question, decision: 'single',
    decisionRoute: report.plan.request.options.decisionRoute };
  await application.evaluate(() => { globalThis.decisionAudit.allow = false; });
  await assert.rejects(api('search', direct), /FILING_DENIED/);
  assert.equal((await audit()).batches, before.batches);
  await application.evaluate(() => { globalThis.decisionAudit.allow = true; });
  const scored = await api('search', direct);
  assert.equal(scored.path.model, 'Zleap · Zev-1');
  assert.equal(scored.path.calls, 1);
  const finished = await audit();
  assert.equal(finished.batches, before.batches + 1);
  assert.equal(finished.confirmations, 4);
  await api('decisions', { action: 'remove', provider: 'zleap' });
  await assert.rejects(api('search', direct), /FILING_DENIED/);
  const replay = await api('search', { reportId, query: question });
  assert.equal(replay.path.model, 'Zleap · Zev-1');
  assert.deepEqual(await audit(), finished);
  const local = await api('search', { symbol, documentIds: [document.id], query: question, decision: 'multi' });
  assert.equal(local.path.method, 'multi');
  assert.ok(local.path.model.includes('MiniLM'));
  assert.deepEqual(await audit(), finished);
  const request = structuredClone(report.plan.request);
  delete request.options.decisionRoute;
  const preview = await research('preview', request);
  const run = await research('start', { request, planId: preview.id });
  const until = Date.now() + 45000;
  let done;
  do {
    await page.waitForTimeout(200);
    done = await research('getRun', { runId: run.id });
  } while (!done.reportId && Date.now() < until && ['queued', 'fetching', 'synthesizing'].includes(done.status));
  assert.ok(done.reportId, done.status);
  const second = await research('getReport', { reportId: done.reportId });
  assert.equal(second.retrieval.method, 'sag2-v1');
  assert.ok(second.retrieval.decisions.steps.length >= 2);
  assert.deepEqual(await audit(), finished);
  console.log('PASS local install and research, cloud settings and consent, switching, revoked route, offline replay', finished);
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-540));
  await capture('decision-failure').catch(() => {});
  throw error;
} finally { await closeOffline(application); }
