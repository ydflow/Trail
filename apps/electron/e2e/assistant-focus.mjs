// Build with TRAIL_DESK_V2=1. Exercise the real renderer, IPC and local agent with a disposable profile.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';

const profile = testProfile('zh-CN');
const out = process.env.TRAIL_TEST_OUTPUT ?? join(dirname(profile), 'screens');
mkdirSync(out, { recursive: true });
mkdirSync(join(profile, 'store'), { recursive: true });
const titles = ['New Session', 'New Session', '宁德时代 · 毛利率与原材料成本', '贵州茅台的现金流质量', '新能源车行业月度跟踪', '银行股估值对比'];
const sessions = titles.map((title, i) => ({
  id: 'chat-' + i, title, status: 'idle', createdAt: Date.now() - 86400000 * i, updatedAt: Date.now() - 86400000 * i,
  messageCount: i > 1 ? 2 : 0, ...(i > 1 && { lastMessageAt: Date.now() - 86400000 * i }),
}));
writeFileSync(join(profile, 'store/sessions.json'), JSON.stringify({ sessions }));
for (const session of sessions.slice(2)) {
  const dir = join(profile, 'store/sessions', session.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'messages.json'), JSON.stringify({ messages: [
    { id: 'q', role: 'user', timestamp: session.updatedAt, content: '如何核查' + session.title + '？' },
    { id: 'a', role: 'assistant', timestamp: session.updatedAt, content: '可以先看三个问题。\n\n### 经营活动带来的现金是否稳定？\n对照现金流量表和利润表，核对**经营现金流净额**与净利润的变动方向。\n\n| 核查项目 | 需要查看的材料 |\n| --- | --- |\n| 收款节奏 | 现金流量表、应收账款附注 |\n| 预收变化 | 合同负债、销售政策 |\n| 盈利质量 | 利润表、非经常性损益 |\n\n### 是否存在季节性？\n把单季数据与上年同期对齐，再检查年报中的会计政策变化。\n\n### 哪些判断仍需证据？\n在核实原始公告前，单个季度的变动不足以说明需求趋势。' },
  ] }));
}

