// Exercise the built desktop, IPC, plan hashing and persisted results. Only the
// market CLI uses offline fixtures. No real files, microphone or cloud account.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT ?? 'artifacts/research-plan');
mkdirSync(output, { recursive: true });
const symbol = '600519.SH';
const question = '合同负债下降能说明需求走弱吗？';
const cutoff = '2026-11-02T17:00';
const save = (name, data) => writeFileSync(join(output, name + '.json'), JSON.stringify(data, null, 2));

const profile = testProfile();
const marker = '移除后不得出现在计划中的本地附件';
const input = {
  version: 1, symbol, question, cutoff, timeZone: 'Asia/Shanghai', mode: 'debate',
  allowedSources: ['company', 'market'], strategyId: 'comprehensive', model: 'local',
  options: { maxMinutes: 5 },
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 16, modelCalls: 1 },
};
const tools = ['company.financials', 'market.quote', 'market.kline'];
const layout = {};

async function session(name, dataDir, test) {
  const { application, page } = await launchOffline(dataDir, { notes: name === 'consent' });
  const { capture, resize, research } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  async function shot(file) {
    await capture(file);
    const metrics = await page.evaluate(() => {
      const boxes = {};
      const overflow = [];
      for (const selector of ['body', '.td-main', '.td-rail', '.td-scroll', '.td-assistant',
        '.td-entry', '.td-entry-form', '.td-plan-path', '[data-testid="request-plan"]',
        '[data-testid="request-permissions"]', '[data-testid="request-context"]', '[role="dialog"]']) {
        const el = document.querySelector(selector);
        if (!el?.getClientRects().length) continue;
        const { x, y, width, height } = el.getBoundingClientRect();
        boxes[selector] = [x, y, width, height].map(Math.round);
        if (el.scrollWidth > el.clientWidth + 1) overflow.push(selector);
      }
      return { width: innerWidth, height: innerHeight, scale: devicePixelRatio, boxes, overflow };
    });
    layout[file] = metrics;
    save('layout', layout);
    assert.deepEqual(metrics.overflow, [], file + ' horizontal overflow');
    assert.equal(metrics.boxes['.td-main'][1], 0);
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }

  try {
    await resize(1536, 960);
    if (name !== 'restart') {
      await id('enable-trail-desktop').waitFor();
      if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
      await id('enable-trail-desktop').click();
    }
    await id('desktop-nav-entry').click();
    await id('entry-question').waitFor();
    const result = await test({ application, page, id, shot, resize, research });
    assert.deepEqual(errors, []);
    return result;
  } catch (error) {
    await capture('failure-' + name).catch(() => {});
    throw error;
  } finally {
    save('audit-' + name, await closeOffline(application));
  }
}

