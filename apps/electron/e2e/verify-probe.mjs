import assert from 'node:assert/strict';
import { once } from 'node:events';

async function until(read, ready) {
  const deadline = Date.now() + 50000;
  while (Date.now() < deadline) {
    const value = await read();
    if (ready(value)) return value;
    await new Promise(done => setTimeout(done, 80));
  }
  throw new Error('Condition not reached');
}

async function interrupt({ application, profile }, save) {
  const child = application.process();
  const owner = await application.evaluate(({ app }) => ({
    id: process.pid, parent: process.ppid, profile: app.getPath('userData'), marker: process.env.TRAIL_OFFLINE_PROBE,
    main: process.type === 'browser' && process.argv.some(arg => arg.endsWith('offline-main.mjs')),
  }));
  assert.equal(owner.profile, profile);
  assert.equal(owner.marker, 'isolated');
  assert.ok(owner.main && (owner.id === child.pid || (process.platform === 'win32' && owner.parent === child.pid)));
  const state = await application.evaluate(() => globalThis.offlineAudit);
  assert.equal(state.network + state.rejectedCommands, 0);
  save('audit-kill', state);
  const exit = once(child, 'exit', { signal: AbortSignal.timeout(15000) });
  await application.evaluate(({ app }, owner) => {
    if (app.getPath('userData') !== owner.profile || process.pid !== owner.id || process.ppid !== owner.parent ||
        process.env.TRAIL_OFFLINE_PROBE !== 'isolated') throw Error('Wrong profile');
    setTimeout(() => process.kill(process.pid, 'SIGKILL'), 50);
  }, owner);
  await exit;
}

