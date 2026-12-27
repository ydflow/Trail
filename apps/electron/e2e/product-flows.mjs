// Returning-user and handoff paths on the built desktop. No live credentials.
import assert from 'node:assert/strict';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const profile = testProfile('en-US');
const nav = (page, name) => page.getByTestId('sidebar').getByRole('button', { name, exact: true }).first();
const sizes = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('trail.prefs.allotmentSizes')));

// At the combined pane minima the sash is disabled. Use the same draggable layout on both launches.
const resize = (application, page) => researchControls(application, page).resize(1440, 900);

async function saveLayout() {
  const { application, page } = await launchOffline(profile);
  try {
    await resize(application, page);
    await nav(page, 'New Session').click();
    await page.getByTestId('agent-input').waitFor();
    await nav(page, 'Workspace').click();
    await page.getByTestId('watchlist-row-600276.SH').first().click();
    await nav(page, 'Research').click();
    await page.getByTestId('research-panel').waitFor();
    const divider = page.locator('.sash.sash-vertical').first();
    await divider.hover();
    const sash = await divider.boundingBox();
    assert.ok(sash);
    await page.mouse.down();
    await page.mouse.move(sash.x + sash.width / 2 + 50, sash.y + sash.height / 2, { steps: 5 });
    await page.mouse.up();
    const moved = await divider.boundingBox();
    assert.ok(moved && moved.x - sash.x >= 40, 'Expected the sidebar to expand after dragging');
    const saved = await sizes(page);
    assert.equal(saved?.length, 3);
    assert.ok(saved.every(size => Number.isFinite(size) && size > 0));
    await page.getByTestId('assistant-collapse').click();
    await page.getByTestId('agent-panel').waitFor({ state: 'hidden' });
    return saved;
  } finally {
    await closeOffline(application);
  }
}

async function checkOrigin(page, target) {
  await page.getByTestId('research-panel').waitFor();
  const chip = await page.getByTestId('context-chip').innerText();
  assert.match(chip, /Research/);
  assert.ok(chip.includes(target), 'Expected the selected symbol in the assistant');
  const back = page.getByTestId('research-back-origin');
  assert.match(await back.innerText(), /Back to/i);
  await back.click();
}

const saved = await saveLayout();
const { application, page } = await launchOffline(profile);
try {
  await resize(application, page);
  await page.getByTestId('research-panel').waitFor();
  assert.equal(await page.getByTestId('agent-panel').count(), 0);
  assert.deepEqual(await sizes(page), saved);
  await page.getByTestId('workspace-agent-toggle').click();
  await page.getByTestId('agent-panel').waitFor();
  console.log('PASS 1: restored research, panel visibility and pane sizes');

  await nav(page, 'Portfolio').click();
  const row = page.locator('[data-testid^="holding-research-"]').first();
  const symbol = (await row.getAttribute('data-testid')).slice('holding-research-'.length);
  assert.ok(['600519.SH', '300750.SZ'].includes(symbol), symbol);
  await row.click();
  await checkOrigin(page, symbol);
  await row.waitFor();
  console.log('PASS 2: position → research → portfolio');

  await nav(page, 'Discover').click();
  await page.getByTestId('discover-run-top-gainers').click();
  const results = page.getByTestId('discover-results');
  await results.waitFor({ timeout: 60000 });
  const candidate = page.locator('[data-testid^="candidate-research-"]').first();
  const target = (await candidate.getAttribute('data-testid')).slice('candidate-research-'.length);
  assert.ok(['600519.SH', '600276.SH'].includes(target), target);
  await candidate.click();
  await page.locator('[data-testid="strategy-card-technical"][aria-checked="true"]').waitFor();
  await checkOrigin(page, target);
  await results.waitFor();
  console.log('PASS 3: discover → recommended technical research → results');
} finally {
  await closeOffline(application);
}