async function compose({ page, id, shot }) {
  await id('entry-ticker').fill('');
  await id('entry-question').fill(question);
  await id('entry-submit').click();
  await page.getByRole('alert').first().waitFor();
  assert.equal(await id('request-plan').count(), 0);
  await shot('02-no-symbol');
  await id('entry-question').fill('@');
  await id('entry-search').fill('600');
  await id('entry-pick-' + symbol).waitFor();
  await id('entry-pick-600276.SH').waitFor();
  await id('entry-search').press('Enter');
  assert.equal(await id('entry-ticker').inputValue(), '');
  await id('entry-search').fill('茅台');
  await id('entry-pick-' + symbol).waitFor();
  await shot('02-search');
  await id('entry-pick-' + symbol).click();
  assert.equal(await id('entry-ticker').inputValue(), symbol);
  await id('entry-question').fill(question);
  await id('entry-suggest').waitFor();
  assert.match(await id('entry-suggest').innerText(), /争议深研/);
  await shot('02-suggestion');
  await id('entry-suggest').click();
  assert.equal(await id('entry-mode').inputValue(), 'debate');
  await id('entry-cutoff').fill(cutoff);
  await id('entry-source-research').uncheck();
  await id('entry-budget').selectOption('1');
  await id('entry-submit').click();
  await page.getByRole('alert').first().waitFor();
  assert.equal(await id('request-plan').count(), 0);
  await shot('02-budget');
  await id('entry-budget').selectOption('16');
  await shot('02-settings');
  await id('entry-options').click();
  await shot('02-entry');

  // Supply just one in-memory UTF-8 fixture after reviewing the file prompt.
  await id('entry-attachment').click();
  await id('entry-file').waitFor();
  await page.keyboard.press('Escape');
  await id('entry-file').waitFor({ state: 'hidden' });
  assert.equal(await id('entry-question').inputValue(), question);
  await id('entry-attachment').click();
  await id('entry-file').setInputFiles({ name: 'sample.md', mimeType: 'text/markdown', buffer: Buffer.from(marker) });
  await page.getByRole('dialog').getByText(marker).waitFor();
  assert.equal(await id('entry-attached-text').count(), 0);
  await shot('02-attachment');
  await id('entry-attach-apply').click();
  assert.ok((await id('entry-attached-text').innerText()).includes(marker));
  assert.ok(await id('entry-assistant').isDisabled());
  await id('entry-attach-remove').click();
  assert.equal(await id('entry-attached-text').count(), 0);
  await id('entry-mic').click();
  const fallback = id('entry-voice-status').filter({ hasText: /键盘/ });
  const decline = page.getByRole('dialog').getByRole('button', { name: '取消' });
  await fallback.or(decline).waitFor();
  if (await decline.isVisible()) await decline.click();
  await fallback.waitFor();
  await shot('02-mic-fallback');
  assert.equal(await id('entry-question').inputValue(), question);
  await id('entry-preview').click();
  await id('request-plan').waitFor();
  assert.ok((await id('request-context').innerText()).includes(question));
  console.log('PASS missing ticker, ambiguous search, @, suggestion, source/time/budget, file consent and voice fallback');
}

async function denied({ page, research }, planId) {
  const remote = {
    ...input, options: { ...input.options, roles: { company: 'configured' } },
    budget: { ...input.budget, modelCalls: 2 },
  };
  const failures = [];
  for (const [method, request, code] of [
    ['preview', remote, 'RESEARCH_PERMISSION_DENIED'],
    ['preview', { ...remote, permissions: { ...input.permissions, externalModel: true } }, 'RESEARCH_MODEL_UNAVAILABLE'],
    ['preview', { ...input, options: { tools: ['research.news'] } }, 'RESEARCH_PERMISSION_DENIED'],
    ['start', { request: { ...input, permissions: { ...input.permissions, personalNotes: true } }, planId }, 'RESEARCH_PERMISSION_DENIED'],
    ['start', { request: { ...input, options: { tools } }, planId }, 'RESEARCH_PLAN_CHANGED'],
  ]) {
    const result = await page.evaluate(([method, request]) => window.electronAPI.research[method](request), [method, request]);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, code);
    failures.push({ method, request, code: result.error.code });
  }
  assert.deepEqual(await research('listRuns'), []);
  save('denied', failures);
  console.log('PASS unauthorized model, unavailable model, outside scope, private notes and changed plan refused');
}

