// Full-screen answer layout regression. All sessions and financial values are test fixtures.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const profile = testProfile('zh-CN');
const out = process.env.TRAIL_TEST_OUTPUT ?? join(dirname(profile), 'screens');
mkdirSync(out, { recursive: true });
const now = Date.now();
const session = { id: 'fixture', title: '示例公司 · 财报解读', status: 'idle',
  createdAt: now, updatedAt: now, lastMessageAt: now, messageCount: 2 };
const directory = join(profile, 'store/sessions', session.id);
mkdirSync(directory, { recursive: true });
const content = [
  '## 示例公司前三季度财报要点',
  '**收入增长了 8%，归母净利润却下降了 2%。** 经营现金流改善，仍需结合销售回款和应付账款的变化判断原因⟦cite:financials⟧。',
  '',
  '**数据口径**：以下为模拟财报数据，按合并报表口径计算⟦cite:financials⟧；公司信息来自示例档案⟦cite:company⟧。',
  '',
  '### 主要指标同比变化（单位：亿元）',
  '',
  '| 指标 | 2025 年前三季度 | 2024 年前三季度 | 同比 |',
  '| --- | --- | --- | --- |',
  '| 营业收入 | 1080.00 | 1000.00 | **+8.00%** |',
  '| 营业成本 | 660.00 | 600.00 | +10.00% |',
  '| 净利润 | 176.40 | 180.00 | -2.00% |',
  '| 归母净利润 | 147.00 | 150.00 | **-2.00%** |',
  '| 经营活动现金流量净额 | 220.00 | 100.00 | **+120.00%** |',
  '',
  '- 营业成本增速高于收入增速，毛利率从 40.00% 降至 38.89%⟦cite:financials⟧。',
  '- 经营现金流净额增加了 **120 亿元**，可结合现金流量表附注核查回款节奏⟦cite:financials⟧。',
].join('\n');
const toolCalls = ['get_financials','get_profile'].map((toolName, i) => ({
  id: i ? 'company' : 'financials', toolName, args: { symbol: '000000.SZ' },
  startedAt: now - 800, completedAt: now - 200, status: 'success',
}));
writeFileSync(join(profile, 'store/sessions.json'), JSON.stringify({ sessions: [session] }));
writeFileSync(join(directory, 'messages.json'), JSON.stringify({ messages: [
  { id: 'q', role: 'user', timestamp: now - 2500, content: '这家公司的利润和现金流，跟去年同期比有哪些变化？' },
  { id: 'a', role: 'assistant', timestamp: now, content, toolCalls },
] }));
const { application, page } = await launchOffline(profile);
const { resize, capture } = researchControls(application, page, out);
const id = key => page.getByTestId(key);
const body = page.locator('.trail-agent-body');
const reply = page.locator('.trail-answer-content');
const errors = [];
page.on('pageerror', error => errors.push(error.message));

