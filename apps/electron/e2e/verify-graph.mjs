import assert from 'node:assert/strict';

export async function startGraph(ctx, prepare, save) {
  const { page, id, research } = ctx;
  await prepare(ctx);
  await id('plan-probe').click();
  await page.locator('[data-testid="plan-probe"]:enabled:checked').waitFor();
  await page.locator('[data-testid="plan-start"]:enabled').click();
  await id('open-probe').waitFor({ timeout: 65000 });
  const original = await id('research-report').getAttribute('data-report-id');
  const report = await research('getReport', { reportId: original });
  const checks = await research('checkReport', { action: 'read', reportId: original });
  assert.equal(checks.blocked, false);
  assert.deepEqual(report.probeReview.open, ['demand','terms']);
  assert.equal(report.usage.modelCalls, 6);
  save('run', { original, runId: report.verification.runId, strategy: report.strategyId,
    plan: report.plan.id, tools: report.capabilityRuns, usage: report.usage, review: report.probeReview, checks });
  return report;
}

export async function verifyGraph({ session, prepare, save }) {
  let original;
  await session('run', true, async ctx => {
    const { id, shot, page, resize } = ctx;
    original = (await startGraph(ctx, prepare, save)).id;
    await shot('07-graph');
    await id('report-graph').click();
    await id('graph-more').waitFor();
    assert.equal(await id('graph-node').count(), 2);
    assert.equal(await id('graph-source').count(), 2);
    assert.equal(await page.locator('.jg-lines path').count(), 6);
    for (let i = 0; i < 2; ++i) {
      await id('graph-source').nth(i).click();
      const field = i ? /销售商品/ : /合同负债/;
      assert.match(await id('graph-context').innerText(), field);
      await id('graph-original').nth(i).click();
      await id('filing-highlight').waitFor();
      assert.match(await id('filing-location').innerText(), field);
      await shot('08-pdf-' + i);
      await id('filing-viewer-close').click();
    }
    await shot('08-graph');
    await id('graph-ask').fill('这条证据来自哪里？');
    await id('graph-ask').press('Enter');
    assert.match(await id('graph-answer').innerText(), /销售商品/);
    await shot('08-ask');
    await id('graph-more').click();
    await id('graph-filter').click();
    await page.locator('.jg-filter').fill('结算');
    assert.equal(await id('graph-node').count(), 1);
    await page.locator('.jg-filter').fill('不存在的节点');
    assert.equal(await id('graph-node').count(), 0);
    await shot('08-empty');
    await id('graph-filter').click();
    await id('graph-impact').click();
    await id('graph-zoom').click();
    await id('graph-fit').click();
    await id('graph-probe').click();
    await id('probe-A').waitFor();
    await shot('22-from-graph');
    await id('desktop-nav-graph').click();
    await id('graph-node').nth(1).press('Enter');
    assert.match(await id('graph-context').innerText(), /结算/);
    await id('workspace-theme-toggle').click();
    await resize(900,700);
    await id('graph-fit').click();
    await shot('08-dark-narrow');
    await id('workspace-theme-toggle').click();
  });
  await session('restore', false, async ({ id, shot, open }) => {
    await open(original);
    await id('report-graph').click();
    await id('graph-node').first().waitFor();
    assert.match(await id('graph-context').innerText(), /结算/);
    assert.equal(await id('desktop-graph').getAttribute('data-report-id'), original);
    await shot('08-restore');
    await id('graph-supplement').first().click();
    await id('entry-question').waitFor();
    assert.match(await id('entry-question').inputValue(), /销量/);
    await shot('02-supplement');
  });
}