async function edit({ page, id, research, shot }) {
  const plan = id('request-plan');
  const permissions = id('request-permissions');
  const initial = await research('preview', input);
  const tool = key => id('plan-tool-' + key);
  // Every edit must be confirmed by a new main-process digest, even if
  // controls optimistically update before the IPC reply arrives.
  async function change(action) {
    const previous = await page.locator('[data-plan-id]').first().getAttribute('data-plan-id');
    assert.ok(previous);
    await action();
    await page.waitForFunction(hash => {
      const view = document.querySelector('[data-plan-id]');
      const next = view?.dataset.planId;
      return next && next !== hash && view.getAttribute('aria-busy') === 'false';
    }, previous, { polling: 50 });
  }
  async function toggle(key, enabled) {
    const checkbox = tool(key);
    assert.equal(await checkbox.isChecked(), !enabled, key);
    await change(() => checkbox.click());
    assert.equal(await checkbox.isChecked(), enabled, key);
  }
  assert.equal(await plan.getAttribute('data-plan-id'), initial.id);
  assert.equal(initial.capabilityIds.length, 14);
  assert.equal(await id('plan-mode-debate').getAttribute('aria-pressed'), 'true');
  async function checkTheme(container) {
    const before = await container.getAttribute('data-plan-id');
    const toggle = container.getByTestId('plan-theme-toggle');
    for (const dark of [true, false]) {
      await toggle.click();
      await page.waitForFunction(value => document.documentElement.classList.contains('dark') === value, dark);
      assert.equal(await container.getAttribute('data-plan-id'), before);
    }
  }
  await shot('03-plan');
  await checkTheme(plan);
  await id('plan-date').click();
  await id('plan-cutoff').fill('2026-10-12T16:00');
  await change(() => id('plan-date-apply').click());
  assert.ok((await id('request-context').innerText()).includes('2026-10-12'));
  await change(() => id('plan-reset').click());
  assert.equal(await plan.getAttribute('data-plan-id'), initial.id);
  await change(() => id('plan-mode-quick').click());
  assert.equal(await page.locator('.td-plan-path li').count(), 3);
  await change(() => id('plan-reset').click());
  assert.equal(await plan.getAttribute('data-plan-id'), initial.id);
  await id('plan-edit').click();
  await toggle('market.quote', false);
  await id('plan-save').click();
  await change(() => id('plan-reset').click());
  assert.equal(await plan.getAttribute('data-plan-id'), initial.id);
  await change(() => id('plan-mode-standard').click());
  await id('plan-edit').click();
  assert.ok(await tool('market.quote').isChecked());
  for (const key of initial.capabilityIds) {
    if (!tools.includes(key) && key !== 'company.valuation') await toggle(key, false);
  }
  await shot('03-edit');
  await id('plan-save').click();
  await change(() => id('plan-timeout').selectOption('10'));
  await change(() => id('plan-followup').click());
  assert.ok(await id('plan-followup').isChecked());
  await id('plan-permissions').click();
  await permissions.waitFor();
  await id('permission-tab-models').click();
  const role = id('role-model-company');
  assert.equal(await role.inputValue(), 'local');
  assert.ok(await role.isEnabled());
  assert.ok(await role.locator('option[value="configured"]').isDisabled());
  assert.ok(await id('role-model-research').isDisabled());
  await shot('04-permissions');
  await checkTheme(permissions);
  assert.equal(await role.inputValue(), 'local');
  await id('permission-tab-notes').click();
  assert.ok(await id('plan-notes').isDisabled());
  assert.equal(await id('plan-notes').isChecked(), false);
  await shot('04-notes');
  await id('permission-reset').click();
  await page.locator('[data-testid="request-permissions"][aria-busy="false"]').waitFor();
  assert.equal(await id('plan-notes').isChecked(), false);
  await id('permission-tab-tools').click();
  await toggle('company.valuation', false);
  await toggle('company.valuation', true);
  await toggle('company.valuation', false);
  await shot('04-tools');
  await id('permission-preview').click();
  const dialog = id('permission-dialog');
  await dialog.waitFor();
  const contents = await dialog.innerText();
  assert.ok(!contents.includes(marker));
  assert.ok(!contents.includes(question));
  assert.ok(!contents.includes('company.valuation'));
  for (const key of [symbol, cutoff.replace('T', ' '), input.timeZone, ...tools]) assert.ok(contents.includes(key), key);
  assert.ok(contents.includes('不向外部模型发送内容'));
  assert.ok(contents.includes('笔记'));
  await shot('04-preview');
  await id('permission-preview-close').click();
  await dialog.waitFor({ state: 'hidden' });
  await id('permissions-back').click();
  assert.equal(await page.locator('.td-plan-path li').count(), tools.length);
  await change(() => id('plan-budget').selectOption('3'));
  const expected = await research('preview', {
    ...input, mode: 'standard', budget: { toolCalls: 3, modelCalls: 1 },
    options: { maxMinutes: 10, followUp: true, tools },
  });
  assert.equal(await plan.getAttribute('data-plan-id'), expected.id);
  assert.deepEqual(expected.capabilityIds, tools);
  await shot('03-edited');
  save('previews', { initial, expected, contents });
  console.log('PASS plan reset, edited tools, model and notes availability, tool grant/revoke, outbound review', expected.id);
  return expected;
}

