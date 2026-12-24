// Built Windows Electron with offline public data only. Delay or fail the
// valuation CLI fixture. Scheduling, persistence, recovery and export stay live.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT ?? 'artifacts/research-runs');
mkdirSync(output, { recursive: true });
const symbol = '600519.SH';
const question = '合同负债下降能说明需求走弱吗？';
const supplement = '也请检查估值，并注明缺少的公开资料。';
const valuation = 'company.valuation';
const layout = {};
const save = (name, data) => writeFileSync(join(output, name + '.json'), JSON.stringify(data, null, 2));
const calls = (audit, key = 'calc-index') => audit.fixtures[key] ?? 0;

async function until(read, ready) {
  const end = Date.now() + 15000;
  do {
    const value = await read();
    if (ready(value)) return value;
    await delay(60);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for ' + ready);
}

function checkpoint(profile, runId) {
  assert.match(runId, /^research-[\da-f-]+$/);
  const path = join(profile, 'store', 'research', 'checkpoints', runId + '.json');
  const { payload, checksum } = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(createHash('sha256').update(payload).digest('hex'), checksum);
  const cp = JSON.parse(payload);
  assert.equal(cp.summary.id, runId);
  return cp;
}

async function session(name, profile, check, { restart = false, notes = false } = {}) {
  const { application, page } = await launchOffline(profile, { notes });
  const { resize, capture, research } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const audit = () => application.evaluate(() => globalThis.offlineAudit);
  const run = runId => research('getRun', { runId });
  const marker = (key, enabled) => {
    const path = join(profile, key + '-valuation');
    if (enabled) writeFileSync(path, '1');
    else rmSync(path, { force: true });
  };

  async function shot(file) {
    await capture(file);
    const metrics = await page.evaluate(() => {
      const boxes = {};
      const overflow = [];
      for (const selector of ['body', '.td-main', '.td-rail', '.td-scroll', '.td-assistant',
        '[data-testid="research-progress"]', '[data-testid="run-steps"]', '[data-testid="run-approval"]',
        '[data-testid="execution-record"]', '[data-testid="research-report"]', '[role="dialog"]']) {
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
    assert.deepEqual(metrics.overflow, [], file + ' overflow');
    assert.equal(metrics.boxes['.td-main'][1], 0);
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }

  async function start({ followUp = false, text = question } = {}) {
    await id('desktop-nav-entry').click();
    await id('entry-ticker').fill(symbol);
    await id('entry-question').fill(text);
    await id('entry-options').click();
    await id('entry-strategy').selectOption('value');
    await id('entry-budget').selectOption('4');
    await id('entry-submit').click();
    await id('request-plan').waitFor();
    for (const key of [...(followUp ? ['plan-followup'] : []), ...(notes ? ['plan-notes'] : [])]) {
      await id(key).click();
      await page.locator('[data-testid="' + key + '"]:checked').waitFor();
    }
    await id('plan-start').click();
  }

  async function pending(runId, status) {
    await page.locator('[data-testid="research-progress"][data-run-id="' + runId + '"][data-status="' + status + '"]').waitFor();
    return until(() => run(runId), task => task.status === status);
  }

  async function active(options) {
    marker('hold', true);
    await start(options);
    const progress = id('research-progress');
    await progress.locator('[role="progressbar"][aria-valuenow="3"][aria-valuemax="4"]').waitFor();
    const runId = await progress.getAttribute('data-run-id');
    const task = await pending(runId, 'fetching');
    assert.equal(task.usage.toolCalls, 4);
    assert.equal(task.steps.filter(s => s.status === 'success').length, 3);
    assert.equal(task.steps.find(s => s.status === 'running').capabilityId, valuation);
    assert.equal(await id('run-steps').locator('[data-step-id]').count(), 4);
    assert.equal(calls(await audit()), 1);
    return task;
  }

  async function reopen(runId, status) {
    await id('desktop-nav-tasks').click();
    await id('desktop-list-tasks').locator('button[data-run-id="' + runId + '"]').click();
    return pending(runId, status);
  }

  async function approval(kind) {
    await page.locator('[data-testid="run-approval"][data-kind="' + kind + '"]').waitFor();
    const runId = await id('research-progress').getAttribute('data-run-id');
    const task = await pending(runId, 'waiting_approval');
    assert.equal(task.approval.kind, kind);
    return task;
  }

  async function report(previous = '') {
    await page.waitForFunction(previous => {
      const id = document.querySelector('[data-testid="research-report"]')?.dataset.reportId;
      return id && id !== previous;
    }, previous, { timeout: 45000 });
    const reportId = await id('research-report').getAttribute('data-report-id');
    const result = await research('getReport', { reportId });
    const task = (await research('listRuns')).find(item => item.reportId === reportId);
    assert.ok(task);
    assert.equal(result.id, 'report-' + task.id);
    assert.deepEqual(result.steps, task.steps);
    assert.equal(task.usage.toolCalls, result.usage.toolCalls);
    return { task, result };
  }

  // Only this Playwright launch may be interrupted. Do not search by process
  // name or reuse a recorded PID. Verify identity and the isolated profile.
  let killed = false;
  async function crash() {
    const child = application.process();
    const owner = await application.evaluate(({ app }) => ({
      id: process.pid, parent: process.ppid, profile: app.getPath('userData'), isolated: process.env.TRAIL_OFFLINE_PROBE,
      main: process.type === 'browser' && process.argv.some(arg => arg.endsWith('offline-main.mjs')),
    }));
    // On Windows launch can wrap Electron in a cmd.exe child.
    assert.ok(owner.id === child.pid || (process.platform === 'win32' && owner.parent === child.pid));
    assert.ok(owner.main);
    assert.equal(owner.profile, profile);
    assert.equal(owner.isolated, 'isolated');
    assert.notEqual(child.pid, process.pid);
    assert.equal(child.exitCode, null);
    const state = await audit();
    assert.equal(state.network, 0);
    assert.equal(state.rejectedCommands, 0);
    const exited = once(child, 'exit', { signal: AbortSignal.timeout(15000) });
    await application.evaluate(({ app }, owner) => {
      if (process.pid !== owner.id || process.ppid !== owner.parent || app.getPath('userData') !== owner.profile ||
          process.env.TRAIL_OFFLINE_PROBE !== 'isolated') throw new Error('Unexpected Electron owner');
      // Terminate only the verified main process itself. Let the reply flush first.
      setTimeout(() => process.kill(process.pid, 'SIGKILL'), 100);
    }, owner);
    const [code, signal] = await exited;
    killed = true;
    save('audit-' + name, { ...state, pid: owner.id, launcher: child.pid, code, signal });
    console.log('Stopped isolated Electron child', owner.id, { launcher: child.pid, code, signal });
  }

  try {
    await resize(1536, 960);
    if (!restart) {
      await id('enable-trail-desktop').waitFor();
      if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
      await id('enable-trail-desktop').click();
    }
    await id('desktop').waitFor();
    const result = await check({ application, page, id, shot, resize, research, audit, run, marker, active,
      start, reopen, pending, approval, report, crash });
    assert.deepEqual(errors, []);
    return result;
  } catch (error) {
    if (!killed) await capture('failure-' + name).catch(() => {});
    throw error;
  } finally {
    marker('hold', false);
    marker('fail', false);
    if (!killed) save('audit-' + name, await closeOffline(application));
  }
}

async function trace({ application, page, id, shot }, result, name) {
  await id('open-execution').click();
  await id('execution-record').waitFor();
  const rows = page.locator('[data-testid^="trace-step-"]');
  const keys = async () => rows.evaluateAll(nodes => nodes.map(el => el.dataset.testid.slice('trace-step-'.length)).sort());
  const matches = async (filter, steps) => {
    await id('trace-filter').selectOption(filter);
    assert.deepEqual(await keys(), steps.map(s => s.id).sort(), filter);
  };
  const { steps } = result;
  await matches('all', steps);
  await shot('16-' + name);
  await matches('success', steps.filter(step => step.status === 'success'));
  await matches('failed', steps.filter(step => ['unknown', 'failed', 'unavailable'].includes(step.status)));
  const blocked = steps.filter(step => step.error?.startsWith('AS_OF_'));
  await matches('blocked', blocked);
  if (blocked.length) {
    await id('trace-step-' + blocked[0].id).click();
    await shot('16-blocked');
  }
  const recovery = steps.filter(step => step.round > 1 || step.status === 'unknown');
  await matches('recovery', recovery);
  if (recovery.length) {
    await shot('16-recovery');
    await id('trace-scope').click();
    assert.equal(await id('trace-scope').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await keys(), recovery.filter(step => step.round > 1).map(s => s.id).sort());
    await id('trace-scope').click();
  }
  await matches('all', steps);
  await id('trace-log').click();
  const raw = await id('trace-log-content').innerText();
  await shot('16-log-' + name);
  await id('trace-log-close').click();
  // Electron uses its native session download path rather than the Chromium
  // Page download event. Set only this file's destination; keep the real blob.
  const path = join(output, 'download-' + name + '.json');
  await application.evaluate(({ BrowserWindow }, destination) => {
    const session = BrowserWindow.getAllWindows()[0].webContents.session;
    globalThis.traceDownload = new Promise(resolve => {
      const timer = setTimeout(() => resolve({ state: 'timeout' }), 12000);
      session.once('will-download', (_event, item) => {
        const filename = item.getFilename();
        item.setSavePath(destination);
        item.once('done', (_event, state) => {
          clearTimeout(timer);
          resolve({ state, filename });
        });
      });
    });
  }, path);
  await id('trace-export').click();
  const receipt = await application.evaluate(() => globalThis.traceDownload);
  assert.deepEqual(receipt, { state: 'completed', filename: 'trail-execution.json' });
  const downloaded = readFileSync(path, 'utf8');
  const data = JSON.parse(downloaded);
  assert.deepEqual(data, JSON.parse(raw));
  for (const hidden of [symbol, supplement, result.id, result.plan.request.question, result.plan.id,
    ...steps.flatMap(s => [s.runId, s.id].filter(Boolean))]) assert.ok(!downloaded.includes(hidden));
  assert.deepEqual(data.steps.map(s => s.id), steps.map((_, index) => index + 1));
  for (const field of ['capabilityId', 'round', 'branch', 'status']) {
    assert.deepEqual(data.steps.map(s => s[field]), steps.map(s => s[field]), field);
  }
  for (const [index, step] of data.steps.entries()) {
    const elapsed = steps[index].finishedAt - steps[index].startedAt;
    assert.ok(step.startedMs >= 0 && elapsed >= 0);
    if (step.status === 'unknown') {
      assert.equal(step.durationMs, undefined);
      assert.equal(step.uncertainAfterMs, elapsed);
    } else {
      assert.equal(step.durationMs, elapsed);
      assert.equal(step.uncertainAfterMs, undefined);
    }
  }
  assert.equal(data.usage.toolCalls, result.usage.toolCalls);
  assert.equal(data.limits.toolCalls, result.limits.toolCalls);
  assert.ok(data.events.length && data.events.every(e => e.atMs >= 0));
  console.log('PASS trace filters, relative timings and redacted JSON download', name, data.steps.length);
}

const pauseProfile = testProfile();
const paused = await session('pause', pauseProfile, async ctx => {
  const { application, id, shot, active, marker, pending, run, research } = ctx;
  // Exercise the main-process permission prompt on an isolated empty profile.
  // There is no notes service. Any attempted connection fails the offline audit.
  await application.evaluate(({ dialog }) => {
    globalThis.notePrompts = 0;
    dialog.showMessageBox = async (_window, options) => {
      if (options.cancelId !== 0 || options.defaultId !== 0 || !options.detail.includes('600519.SH')) return { response: 0 };
      globalThis.notePrompts++;
      return { response: 1 };
    };
  });
  const fetching = await active();
  assert.equal(await application.evaluate(() => globalThis.notePrompts), 1);
  assert.equal(fetching.plan.request.permissions.personalNotes, true);
  await shot('05-progress');
  await id('run-trace').click();
  await id('execution-record').waitFor();
  await shot('16-active');
  await id('execution-back').click();
  await pending(fetching.id, 'fetching');

  // A different symbol must wait without reserving or spending any tool calls.
  const plan = await research('preview', { ...fetching.plan.request, symbol: '300750.SZ',
    permissions: { externalModel: false, personalNotes: false, portfolio: false } });
  const queued = await research('start', { request: plan.request, planId: plan.id });
  const waiting = await run(queued.id);
  assert.equal(waiting.status, 'queued');
  assert.equal(waiting.usage.toolCalls, 0);
  await research('cancel', { runId: queued.id });
  const cancelled = await until(() => run(queued.id), task => task.status === 'cancelled');
  assert.equal(cancelled.usage.toolCalls, 0);
  await id('run-pause').click();
  await until(() => checkpoint(pauseProfile, fetching.id), cp => cp.pauseRequested);
  marker('hold', false);
  const drained = await pending(fetching.id, 'paused');
  assert.equal(drained.steps.filter(s => s.status === 'success').length, 4);
  await id('run-supplement').fill(supplement);
  await id('run-add').click();
  const task = await until(() => run(fetching.id), task => task.supplements?.includes(supplement));
  assert.equal(task.status, 'paused');
  assert.equal(task.usage.toolCalls, 4);
  assert.equal(task.usage.modelCalls, 0);
  await shot('05-paused');
  save('paused', { fetching, waiting, cancelled, task });
  console.log('PASS parallel retrieval, queued cancellation, cooperative pause and supplementary request', task.id);
  return task;
}, { notes: true });

await session('revoked', pauseProfile, async ctx => {
  const { id, reopen, approval, audit, shot, report } = ctx;
  const restored = await reopen(paused.id, 'paused');
  assert.deepEqual(restored.steps, paused.steps);
  assert.deepEqual(restored.limits, paused.limits);
  assert.deepEqual(restored.supplements, [supplement]);
  assert.equal(restored.plan.id, paused.plan.id);
  assert.equal(restored.usage.toolCalls, 4);
  await id('run-resume').click();
  const waiting = await approval('permissions');
  assert.equal(waiting.usage.modelCalls, 0);
  await shot('05-revoked');
  await id('run-decline').click();
  const { task, result } = await report();
  assert.equal(task.id, paused.id);
  assert.ok(task.events.some(e => e.type === 'declined' && e.code === 'PERMISSIONS'));
  assert.deepEqual(task.steps, paused.steps);
  assert.equal(task.usage.toolCalls, 4);
  assert.equal(result.materials.length, 4);
  assert.equal(calls(await audit()), 0);
  save('revoked', { restored, waiting, task, result });
  await trace(ctx, result, 'revoked');
  console.log('PASS pause persisted, access revoked on restart, retained public evidence without refetch');
}, { restart: true });

const hardProfile = testProfile();
const interrupted = await session('kill', hardProfile, async ({ active, crash, shot }) => {
  const task = await active();
  const cp = checkpoint(hardProfile, task.id);
  assert.deepEqual(cp.inFlight, [valuation]);
  assert.equal(cp.materials.length, 3);
  assert.equal(cp.budget.usage.toolCalls, 4);
  assert.ok(cp.summary.steps.some(s => s.status === 'running'));
  await shot('05-before-kill');
  save('before-kill', cp);
  await crash();
  return cp;
});

await session('recover', hardProfile, async ctx => {
  const { reopen, id, shot, approval, audit, report } = ctx;
  const restored = await reopen(interrupted.summary.id, 'interrupted');
  assert.equal(restored.recoverable, true);
  assert.equal(restored.plan.id, interrupted.summary.plan.id);
  await shot('05-interrupted');
  await id('run-resume').click();
  const uncertain = await approval('uncertain');
  assert.equal(uncertain.usage.toolCalls, 4);
  assert.equal(calls(await audit()), 0);
  assert.ok(uncertain.steps.some(s => s.capabilityId === valuation && s.status === 'unknown'));
  await shot('05-uncertain');
  await id('run-approve').click();
  const waiting = await approval('budget');
  assert.equal(waiting.approval.extraToolCalls, 1);
  assert.equal(waiting.limits.toolCalls, 4);
  assert.equal(calls(await audit()), 0);
  await shot('05-budget');
  await id('run-approve').click();
  const { task, result } = await report();
  save('recovered', { restored, uncertain, waiting, task, result });
  assert.equal(task.id, restored.id);
  assert.equal(task.status, 'completed');
  assert.equal(task.limits.toolCalls, 5);
  assert.equal(task.usage.toolCalls, 5);
  assert.equal(task.usage.modelCalls, 1);
  assert.equal(task.steps.length, 5);
  assert.equal(new Set(task.steps.map(step => step.id)).size, 5);
  const attempts = task.steps.filter(step => step.capabilityId === valuation);
  assert.deepEqual(attempts.map(s => [s.branch, s.round, s.status]), [
    ['company', 1, 'unknown'], ['company', 2, 'success'],
  ]);
  assert.equal(result.capabilityRuns.length, 4);
  for (const item of interrupted.materials) {
    assert.deepEqual(result.materials.find(m => m.runId === item.runId), item);
  }
  assert.equal(calls(await audit()), 1);
  assert.equal(calls(await audit(), 'dividend'), 0);
  assert.equal(calls(await audit(), 'financial-report'), 0);
  await trace(ctx, result, 'execution');
  console.log('PASS process interruption, consent before retry and budget extension, one extra valuation, three original materials');
}, { restart: true });

await session('retry', testProfile(), async ctx => {
  const { marker, start, approval, shot, id, report, audit, research } = ctx;
  marker('fail', true);
  await start({ followUp: true });
  const waiting = await approval('budget');
  assert.equal(waiting.approval.extraToolCalls, 1);
  assert.equal(waiting.steps.filter(s => s.status === 'success').length, 3);
  const before = await audit();
  await shot('05-followup');
  await id('run-decline').click();
  const partial = await report();
  assert.equal(partial.task.id, waiting.id);
  assert.equal(partial.task.status, 'partial');
  assert.ok(partial.task.retryable);
  assert.ok(partial.task.events.some(e => e.type === 'declined' && e.code === 'BUDGET'));
  assert.equal(partial.task.usage.toolCalls, 4);
  assert.equal(partial.task.limits.toolCalls, 4);
  assert.equal(partial.result.materials.length, 3);
  assert.equal(calls(before), calls(await audit()));
  await shot('07-partial');
  await id('open-execution').click();
  await id('trace-filter').selectOption('failed');
  const failed = partial.task.steps.find(s => s.capabilityId === valuation);
  assert.ok(failed.error);
  await id('trace-step-' + failed.id).click();
  await shot('16-failed');
  await id('execution-back').click();
  marker('fail', false);
  await id('run-retry').click();
  const completed = await report(partial.result.id);
  save('retry', { waiting, partial, completed });
  assert.notEqual(completed.task.id, waiting.id);
  assert.equal(completed.task.status, 'completed');
  assert.equal(completed.task.usage.toolCalls, 1);
  for (const item of partial.result.materials) {
    assert.deepEqual(completed.result.materials.find(m => m.runId === item.runId), item);
  }
  assert.equal(calls(await audit()), calls(before) + 1);
  assert.deepEqual(await research('getReport', { reportId: partial.result.id }), partial.result);
  await shot('07-retried');
  console.log('PASS declined extra budget, retained partial report, retried only failed tool in a new run');

  // A historical quote after 10:00 and financials without a disclosure time
  // are both blocked. The earlier daily bars are still usable.
  await id('desktop-nav-entry').click();
  await id('entry-ticker').fill(symbol);
  await id('entry-question').fill('请核对股价、日线趋势和财务资料。');
  await id('entry-options').click();
  await id('entry-mode').selectOption('quick');
  await id('entry-budget').selectOption('3');
  await id('entry-cutoff').fill('2026-11-02T10:00');
  await id('entry-submit').click();
  await id('plan-start').click();
  const historical = await report(completed.result.id);
  assert.deepEqual(historical.result.steps.map(step => step.error ?? step.status).sort(),
    ['AS_OF_FUTURE', 'AS_OF_UNKNOWN_TIME', 'success']);
  await trace(ctx, historical.result, 'historical');
  save('historical', historical);
});

await session('en', testProfile('en-US'), async ctx => {
  const { id, active, marker, page, resize, shot, pending, research } = ctx;
  const task = await active({ text: 'Does a fall in contract liabilities imply weaker demand?' });
  assert.equal(task.locale, 'en-US');
  assert.match(await id('run-pause').innerText(), /Pause/i);
  await shot('05-en');
  await id('run-trace').click();
  await id('execution-record').waitFor();
  await shot('16-en');
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await resize(900, 700);
  await page.locator('.td-rail[data-collapsed="true"]').waitFor();
  await shot('16-narrow-dark');
  await id('execution-back').click();
  await pending(task.id, 'fetching');
  await shot('05-narrow-dark');
  await id('cancel-research').click();
  await id('retry-research').waitFor();
  marker('hold', false);
  const cancelled = await pending(task.id, 'cancelled');
  assert.equal(cancelled.reportId, undefined);
  assert.deepEqual(await research('listReports', {}), []);
  await shot('05-cancelled');
  save('cancelled', cancelled);
  console.log('PASS English progress and trace, narrow dark workspace and active cancellation without publication');
});