const { application, page } = await launchOffline(profile);
const { resize, capture } = researchControls(application, page, out);
const errors = [];
page.on('pageerror', err => errors.push(err.message));
const id = key => page.getByTestId(key);
const button = name => page.getByRole('button', { name, exact: true });
const input = id('agent-input');
const rows = page.locator('.trail-assistant-focus .trail-session-row');
const current = () => page.locator('.trail-assistant-focus .trail-session-row--active').getAttribute('data-session-id');
const sessionCount = () => page.evaluate(async () => (await window.electronAPI.kernel.hydrate()).data.sessions.length);
try {
  await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(0, 0));
  await resize(1536, 960);
  await id('desktop').waitFor();
  if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
  await id('assistant-expand').click();
  await id('assistant-start').waitFor();
  assert.equal(await rows.count(), 5);
  assert.equal(await input.evaluate(el => document.activeElement === el), true);
  assert.equal(await id('assistant-focus').evaluate(el => getComputedStyle(el).getPropertyValue('--accent').trim()), '#7743c8');
  await capture('new');
  await page.keyboard.press('Control+n');
  assert.equal(await sessionCount(), sessions.length);
  await input.fill('/风险');
  await page.getByRole('option', { name: /寻找风险/ }).waitFor();
  await input.press('Escape');
  await page.getByRole('listbox').waitFor({ state: 'detached' });
  assert.equal(await id('assistant-focus').count(), 1);
  await input.fill('现有草稿 /');
  await page.getByRole('listbox').waitFor();
  await capture('commands');
  await input.press('ArrowDown');
  await input.press('Enter');
  assert.match(await input.inputValue(), /^现有草稿 比较/);
  await input.fill('');
  await button('添加研究对象或查看记忆').click();
  await button('选择 A 股').click();
  await id('entry-search').fill('300750');
  await id('entry-pick-300750.SZ').click();
  assert.match(await id('context-chip').innerText(), /300750.SZ/);
  await button('清除证券上下文').click();
  assert.equal(await id('context-chip').count(), 0);
  await button('撤销').click();
  await button('拆解财报').click();
  assert.match(await input.inputValue(), /300750.SZ/);
  assert.ok(await page.locator('.trail-assistant-session-rail').evaluate(el => el.clientWidth <= 280));
  await capture('security');
  const original = await current();
  const draft = await input.inputValue();
  await page.keyboard.press('Control+n');
  await page.waitForFunction(previous => document.querySelector('.trail-session-row--active')?.dataset.sessionId !== previous, original);
  await input.fill('另一份草稿');
  await page.keyboard.press('Control+f');
  await id('session-search').fill('贵州茅台');
  assert.equal(await rows.count(), 1);
  await id('session-search').press('Enter');
  await page.locator('.trail-chat-turn').first().waitFor();
  await button('清空搜索').click();
  await page.locator('.trail-answer-content table').waitFor();
  await capture('conversation');
  await page.keyboard.press('Control+b');
  await page.locator('.trail-assistant-session-rail').waitFor({state: 'detached'});
  await page.keyboard.press('Control+b');
  await rows.first().waitFor();
  await page.locator('[data-session-id="chat-3"] .trail-session-menu').click();
  await page.getByRole('menuitem', { name: '删除会话' }).click();
  assert.equal(await sessionCount(), sessions.length);
  await button('撤销').click();
  assert.equal(await current(), 'chat-3');
  await page.locator('[data-session-id="' + original + '"] .trail-session-select').click();
  assert.equal(await input.inputValue(), draft);
  await button('返回工作台').click();
  await id('assistant-expand').click();
  assert.equal(await input.inputValue(), draft);
  await page.keyboard.press('Control+k');
  await page.locator('[cmdk-input]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[cmdk-input]').waitFor({ state: 'detached' });
  assert.equal(await id('assistant-focus').count(), 1);
  assert.equal(await input.inputValue(), draft);
  await input.fill('请整理现金流分析的核查步骤');
  await input.press('Enter');
  await id('run-footer').waitFor();
  assert.equal(await page.locator('.trail-chat-turn--user').count(), 1);
  await page.keyboard.press('Control+n');
  await id('assistant-start').waitFor();
  await resize(390, 844);
  await capture('narrow');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await button('会话').click();
  await page.getByRole('dialog').locator('[data-session-id="chat-3"] .trail-session-select').click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  await page.locator('.trail-chat-turn').first().waitFor();
  await capture('narrow-chat');
  await resize(1280, 800);
  await id('assistant-expand').click();
  await id('workspace-theme-toggle').first().click();
  await id('assistant-expand').click();
  await page.keyboard.press('Control+n');
  await id('assistant-start').waitFor();
  await capture('dark');
  await page.locator('[data-session-id="chat-4"] .trail-session-menu').click();
  await page.getByRole('menuitem', { name: '删除会话' }).click();
  assert.equal(await sessionCount(), sessions.length + 1);
  await button('撤销').waitFor({ state: 'detached', timeout: 15000 });
  await page.waitForFunction(async count => (await window.electronAPI.kernel.hydrate()).data.sessions.length === count, sessions.length);
  await page.keyboard.press('Control+k');
  await page.locator('[cmdk-input]').fill('300750.SZ');
  await page.locator('[cmdk-input]').press('Enter');
  await page.locator('[data-testid="desktop"][data-page="watchlist"]').waitFor();
  await button('本地用户').click();
  await page.locator('[data-testid="desktop"][data-page="profile"]').waitFor();
  await id('assistant-expand').click();
  assert.equal(await id('context-chip').count(), 0);
  await id('assistant-start').waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS fullscreen assistant', out);
} catch (error) {
  console.error(errors, (await page.locator('body').innerText()).slice(-640));
  await capture('failed').catch(() => {});
  throw error;
} finally {
  await closeOffline(application);
}