const reportId = await session('zh', profile, async ctx => {
  const { page, application, id, shot, research } = ctx;
  await compose(ctx);
  await denied(ctx, await id('request-plan').getAttribute('data-plan-id'));
  const expected = await edit(ctx);
  assert.deepEqual(await research('listRuns'), []);
  const fixtures = () => application.evaluate(() => globalThis.offlineAudit.fixtures);
  const before = await fixtures();
  await id('plan-start').click();
  await id('research-report').waitFor({ timeout: 45000 });
  const reportId = await id('research-report').getAttribute('data-report-id');
  const report = await research('getReport', { reportId });
  const runs = await research('listRuns');
  const after = await fixtures();
  save('execution', { expected, runs, report, before, after });
  assert.equal(runs.length, 1);
  assert.equal(runs[0].reportId, reportId);
  assert.deepEqual(runs[0].plan, expected);
  assert.deepEqual(runs[0].plannedCapabilities, tools);
  assert.deepEqual(report.plan, expected);
  assert.deepEqual(report.capabilityRuns.map(run => run.capabilityId), tools);
  assert.deepEqual(report.usage, expected.request.budget);
  assert.equal(report.capabilityRuns[0].error, 'AS_OF_UNKNOWN_TIME');
  assert.deepEqual(report.followUpTools, ['company.financials']);
  assert.ok(report.capabilityRuns.slice(1).every(run => run.status === 'success'));
  assert.ok(!JSON.stringify(report).includes(marker));
  // Watchlist polling can also request quotes. It never asks for financials,
  // valuation or dividends, so those CLI counters are independent witnesses.
  assert.ok(after['financial-report'] > (before['financial-report'] ?? 0));
  for (const method of ['calc-index', 'dividend']) assert.equal(after[method], before[method]);
  assert.equal(await page.locator('[data-testid="request-plan"]').count(), 0);
  await shot('07-report');
  await id('open-execution').click();
  await id('execution-record').waitFor();
  const text = await id('execution-record').innerText();
  for (const key of tools) assert.ok(text.includes(key), key);
  assert.ok(!text.includes('company.valuation'));
  await shot('16-execution');
  console.log('PASS preview matches persisted run, actual capabilities, limits and report', runs[0].id, reportId);
  return reportId;
});

await session('restart', profile, async ({ id, page, resize, research, shot }) => {
  const resume = id('entry-continue-' + reportId);
  await resume.waitFor();
  await shot('02-history');
  await id('entry-open-' + reportId).click();
  await id('research-report').waitFor();
  assert.equal(await id('research-report').getAttribute('data-report-id'), reportId);
  await id('desktop-nav-entry').click();
  await id('entry-financials').click();
  const draft = await id('entry-question').inputValue();
  assert.ok(draft && draft !== question);
  await resume.click();
  await id('entry-confirm-resume').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await id('entry-question').inputValue(), draft);
  await resume.click();
  await id('entry-confirm-resume').click();
  assert.equal(await id('entry-question').inputValue(), question);
  assert.equal(await id('entry-ticker').inputValue(), symbol);
  await id('entry-date').click();
  assert.equal(await id('entry-cutoff').inputValue(), cutoff);
  assert.equal(await id('entry-zone').inputValue(), input.timeZone);
  assert.equal(await id('entry-mode').inputValue(), 'standard');
  assert.equal(await id('entry-source-research').isChecked(), false);
  assert.equal(await id('entry-source-market').isChecked(), true);
  assert.equal(await id('entry-source-company').isChecked(), true);
  assert.equal(await id('entry-budget').inputValue(), '3');
  await id('entry-date').click();
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await resize(900, 700);
  await page.locator('.td-rail[data-collapsed="true"]').waitFor();
  await shot('02-narrow-dark');
  await id('entry-submit').click();
  await id('request-plan').waitFor();
  const original = await research('getReport', { reportId });
  assert.equal(await id('request-plan').getAttribute('data-plan-id'), original.plan.id);
  await shot('03-narrow-dark');
  await id('plan-permissions').click();
  await id('request-permissions').waitFor();
  await shot('04-narrow-dark');
  await id('permissions-back').click();
  await id('plan-back').click();
  assert.equal(await id('entry-question').inputValue(), question);
  assert.equal((await research('listRuns')).length, 1);
  console.log('PASS reopen by id, protect unsaved draft, resume exact request and navigate narrow dark workspace');
});