try {
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(0, 0));
  await resize(1536, 1024);
  await id('desktop').waitFor();
  if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
  await id('assistant-expand').click();
  await page.locator('[data-session-id="fixture"] .trail-session-select').click();
  await reply.locator('table').waitFor();
  await body.evaluate(el => el.scrollTop = 0);
  await capture('answer');
  const bounds = await page.locator('.trail-message-list').boundingBox();
  const frame = { x: Math.floor(bounds.x) - 30, y: Math.floor(bounds.y) - 20,
    width: Math.ceil(bounds.width) + 60, height: Math.ceil(bounds.height) + 40 };
  const snapshot = await application.evaluate(async ({ BrowserWindow }, area) =>
    (await BrowserWindow.getAllWindows()[0].webContents.capturePage(area, { stayHidden: true })).toPNG().toString('base64'), frame);
  writeFileSync(join(out, 'reply.png'), Buffer.from(snapshot, 'base64'));
  assert.equal(await id('assistant-identity').count(), 0);
  assert.equal(await reply.locator('p').count(), 2);
  assert.equal(await reply.locator('p [data-citation-id]').count(), 3);
  // This line fills the column exactly. The citation must wrap with the
  // final word, never appear on a new line with just the full stop.
  assert.ok(await reply.locator('p [data-citation-id]').first().evaluate(chip => {
    const text = chip.previousSibling;
    if (text?.nodeType !== Node.TEXT_NODE || !text.textContent.endsWith('原因')) return false;
    const range = document.createRange();
    range.setStart(text, text.length - 1);
    range.setEnd(text, text.length);
    const word = range.getBoundingClientRect();
    const box = chip.getBoundingClientRect();
    return box.top < word.bottom && box.bottom > word.top;
  }));
  assert.equal(await reply.locator('ul li [data-citation-id]').count(), 2);
  assert.equal(await reply.locator('tbody tr').count(), 5);
  assert.equal(await reply.locator('tbody tr').first().locator('td').last().evaluate(el => getComputedStyle(el).textAlign), 'right');
  assert.ok(await reply.evaluate(el => Math.abs(el.querySelector('table').offsetWidth - el.offsetWidth) < 2));
  await id('tool-activity-toggle').click();
  assert.equal(await id('tool-activity-call').count(), 2);
  await id('tool-activity-toggle').click();
  await reply.locator('button[data-citation-id="company"]').click();
  await id('source-inspector').waitFor();
  assert.equal(await page.locator('[data-source-id="company"]').getAttribute('aria-current'), 'true');
  await page.keyboard.press('Escape');
  await id('source-inspector').waitFor({ state: 'detached' });
  await id('answer-toggle').click();
  assert.equal(await id('answer-toggle').getAttribute('aria-expanded'), 'false');
  await id('answer-toggle').click();
  assert.equal(await id('answer-toggle').getAttribute('aria-expanded'), 'true');
  // Test clipboard output without modifying the user's clipboard.
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: {
    writeText: async text => { window.testCopy = text; },
  } }); });
  await id('copy-answer').click();
  const text = await page.evaluate(() => window.testCopy);
  assert.match(text, /\[1\]；公司信息/);
  assert.match(text, /\| 归母净利润 \| 147\.00/);
  assert.doesNotMatch(text, /⟦cite:/);
  await reply.locator('table').hover();
  await id('copy-table').click();
  const tsv = await page.evaluate(() => window.testCopy);
  assert.equal(tsv.split('\n').length, 6);
  assert.equal(tsv.split('\n')[4], '归母净利润\t147.00\t150.00\t-2.00%');
  await resize(390, 930);
  await body.evaluate(el => el.scrollTop = 0);
  await capture('answer-narrow');
  assert.equal(await body.evaluate(el => el.scrollWidth > el.clientWidth), false);
  await resize(320, 844);
  assert.equal(await reply.locator('.markdown-table').evaluate(el => el.scrollWidth > el.clientWidth), true);
  const firstColumn = reply.locator('tbody tr').first().locator('td').first();
  const initialLeft = await firstColumn.evaluate(el => el.getBoundingClientRect().left);
  await reply.locator('.markdown-table').evaluate(el => el.scrollLeft = el.scrollWidth);
  assert.ok(Math.abs(await firstColumn.evaluate(el => el.getBoundingClientRect().left) - initialLeft) < 1);
  await reply.locator('.markdown-table').evaluate(el => el.scrollLeft = 0);
  await resize(1500, 1024);
  await id('assistant-expand').click();
  await id('workspace-theme-toggle').first().click();
  await id('assistant-expand').click();
  await reply.locator('table').waitFor();
  await body.evaluate(el => el.scrollTop = 0);
  await capture('answer-dark');
  assert.deepEqual(errors, []);
  console.log('PASS full-screen financial answer', out);
} catch (error) {
  console.error(errors, (await page.locator('body').innerText()).slice(-420));
  await capture('failed').catch(() => {});
  throw error;
} finally {
  await closeOffline(application);
}
