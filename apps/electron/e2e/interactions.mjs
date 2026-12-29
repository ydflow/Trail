// Offline interaction checks. Verify the intended control state or stored result after each action.
import assert from 'node:assert/strict';
import { closeOffline, launchOffline, testProfile } from './offline-harness.mjs';

const { application, page } = await launchOffline(testProfile('en-US'));
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const id = name => page.getByTestId(name);
const button = (name, root = page) => root.getByRole('button', { name, exact: true });
const tab = name => page.getByRole('tab', { name, exact: true });
const sidebar = id('sidebar');
const hidden = locator => locator.waitFor({ state: 'hidden' });
const attr = async (locator, name, value) => {
  await locator.waitFor();
  assert.equal(await locator.getAttribute('aria-' + name), String(value), name);
};
async function navigate(name) {
  const row = button(name, sidebar);
  await row.click();
  await attr(row, 'pressed', true);
}
async function verifyLayer(element, variable) {
  const { declared, computed, valid, invalid, fallback } = await element.evaluate((node, variable) => {
    const css = getComputedStyle(node);
    const sample = document.createElement('div');
    sample.style.cssText = 'position:relative; z-index:' + variable;
    document.body.appendChild(sample);
    const fallback = getComputedStyle(sample).zIndex;
    sample.remove();
    return { declared: css.getPropertyValue(variable).trim(), computed: css.zIndex, fallback,
      valid: CSS.supports('z-index', 'var(' + variable + ')'), invalid: CSS.supports('z-index', variable) };
  }, variable);
  assert.match(declared, /^\d+$/);
  assert.equal(computed, declared);
  assert.ok(valid && !invalid);
  assert.equal(fallback, 'auto');
}
async function alertRules() {
  const response = await page.evaluate(() => window.electronAPI.alerts.loadRules());
  assert.equal(response.ok, true);
  return response.data;
}
async function skillEnabled(enabled) {
  await page.waitForFunction(async value => {
    const list = await window.electronAPI.skills.list();
    return list.ok && list.data.some(s => s.id === 'longbridge' && s.enabled === value);
  }, enabled);
}
try {
  // The 2.0 preview starts on a different surface. Select classic mode in this temporary profile only.
  await page.evaluate(() => localStorage.setItem('trail.prefs.desktop2', 'false'));
  await page.reload();
  await sidebar.waitFor();
  await button('New Session', sidebar).first().click();
  await id('agent-input').waitFor();
  await navigate('Workspace');
  await sidebar.locator('.trail-session-select[aria-pressed="true"]').waitFor();
  await id('watchlist-row-600276.SH').first().click();
  await id('security-header-symbol').filter({ hasText: '600276.SH' }).first().waitFor();
  await id('assistant-collapse').click();
  await hidden(id('agent-panel'));
  await attr(id('workspace-agent-toggle'), 'pressed', false);
  await id('workspace-agent-toggle').click();
  await id('agent-panel').waitFor();
  await attr(id('workspace-agent-toggle'), 'pressed', true);
  console.log('PASS session creation and assistant visibility');

  await sidebar.getByPlaceholder('600519.SH').fill('000001.SZ');
  await button('Add symbol', sidebar).click();
  await id('watchlist-row-000001.SZ').first().click();
  await id('security-header-symbol').filter({ hasText: '000001.SZ' }).first().waitFor();
  await button('Remove 000001.SZ', sidebar).click();
  await hidden(id('watchlist-row-000001.SZ'));
  await id('watchlist-row-300750.SZ').first().click();
  await id('security-header-symbol').filter({ hasText: '300750.SZ' }).first().waitFor();
  await attr(tab('Overview'), 'selected', true);
  for (const name of ['Chart', 'Financials', 'News', 'Overview', 'Chart']) {
    await tab(name).click();
    await attr(tab(name), 'selected', true);
  }
  for (const period of ['1m', '5m', '15m', '1h', '1w', '1d']) {
    const control = button(period, id('finance-workspace'));
    await control.click();
    await attr(control, 'pressed', true);
    await id('chart-canvas').first().waitFor();
  }
  await id('deep-research-button').first().click();
  await id('research-panel').waitFor();
  await attr(button('Research', sidebar), 'pressed', true);
  console.log('PASS watchlist, four tabs, six periods and research navigation');

  await navigate('Portfolio');
  await button('Analyze Portfolio').click();
  await id('portfolio-risk-panel').waitFor();
  await navigate('Thesis');
  await id('thesis-panel').waitFor();
  await navigate('Compare');
  const compare = id('compare-workspace');
  for (const symbol of ['600519.SH', '300750.SZ']) {
    await id('compare-symbol-input').fill(symbol);
    await id('compare-add').click();
    await compare.getByRole('button').filter({ hasText: symbol }).first().waitFor();
  }
  await compare.getByRole('table').first().waitFor();
  await compare.getByRole('button').filter({ hasText: '600519.SH' }).first().click();
  await hidden(compare.getByRole('button').filter({ hasText: '600519.SH' }));
  console.log('PASS portfolio analysis, thesis and comparison');

  await navigate('Alerts');
  const dialog = page.getByRole('dialog');
  await button('+ New').click();
  await dialog.waitFor();
  await verifyLayer(dialog, '--z-index-modal');
  await button('Cancel', dialog).click();
  await hidden(dialog);
  await button('+ New').click();
  await button('News', dialog).click();
  await attr(button('News', dialog), 'pressed', true);
  await dialog.getByPlaceholder('600519.SH').fill('600519.SH');
  await button('Create Alert', dialog).click();
  await hidden(dialog);
  const rules = await alertRules();
  assert.equal(rules.length, 1);
  assert.equal(rules[0].symbol, '600519.SH');
  assert.equal(rules[0].type, 'new_news');
  assert.equal(rules[0].enabled, true);
  await button('Disable alert for 600519.SH (New headlines)').click();
  await button('Enable alert for 600519.SH (New headlines)').waitFor();
  assert.equal((await alertRules())[0].enabled, false);
  await button('Remove alert for 600519.SH (New headlines)').click();
  await hidden(button('Remove alert for 600519.SH (New headlines)'));
  assert.deepEqual(await alertRules(), []);
  console.log('PASS alert dialog, cancel, create, toggle, remove and IPC persistence');

  await navigate('Skills');
  const row = id('skill-row-longbridge');
  await row.waitFor();
  const query = id('skills-search');
  await query.fill('zzzz-no-match');
  await hidden(row);
  await query.fill('');
  await row.waitFor();
  await id('skills-filter-ready').click();
  await attr(id('skills-filter-ready'), 'pressed', true);
  await id('skills-filter-all').click();
  await row.click();
  const drawer = id('skill-detail-drawer');
  await drawer.waitFor();
  await verifyLayer(drawer.locator('..'), '--z-index-modal');
  const toggle = drawer.getByRole('switch');
  await attr(toggle, 'checked', true);
  await id('skill-advanced-toggle').click();
  await attr(id('skill-advanced-toggle'), 'expanded', true);
  await toggle.click();
  await skillEnabled(false);
  await attr(toggle, 'checked', false);
  await page.keyboard.press('Escape');
  await hidden(drawer);
  const homeToggle = id('skill-list').getByRole('switch', { name: 'Enable longbridge', exact: true });
  await homeToggle.click();
  await skillEnabled(true);
  await row.click();
  await drawer.getByRole('button', { name: /close/i }).first().click();
  await hidden(drawer);
  console.log('PASS skill search, filter, drawer, both switches and both close paths');

  await navigate('Settings');
  for (const name of ['Model services', 'Connections', 'Skills', 'General']) {
    await tab(name).click();
    await attr(tab(name), 'selected', true);
  }
  await navigate('Workspace');
  await button('About Trail').click();
  await dialog.waitFor();
  await button('Close dialog', dialog).click();
  await hidden(dialog);
  // Opening the modal menu hides the trigger from the accessibility tree.
  const model = id('agent-panel').locator('button[aria-label="Model"]');
  await model.click();
  await attr(model, 'expanded', true);
  await verifyLayer(page.getByRole('menu'), '--z-index-dropdown');
  await page.keyboard.press('Escape');
  await attr(model, 'expanded', false);
  assert.ok(await button('Reasoning', id('agent-panel')).isDisabled());
  console.log('PASS settings, about, model picker and disabled thinking levels');

  await id('agent-input').fill('600276.SH 今日走势');
  await id('agent-input').press('Enter');
  // The local run can complete in one frame and never paint the streaming panel.
  await id('run-footer').filter({ hasText: 'Completed' }).waitFor({ timeout: 30000 });
  const sessionId = await sidebar.locator('[data-session-id]:has(.trail-session-select[aria-pressed=true])')
    .first().getAttribute('data-session-id');
  assert.ok(sessionId);
  const history = await page.evaluate(sid => window.electronAPI.kernel.listRuns(sid), sessionId);
  assert.equal(history.ok, true);
  assert.equal(history.data.length, 1);
  assert.equal(history.data[0].status, 'completed');
  assert.deepEqual(errors, []);
  console.log('PASS local agent run');
  if (process.env.FINAGENT_E2E_KEEP_OPEN === '1') await page.waitForEvent('close', { timeout: 0 });
} catch (error) {
  console.error('Interaction failure', error.message, errors);
  throw error;
} finally {
  await closeOffline(application);
}
