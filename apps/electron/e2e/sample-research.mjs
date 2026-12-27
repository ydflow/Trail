// TRAIL_DESK_V2=1 build. Only the native file dialog and providers use fixtures.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { testProfile } from './offline-harness.mjs';
import { marketSession } from './market-harness.mjs';
import { at, pdf } from './filings-fixtures.mjs';

const profile = testProfile();
writeFileSync(join(profile, 'no-quotes'), '');
const path = join(dirname(profile), 'synthetic-quarter.pdf');
writeFileSync(path, pdf([at(45, 720, '营业收入') + at(45, 640, '合同负债') + at(45, 570, '销售收现')]));
const symbol = '300750.SZ';

await marketSession(profile, async ({ id, nav, page, resize, application, research, shot }) => {
  await id('sample-desk').waitFor();
  await shot('desk');
  await id('sample-desk').getByTestId('sample-to-research').click();
  await id('disclaimer-accept').click();
  await id('entry-guide').waitFor();
  assert.equal(await id('entry-ticker').inputValue(), '');
  const template = await id('entry-question').inputValue();
  assert.match(template, /合同负债.*销售收现/);
  assert.doesNotMatch(template, /贵州茅台|600519|32%|6%|2026/);
  await id('entry-ticker').fill('600519.SZ');
  await id('entry-submit').click();
  assert.match(await page.getByRole('alert').innerText(), /沪深/);
  assert.ok(await id('entry-own-filings').isDisabled());
  await id('entry-choose-stock').click();
  await id('entry-search').fill(symbol);
  await id('entry-pick-' + symbol).click();
  assert.equal(await id('entry-ticker').inputValue(), symbol);
  await shot('draft');
  const edited = template + ' 请优先核对单位。';
  await id('entry-question').fill(edited);
  await nav('desk');
  await id('sample-desk').waitFor();
  assert.match(await id('sample-to-research').innerText(), /继续我的草稿/);
  await id('sample-to-research').click();
  assert.equal(await id('entry-question').inputValue(), edited);
  await id('entry-connections').click();
  await id('connections-center').waitFor();
  await id('desktop-nav-entry').click();
  await id('entry-guide').waitFor();
  assert.equal(await id('entry-question').inputValue(), edited);
  assert.equal(await id('entry-ticker').inputValue(), symbol);
  await resize(900, 700);
  await shot('narrow');
  await resize(1536, 960);
  await id('entry-own-filings').click();
  await application.evaluate(({ dialog }, file) => {
    const original = dialog.showOpenDialog;
    dialog.showOpenDialog = async () => {
      dialog.showOpenDialog = original;
      return { canceled: false, filePaths: [file] };
    };
  }, path);
  await id('filing-pick').click();
  assert.equal(await id('filing-symbol').inputValue(), symbol);
  await id('filing-period').fill('2025-09-30');
  await id('filing-disclosure').fill('2025-10-30');
  await id('filing-consent').check();
  await id('filing-import').click();
  await id('filing-open').click();
  await id('filing-location').waitFor();
  await id('filing-search').fill('合同负债');
  assert.equal(await id('filing-segment').count(), 1);
  assert.equal(await id('filing-toggle').count(), 0);
  await id('filing-segment').click();
  const segmentId = await id('filing-viewer').getAttribute('data-segment-id');
  await id('filing-toggle').click();
  await id('filing-close').click();
  assert.match(await id('entry-guide').innerText(), /核对已选原文/);
  await id('entry-end-guide').click();
  assert.equal(await id('entry-guide').count(), 0);
  await id('entry-preview').click();
  await id('plan-start').waitFor();
  await shot('plan');
  await id('plan-start').click();
  await id('research-report').waitFor({ timeout: 45000 });
  const reportId = await id('research-report').getAttribute('data-report-id');
  const report = await research('getReport', { reportId });
  const request = report.plan.request;
  assert.equal(request.question, edited);
  assert.equal(request.symbol, symbol);
  assert.equal(request.cutoff, undefined);
  assert.deepEqual(request.allowedSources, ['company']);
  assert.equal(request.filingRefs.length, 1);
  assert.equal(request.filingRefs[0].segmentId, segmentId);
  assert.deepEqual(request.permissions, { personalNotes: false, portfolio: false, externalModel: false });
  await shot('report');

  const citation = id('report-filing-ref');
  const claim = id('report-evidence').locator('button').last();
  const focused = locator => locator.evaluate(el => el === document.activeElement);
  await citation.locator('b').waitFor();
  for (const [width, height] of [[1536, 960], [900, 700]]) {
    await resize(width, height);
    for (const [trigger, panel] of [[citation, id('filing-viewer')], [claim, id('evidence-panel')]]) {
      await trigger.press('Enter');
      if (width === 900 && trigger === citation) {
        assert.equal(await citation.getAttribute('aria-busy'), 'true');
        assert.ok(await focused(citation));
        assert.equal(await panel.count(), 0);
        const blocked = await application.evaluate(() => {
          const gate = globalThis.offlineCitationGate;
          delete globalThis.offlineCitationGate;
          gate.resolve();
          return gate.blocked;
        });
        assert.ok(blocked, 'Enter arrives while the citation read is pending');
      }
      await panel.waitFor();
      assert.ok(await focused(panel), 'focus enters source at ' + width);
      if (trigger === citation) {
        await id('filing-location').waitFor();
        assert.equal(await panel.getAttribute('data-segment-id'), segmentId);
        await id('filing-zoom').press('Enter');
        await page.getByRole('dialog').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'detached' });
        await page.locator('[data-testid="filing-zoom"]:focus').waitFor();
      }
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached' });
      assert.ok(await focused(trigger), 'focus returns to original source at ' + width);
    }
    await id('open-checks').click();
    await id('checks-all').click();
    const row = page.locator('[data-testid="check-row"][data-id="pdf-0"]');
    if (await row.count()) await row.click();
    await id('filing-location').waitFor();
    await id('filing-viewer-close').click();
    await id('check-aside').waitFor({ state: 'detached' });
    assert.ok(await focused(id('check-comparison').getByRole('button')));
    await page.keyboard.press('Enter');
    await id('filing-location').waitFor();
    assert.equal(await id('filing-viewer').getAttribute('data-segment-id'), segmentId);
    if (width === 1536) await application.evaluate((_, segmentId) => {
      globalThis.offlineCitationGate = { segmentId, ...Promise.withResolvers() };
    }, segmentId);
    await id('checks-back').click();
    assert.equal(await id('research-report').getAttribute('data-report-id'), reportId);
    console.log('PASS source keyboard round trip and verification close/reopen', width);
  }

  // A selected source is a draft even before the user types a question.
  await nav('entry');
  await id('entry-ticker').fill(symbol);
  assert.equal(await id('entry-question').inputValue(), '');
  await id('entry-attachment').click();
  await id('entry-filings').click();
  await id('filing-open').click();
  await id('filing-search').fill('销售收现');
  await id('filing-segment').click();
  await id('filing-toggle').click();
  await id('filing-close').click();
  const draft = id('entry-filing-ref');
  const draftId = await draft.getAttribute('data-segment-id');
  assert.notEqual(draftId, segmentId);
  const resume = id('entry-continue-' + reportId);
  await resume.press('Enter');
  await id('entry-confirm-resume').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal(await draft.getAttribute('data-segment-id'), draftId);
  assert.equal(await id('entry-question').inputValue(), '');
  await resume.click();
  await id('entry-confirm-resume').click();
  assert.equal(await draft.getAttribute('data-segment-id'), segmentId);
  assert.equal(await id('entry-question').inputValue(), edited);
  console.log('PASS filing-only draft preserved on Escape and replaced on confirmation');
});