export async function verifyProbe({ session, prepare, save, files }) {
  let original, revision, discarded, task;
  await session('run', true, async ctx => {
    const { application, id, research, shot, page, resize } = ctx;
    await prepare(ctx);
    assert.equal(await id('plan-probe').isChecked(), false);
    for (const checked of [true, false, true]) {
      await id('plan-probe').click();
      await page.locator('[data-testid="plan-probe"]:enabled' + (checked ? ':checked' : ':not(:checked)')).waitFor();
      if (!checked) await shot('03-refused');
    }
    await page.locator('[data-testid="plan-start"]:enabled').waitFor();
    await shot('03-allow');
    await id('plan-start').click();
    await page.locator('[data-lane="A"]').waitFor({ timeout: 45000 });
    await shot('05-A');
    await page.locator('[data-lane="B"]').waitFor();
    await shot('05-B');
    await id('open-probe').waitFor({ timeout: 30000 });
    const current = () => id('research-report').getAttribute('data-report-id');
    original = await current();
    const report = await research('getReport', { reportId: original });
    const checks = await research('checkReport', { action: 'read', reportId: original });
    save('run', { original, runId: report.verification.runId, strategy: report.strategyId,
      plan: report.plan.id, tools: report.capabilityRuns, usage: report.usage, trace: report.retrieval, review: report.probeReview, checks });
    assert.equal(report.usage.modelCalls, 6);
    assert.equal(checks.blocked, false);
    const { branches } = report.retrieval.probe;
    assert.deepEqual(branches.map(b => b.state), ['judged', 'judged']);
    // Annual consolidated and parent-only statements contain different cash receipts.
    const annual = [
      ['p64-s37', '合并现金流量表', '183,990,403,487.80', '1839.90'],
      ['p66-s46', '母公司现金流量表', '110,369,954,530.92', '1103.70'],
    ];
    const accepted = branches[0].accepted;
    assert.deepEqual(accepted, annual.map(([segmentId]) => ({ documentId: files[0].id, segmentId })));
    assert.deepEqual(branches[1].accepted, []);
    const matches = (ref, source) => source.ref?.documentId === ref.documentId && source.ref.segmentId === ref.segmentId;
    for (const [i, ref] of accepted.entries()) {
      const [, heading, amount, expected] = annual[i];
      const page = await ctx.filing({ action: 'open', symbol: report.symbol, ...ref });
      assert.ok(page.segments.some(s => s.text === heading));
      assert.ok(page.segments.some(s => s.id === ref.segmentId && s.text === amount));
      const claims = checks.claims.filter(c => c.sources.some(source => matches(ref, source)));
      assert.equal(claims.length, 1);
      const [claim] = claims;
      assert.equal(claim.semantic, 'supported');
      assert.equal(claim.field, '销售商品、提供劳务收到的现金');
      assert.equal(claim.expected, expected);
      assert.equal(claim.sources[0].currency, 'CNY');
      assert.equal(claim.sources[0].period, '2025-12-31');
      assert.equal(claim.sources[0].value, amount);
    }
    // Check the quarterly locator independently of ranking across years.
    const quarter = await ctx.invoke('search', { symbol: report.symbol, documentIds: [files[2].id], query: '销售收现' });
    assert.ok(quarter.hits.some(hit => hit.ref.documentId === files[2].id && hit.ref.segmentId === 'p10-s51'
      && hit.excerpt.includes('143,522,752,519.23')));
    assert.deepEqual(report.probeReview.open, ['demand', 'terms']);
    await shot('07-merged');
    await id('open-execution').click();
    await id('trace-decisions').locator('summary').click();
    await shot('16-trace');
    await id('execution-back').click();
    await id('open-probe').click();
    await id('probe-A').waitFor();
    await shot('22-compare');
    for (const lane of ['A', 'B']) {
      const button = id('probe-' + lane).getByTestId(lane === 'A' ? 'probe-accepted' : 'probe-cite').first();
      await button.click();
      await id('filing-highlight').waitFor();
      await shot('22-source-' + lane);
      await id('filing-viewer-close').click();
    }
    await id('probe-ask').fill('哪些新增证据？');
    await id('probe-ask').press('Enter');
    assert.match(await id('probe-answer').innerText(), /销售商品/);
    await shot('22-answer');
    await id('probe-switch').click();
    await id('probe-review').waitFor();
    await shot('06-demand');
    await id('probe-next').click();
    await shot('06-terms');
    await resize(900, 700);
    await id('workspace-theme-toggle').click();
    await shot('06-narrow-dark');
    await id('probe-switch').click();
    await shot('22-narrow-dark');
    await id('workspace-theme-toggle').click();
    await resize(1536, 960);
    await id('probe-switch').click();
    await id('probe-next').click();
    await id('probe-revise').click();
    revision = await until(current, value => value && value !== original);
    const revised = await research('getReport', { reportId: revision });
    assert.equal(revised.verification.parentId, original);
    assert.deepEqual(revised.probeReview.open, ['demand']);
    assert.ok(!revised.summary.includes('待查经销商付款条件'));
    await shot('07-withdrawn');
    await id('open-verdict').click();
    await id('probe-next').click();
    await id('probe-verdict').waitFor();
    assert.match(await id('probe-verdict').innerText(), /已撤回/);
    await shot('06-withdrawn');
    await id('probe-switch').click();
    await id('probe-revise').click();
    discarded = await until(current, value => value && value !== revision);
    const dropped = await research('getReport', { reportId: discarded });
    const after = await research('checkReport', { reportId: discarded, action: 'read' });
    assert.equal(after.blocked, false);
    assert.equal(dropped.probeReview.added, 0);
    assert.ok(!after.claims.some(c => c.sources.some(source => accepted.some(ref => matches(ref, source)))));
    assert.deepEqual(await research('getReport', { reportId: original }), report);
    save('revisions', { before: report.probeReview, revision, after: revised.probeReview,
      discarded, dropped: dropped.probeReview, original });
    await id('open-probe').click();
    await id('probe-A').waitFor();
    await shot('22-discard');
    assert.equal(await application.evaluate(() => globalThis.offlineAudit.localDecisions), 5);

    const req = structuredClone(report.plan.request);
    delete req.options.probe;
    req.budget.modelCalls -= 2;
    const plan = await research('preview', req);
    const denied = await research('start', { request: plan.request, planId: plan.id });
    const done = await until(() => research('getRun', { runId: denied.id }), item => item.reportId);
    const baseline = await research('getReport', { reportId: done.reportId });
    assert.equal(baseline.retrieval.probe, undefined);
    assert.equal(baseline.usage.modelCalls, 4);
    save('refused', { usage: baseline.usage, decisions: baseline.retrieval.decisions });
    console.log('PASS refused extra budget and immutable revisions');
  });
  await session('kill', true, async ctx => {
    const { research, application } = ctx;
    const { plan } = await research('getReport', { reportId: original });
    const verified = await research('preview', plan.request);
    task = await research('start', { request: verified.request, planId: verified.id });
    await until(() => application.evaluate(() => globalThis.offlineAudit.localDecisions), calls => calls === 5);
    await interrupt(ctx, save);
  });
  await session('resume', true, async ({ research, application, page, id, shot }) => {
    const run = () => research('getRun', { runId: task.id });
    const saved = await until(run, value => value?.status === 'interrupted');
    assert.equal(saved.recoverable, true);
    await research('resume', { runId: task.id });
    const finished = await until(run, value => value.reportId);
    const report = await research('getReport', { reportId: finished.reportId });
    save('restored', { id: task.id, trace: report.retrieval, usage: report.usage, review: report.probeReview });
    assert.equal(report.usage.modelCalls, 6);
    assert.deepEqual(report.retrieval.probe.branches.map(b => b.state), ['judged', 'interrupted']);
    assert.equal(await application.evaluate(() => globalThis.offlineAudit.localDecisions ?? 0), 0);
    // The entry screen lists one latest report per symbol. Select specific
    // historical revisions with the same version picker used in the archive.
    await id('desktop-nav-entry').click();
    await page.locator('.td-entry-recent button[data-report-id]').first().click();
    for (const [version, name] of [[discarded, '22-after-restart'], [finished.reportId, '22-interrupted']]) {
      await id('report-version').selectOption(version);
      await page.locator('[data-testid="research-report"][data-report-id="' + version + '"]').waitFor();
      await id('open-probe').click();
      await id('probe-B').waitFor();
      if (version === discarded) assert.match(await id('probe-verdict').innerText(), /已放弃/);
      else assert.match(await id('probe-B').innerText(), /中断/);
      await shot(name);
      await id('probe-back').click();
    }
    console.log('PASS real crash during B, no second dispatch, A retained');
  });
}
