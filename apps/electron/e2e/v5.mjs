import assert from 'node:assert/strict';
import { closeOffline, launchOffline, testProfile } from './offline-harness.mjs';

const profile = testProfile('en-US');
const { application, page } = await launchOffline(profile);
const nav = name => page.getByTestId('sidebar').getByRole('button', { name, exact: true }).first().click();
const call = async (group, method, input) => {
  const result = await page.evaluate(([g, m, value]) => window.electronAPI[g][m](value), [group, method, input]);
  assert.equal(result.ok, true, group + '.' + method + ' failed');
  return result.data;
};
try {
  await nav('Discover');
  await page.getByTestId('discover-run-strong-momentum').click();
  await page.getByTestId('discover-results').or(page.getByTestId('discover-failures')).first().waitFor({ timeout: 60000 });
  console.log('PASS Discover screening');

  await nav('Portfolio');
  assert.deepEqual(await call('portfolioImport', 'listManual'), []);
  await page.getByRole('button', { name: 'Import…', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const button = name => dialog.getByRole('button', { name, exact: true });
  await button('Paste holdings').click();
  await dialog.locator('textarea').fill('600276.SH 100 120.3\n600519.SH, 50, 180.2');
  await button('Parse').click();
  await button('Confirm Import').waitFor();
  for (const symbol of ['600276.SH', '600519.SH']) await dialog.getByText(symbol, { exact: true }).waitFor();
  assert.deepEqual(await call('portfolioImport', 'listManual'), []);
  await button('Confirm Import').click();
  await dialog.waitFor({ state: 'hidden' });
  const accounts = await call('portfolioImport', 'listManual');
  assert.equal(accounts.length, 1);
  assert.deepEqual(accounts[0].holdings.map(h => [h.symbol, h.quantity, h.costPrice]), [
    ['600276.SH', 100, 120.3], ['600519.SH', 50, 180.2],
  ]);
  console.log('PASS paste, review, confirm and read both manual holdings');

  const rules = await call('automation', 'listRules');
  assert.ok(rules.length >= 5);
  const ruleId = rules.find(r => r.type === 'watchlist-daily-review')?.id;
  assert.ok(ruleId);
  const brief = await call('automation', 'buildBrief');
  assert.equal(typeof brief.summary, 'string');
  const run = await call('automation', 'runRule', { ruleId });
  assert.equal(run.ruleId, ruleId);
  assert.ok(run.id);
  assert.ok((await call('automation', 'listRuns')).some(r => r.id === run.id && r.ruleId === ruleId));
  console.log('PASS seeded rules, brief and persisted manual run');

  assert.ok(Array.isArray(await call('outcome', 'evaluateDue')));
  console.log('PASS evaluate due outcomes');
  await nav('Today');
  await page.getByTestId('today-view').waitFor();
  await page.locator('[data-testid="brief-items"], [data-testid="brief-quiet"]').first().waitFor();
  console.log('PASS Daily Brief');
} finally {
  await closeOffline(application);
}
