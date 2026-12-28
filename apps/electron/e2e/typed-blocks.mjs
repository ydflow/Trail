import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { closeOffline, launchOffline, testProfile } from './offline-harness.mjs';

const profile = testProfile('en-US');
const output = process.env.TRAIL_TEST_OUTPUT ?? join(import.meta.dirname, 'artifacts');
console.log('Capture directory', output);
mkdirSync(output, { recursive: true });
const asks = [
  ['quote', 'What is the quote for 600519.SH?', ['metric_grid', 'time_series_chart']],
  ['portfolio', 'Show my portfolio', ['data_table']],
  ['risk', 'What is my portfolio risk?', ['comparison_table']],
];

for (const restart of [false, true]) {
  const { application, page } = await launchOffline(profile, { demoOnly: true, visible: process.env.FINAGENT_E2E_VISIBLE === '1' });
  try {
    if (!restart) {
      await page.getByTestId('sidebar').getByRole('button', { name: 'New Session', exact: true }).first().click();
    }
    const panel = page.getByTestId('agent-panel');
    for (const [name, question, types] of asks) {
      if (!restart) {
        const input = panel.getByTestId('agent-input');
        await input.fill(question);
        await input.press('Enter');
      }
      for (const type of types) {
        const block = panel.locator('[data-block-type="' + type + '"]:not([data-block-streaming])').first();
        await block.waitFor({ timeout: 30000 });
        assert.equal(await block.getByTestId('demo-badge').count(), 1, type + ' sample disclosure');
        assert.ok(await block.locator('[data-evidence-id]').count() > 0, type + ' evidence');
        await block.scrollIntoViewIfNeeded();
      }
      if (!restart) {
        const image = await application.evaluate(async ({ BrowserWindow }) =>
          (await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,
            { stayHidden: true, stayAwake: true })).toPNG().toString('base64'));
        writeFileSync(join(output, 'typed-blocks-' + name + '.png'), Buffer.from(image, 'base64'),
          { flag: process.env.TRAIL_TEST_OUTPUT ? 'wx' : 'w' });
      }
      console.log('PASS', restart ? 'reopened' : 'new', name, types);
    }
    assert.equal(await panel.locator('[data-block-type]').count(), 4);
    assert.equal(await page.getByTestId('error-boundary-fallback').count(), 0);
  } catch (error) {
    console.log('Rendered blocks', await page.locator('[data-block-type]').evaluateAll(nodes => nodes.map(n => n.dataset.blockType)));
    throw error;
  } finally { await closeOffline(application); }
}