// Advertise a local notes endpoint without supplying any notes or network access.
// Decline the native prompt and prove the real IPC handler never dispatches a read.
await session('consent', testProfile(), async ({ application, page, id, shot, research }) => {
  await application.evaluate(({ dialog }) => {
    globalThis.denials = [];
    dialog.showMessageBox = async (_window, options) => {
      globalThis.denials.push({ cancel: options.cancelId, initial: options.defaultId, detail: options.detail });
      return { response: 0 };
    };
  });
  await id('entry-ticker').fill(symbol);
  await id('entry-question').fill(question);
  await id('entry-preview').click();
  await id('request-plan').waitFor();
  await shot('03-all');
  await id('plan-notes').click();
  await page.locator('[data-testid="plan-notes"]:checked').waitFor();
  await id('plan-permissions').click();
  await shot('04-all');
  await id('permissions-back').click();
  await id('plan-start').click();
  await page.getByRole('alert').waitFor();
  await shot('04-denied');
  const denials = await application.evaluate(() => globalThis.denials);
  assert.equal(denials.length, 1);
  assert.equal(denials[0].cancel, 0);
  assert.equal(denials[0].initial, 0);
  assert.ok(denials[0].detail.includes(symbol));
  assert.deepEqual(await research('listRuns'), []);
  await id('plan-permissions').click();
  await id('permission-reset').click();
  await id('permissions-back').click();
  assert.ok(!await id('plan-notes').isChecked());
  await id('plan-mode-quick').click();
  await page.locator('[data-testid="plan-mode-quick"][aria-pressed="true"]').waitFor();
  await id('plan-start').click();
  await id('research-report').waitFor({ timeout: 45000 });
  const [run] = await research('listRuns');
  assert.equal(run.plan.request.permissions.personalNotes, false);
  assert.equal(run.plan.request.permissions.externalModel, false);
  assert.equal(await application.evaluate(() => globalThis.denials.length), 1);
  save('declined', { denials, run });
  console.log('PASS native consent default deny, no access, restore defaults, real local completion');
});

await session('en', testProfile('en-US'), async ({ id, shot, research }) => {
  await id('entry-ticker').fill(symbol);
  await id('entry-question').fill('Does a fall in contract liabilities imply weaker demand?');
  const suggested = await id('entry-suggest').innerText();
  assert.match(suggested, /Suggested/);
  await shot('02-en');
  await id('entry-preview').click();
  await id('request-plan').waitFor();
  assert.equal(await id('plan-mode-debate').getAttribute('aria-pressed'), 'true');
  assert.ok(suggested.includes(await id('plan-mode-debate').innerText()));
  await shot('03-en');
  await id('plan-permissions').click();
  await id('request-permissions').waitFor();
  assert.match(await id('permission-tab-models').innerText(), /model/i);
  await shot('04-en');
  await id('permission-tab-notes').click();
  assert.ok(await id('plan-notes').isDisabled());
  assert.equal(await id('plan-notes').isChecked(), false);
  await id('permission-preview').click();
  await id('permission-dialog').waitFor();
  await shot('04-preview-en');
  await id('permission-preview-close').click();
  assert.deepEqual(await research('listRuns'), []);
  console.log('PASS English entry, plan, permissions and outbound preview without scheduling');
});
