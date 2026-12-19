// Real desktop build, isolated profiles, no external credentials or models.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const output = process.env.TRAIL_TEST_OUTPUT;
assert.ok(output);
mkdirSync(output, { recursive: true });
const profile = testProfile();

for (const showcase of [true, false]) {
  const { page, application } = await launchOffline(profile, { showcase });
  const { capture, resize } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await id('desk-source').waitFor();
    if (showcase) {
      await id('sample-assistant').waitFor();
      console.log('Launch size', await page.evaluate(() => [innerWidth, innerHeight]));
      await resize(1536, 960);
      await capture('desk');
      assert.equal(await id('sample-desk').locator('.td-quote').count(), 4);
      assert.equal(await id('sample-desk').locator('.ds-quarters button').count(), 6);
      assert.equal(await page.locator('.ds-watch').count(), 5);
      await id('workspace-theme-toggle').click();
      await page.getByRole('button', { name: '收起助手' }).click();
      const created = await page.evaluate(() => window.electronAPI.kernel.createSession('Synthetic session'));
      assert.ok(created.ok);
      await page.reload();
      await id('sample-assistant').waitFor();
      assert.equal(await page.locator('html.dark').count(), 0);
    } else {
      // Fixture quotes are available. Users can still open the example.
      await page.locator('[data-testid="desk-source"][data-feed="provider"]').waitFor();
      await id('desk-source').click();
      await id('desk-sample-toggle').click();
      await page.reload();
    }
    await id('sample-assistant').waitFor();
    assert.equal(await id('agent-panel').count(), 0);
    assert.equal(await id('desk-source').getAttribute('data-feed'), 'sample');
    const input = id('sample-assistant').locator('textarea');
    await input.fill('最大的风险是什么？');
    await input.press('Enter');
    const answer = id('sample-answer');
    assert.match(await answer.innerText(), /风险[\s\S]*32%[\s\S]*6%/);
    await capture(showcase ? 'answer' : 'with-feed');
    const citation = answer.locator('[data-citation-id="receipts"]');
    await citation.press('Enter');
    assert.equal(await id('sample-evidence').getAttribute('data-source'), 'receipts');
    assert.equal(await id('sample-evidence').getByTestId('sample-to-research').count(), showcase ? 0 : 1);
    await capture(showcase ? 'evidence' : 'with-feed-evidence');
    await page.keyboard.press('Escape');
    await id('sample-evidence').waitFor({ state: 'detached' });
    await answer.locator('[data-citation-id="receipts"]:focus').waitFor();
    await input.fill('那怎么验证呢？');
    await page.getByRole('button', { name: '收起助手' }).click();
    await id('workspace-agent-toggle').click();
    assert.equal(await input.inputValue(), '那怎么验证呢？');
    assert.match(await answer.innerText(), /风险/);
    await id('desktop-nav-graph').click();
    await id('sample-graph').waitFor();
    await id('desktop-nav-desk').click();
    await id('desk-source').click();
    if (showcase) await id('sample-to-research').waitFor();
    await id('desk-sample-toggle').click();
    await id('sample-desk').waitFor({ state: 'detached' });
    await id('agent-panel').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS offline answer, evidence and return to workspace', { showcase });
  } catch (error) {
    await capture('failure').catch(() => {});
    throw error;
  } finally {
    await closeOffline(application);
  }
}
