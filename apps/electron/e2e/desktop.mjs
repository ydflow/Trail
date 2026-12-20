// Actual desktop controls, IPC and persistence. The external market CLI is
// replaced only in the isolated process. No remote model or account is used.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeOffline, launchOffline, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT ?? join(dirname(fileURLToPath(import.meta.url)), 'artifacts/desktop'));
mkdirSync(output, { recursive: true });
const profile = testProfile('zh-CN');
const layouts = {};
const reports = [];
const symbols = ['600519.SH', '300750.SZ', '600276.SH', '688981.SH'];
const question = '合同负债下降，能说明终端需求走弱吗？';

async function run(check) {
  const { application, page } = await launchOffline(profile);
  const errors = [];
  page.on('crash', () => console.error('Renderer crashed'));
  page.on('pageerror', e => errors.push(e.message));
  const id = key => page.getByTestId(key);
  const nav = key => id('desktop-nav-' + key).click();
  const button = name => page.getByRole('button', { name, exact: true });
  const current = key => page.locator('[data-testid="desktop"][data-page="' + key + '"]').waitFor();
  const pref = key => page.evaluate(key => JSON.parse(localStorage.getItem('trail.prefs.' + key)), key);
  const research = async (method, input) => {
    const result = await page.evaluate(([method, input]) => window.electronAPI.research[method](input), [method, input]);
    assert.equal(result.ok, true);
    return result.data;
  };
  async function resize(width, height) {
    await application.evaluate(({ BrowserWindow }, [w, h]) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.webContents.setBackgroundThrottling(false);
      win.setContentSize(w, h);
    }, [width, height]);
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
  }

  async function capture(name) {
    await page.mouse.move(1, 1);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled(document.getAnimations().filter(animation =>
        Number.isFinite(animation.effect?.getComputedTiming().endTime)).map(animation => animation.finished));
    });
    // The first capture wakes the hidden compositor after a Windows resize.
    // Read a new native frame after two paints, at the actual display scale.
    const png = await application.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const [width, height] = win.getContentSize();
      const snap = () => win.webContents.capturePage({ x: 0, y: 0, width, height }, { stayHidden: true, stayAwake: true });
      await snap();
      await win.webContents.executeJavaScript('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
      const frame = await snap();
      return { size: frame.getSize(), data: frame.toPNG().toString('base64') };
    });
    const metrics = await page.evaluate(() => {
      const selectors = ['.td-rail', '.td-brand .trail-logo', '.td-main', '.td-assistant', '.td-bar',
        '.td-quote', '.td-focus', '.td-highlight', '.td-entry-logo', '.td-entry-form', '.td-expanded',
        '.trail-agent-header', '.trail-assistant-composer-box'];
      const rects = {};
      for (const sel of selectors) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const box = el.getBoundingClientRect();
        rects[sel] = [box.x, box.y, box.width, box.height].map(Math.round);
      }
      return { width: innerWidth, height: innerHeight, scale: devicePixelRatio, rects,
        overflow: [...document.querySelectorAll('body, .td-main, .td-scroll, .td-rail, .td-rail-scroll, .td-assistant')]
          .filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.className) };
    });
    layouts[name] = { ...metrics, native: png.size };
    assert.ok(png.data.length > 1000);
    writeFileSync(join(output, name + '.png'), Buffer.from(png.data, 'base64'));
    writeFileSync(join(output, 'layout.json'), JSON.stringify(layouts, null, 2));
    assert.equal(await id('error-boundary-fallback').count(), 0);
    assert.deepEqual(metrics.overflow, [], name + ' horizontal overflow');
    console.log('Captured', name, metrics.width, metrics.height, png.size);
    return metrics.rects;
  }
  try {
    await resize(1536, 960);
    await check({ page, application, id, nav, button, current, pref, research, resize, capture });
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error('Desktop assertion:', error.message, errors);
    throw error;
  } finally {
    await closeOffline(application);
  }
}

await run(async ({ page, application, id, nav, button, current, pref, research, resize, capture }) => {
  await id('enable-trail-desktop').waitFor();
  assert.equal(await id('desktop').count(), 0);
  if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
  await id('sidebar').getByRole('button', { name: '新建会话', exact: true }).first().click();
  const originalSession = await page.locator('.trail-session-row--active').getAttribute('data-session-id');
  assert.ok(originalSession);
  await id('agent-input').fill('未发送的原会话草稿');
  await capture('classic-before');
  await id('enable-trail-desktop').click();
  await current('desk');
  assert.equal(await pref('desktop2'), true);
  assert.equal(await id('agent-input').inputValue(), '未发送的原会话草稿');
  await page.waitForFunction(() => document.querySelectorAll('.td-market .td-spark').length === 4);
  const logo = page.locator('.td-brand img');
  assert.ok(await logo.evaluate(img => img.complete && img.naturalWidth > 0));
  await button('关于研迹').click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await capture('desk-empty');
  console.log('PASS default classic, opt-in, existing session and draft, original logo, About and empty local history');

  const add = async symbol => {
    await id('desktop-watchlist-add').click();
    const input = page.getByRole('dialog').locator('input');
    await input.fill(symbol);
    await input.press('Enter');
  };
  await add('bad!');
  await page.getByRole('dialog').getByRole('alert').waitFor();
  await page.keyboard.press('Escape');
  await add('600519.sh');
  await page.getByRole('dialog').getByRole('alert').waitFor();
  await page.keyboard.press('Escape');
  assert.deepEqual(await page.locator('.td-watch-row [data-symbol]').evaluateAll(
    rows => rows.map(row => row.dataset.symbol)), symbols);
  for (const ticker of symbols) {
    await page.locator('[data-symbol="' + ticker + '"]').hover();
    await button('移除 ' + ticker).click();
  }
  await page.getByText('自选中暂无标的').waitFor();
  await id('return-to-classic').click();
  await id('sidebar').waitFor();
  for (const ticker of symbols) assert.equal(await id('watchlist-row-' + ticker).count(), 0);
  await id('enable-trail-desktop').click();
  for (const ticker of symbols) {
    await add(ticker);
    await page.locator('[data-symbol="' + ticker + '"]').waitFor();
  }
  await id('return-to-classic').click();
  for (const ticker of symbols) await id('watchlist-row-' + ticker).first().waitFor();
  assert.equal(await id('agent-input').inputValue(), '未发送的原会话草稿');
  await id('enable-trail-desktop').click();
  await page.waitForFunction(() => document.querySelectorAll('.td-market .td-spark').length === 4);
  console.log('PASS invalid, duplicate and cancelled additions, empty watchlist and shared real add/remove state');

  await page.keyboard.press('Control+k');
  await page.locator('[cmdk-input]').fill('600519.SH');
  await page.keyboard.press('Enter');
  await current('watchlist');
  await id('security-header-symbol').first().waitFor();
  assert.match(await id('context-chip').innerText(), /600519\.SH/);
  await page.keyboard.press('Control+n');
  await current('entry');
  await id('entry-question').fill(question);
  await page.locator('[data-symbol="300750.SZ"]').click();
  await nav('entry');
  assert.equal(await id('entry-ticker').inputValue(), symbols[0]);
  assert.equal(await id('entry-question').inputValue(), question);
  await button('清除证券').click();
  await id('entry-submit').click();
  await page.locator('.td-entry-note [role="alert"]').waitFor();
  await id('entry-picker').click();
  await page.getByRole('dialog').getByText(/600519\.SH/).click();
  assert.equal(await id('entry-ticker').inputValue(), symbols[0]);
  await id('entry-question').fill('');
  console.log('PASS Ctrl+K, Ctrl+N, pinned question ticker and invalid input');

  for (const symbol of symbols.slice(0, 3).reverse()) {
    console.log('Starting', symbol);
    await nav('entry');
    await id('entry-ticker').fill(symbol);
    await id('entry-submit').click();
    await current('research');
    await id('strategy-card-value').click();
    await id('research-panel').getByRole('button', { name: '深度研究', exact: true }).click();
    await id('research-report-reveal').waitFor();
    const run = (await research('listRuns')).find(item => item.symbol === symbol);
    assert.equal(run.status, 'completed');
    const report = await research('getReport', { reportId: run.reportId });
    assert.equal(report.symbol, symbol);
    assert.equal(report.strategyId, 'value');
    assert.match(report.summary, /正向信号 \d+ 项，负向信号 \d+ 项，无法判断 \d+ 项/);
    assert.equal(report.capabilityRuns.length, 4);
    assert.ok(report.capabilityRuns.every(item => item.status === 'success'));
    reports.push(report.id);
    console.log('Research', symbol, run.id, report.id, report.strategyId, report.capabilityRuns.map(item => item.capabilityId));
  }
  await capture('research');
  await nav('desk');
  await page.waitForFunction(() => document.querySelectorAll('.td-list .td-item').length === 6);
  assert.match(await id('context-chip').innerText(), /600519\.SH/);
  assert.equal(await id('agent-input').inputValue(), '未发送的原会话草稿');
  await id('agent-input').fill('');
  await page.waitForFunction(() => document.querySelectorAll('.td-market .td-spark').length === 4);
  for (const ticker of symbols) {
    const falling = ticker === '300750.SZ' || ticker === '688981.SH';
    const [dir, sign, color] = falling ? ['down', '-', 'rgb(21, 146, 119)'] : ['up', '+', 'rgb(214, 83, 70)'];
    const card = page.locator('.td-quote[data-ticker="' + ticker + '"]');
    assert.equal(await card.getAttribute('data-direction'), dir);
    assert.ok((await card.locator('small').innerText()).startsWith(sign));
    assert.equal(await card.evaluate(el => getComputedStyle(el).color), color);
  }
  const rects = await capture('desk-light');
  const indices = id('desk-indices');
  assert.equal(await indices.count(), 1, 'index snapshot control missing');
  writeFileSync(join(profile, 'desk-indices'), '');
  await indices.press('Enter');
  await id('desk-index').first().waitFor();
  assert.deepEqual(await id('desk-index').evaluateAll(cards => cards.map(card => card.dataset.index)),
    ['000001.SH', '000300.SH', '399006.SZ', '399001.SZ']);
  assert.equal(await page.locator('.td-market [data-ticker]').count(), 0);
  assert.equal(await id('desk-index').first().locator('strong').innerText(), '109.00');
  assert.equal(await id('desk-index').first().getAttribute('data-direction'), 'up');
  assert.match(await id('workspace-refresh').innerText(), /自选快照/);
  await capture('01-indices');
  await indices.click();
  await page.locator('.td-market [data-ticker="600519.SH"]').waitFor();
  assert.equal(await id('desk-index').count(), 0);
  assert.deepEqual(rects['.td-rail'], [0, 0, 222, 960]);
  assert.deepEqual(rects['.td-main'], [222, 0, 941, 960]);
  assert.deepEqual(rects['.td-assistant'], [1163, 0, 373, 960]);
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await capture('desk-dark');
  assert.notEqual(await page.locator('.trail-agent-suggestions button').first().evaluate(el =>
    getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
  await id('workspace-theme-toggle').click();
  const suggestion = id('agent-suggestions').getByRole('button').first();
  await suggestion.click();
  assert.equal(await id('agent-input').inputValue(), await suggestion.locator('span').innerText());
  await page.locator('.td-agent-options summary').click();
  await page.locator('.td-agent-options[open]').waitFor();
  await page.locator('.td-agent-options summary').click();
  await id('context-chip').getByRole('button').click();
  assert.ok(!(await id('context-chip').innerText()).includes('600519.SH'));
  await id('agent-input').fill('未发送的原会话草稿');
  console.log('PASS three value runs with four local capabilities each, archive and tasks, light/dark desktop geometry');

  await nav('archive');
  await id('desktop-list-archive').locator('[data-item="600519.SH"]').click();
  await id('research-report-reveal').waitFor();
  await nav('tasks');
  await id('desktop-list-tasks').locator('[data-item="300750.SZ"]').click();
  await id('research-report-reveal').waitFor();
  assert.match(await id('context-chip').innerText(), /300750\.SZ/);
  await nav('desk');
  await button('查看判断图谱').click();
  await current('graph');
  await id('graph-all').click();
  await id('graph-filter').click();
  await page.locator('.jg-filter').fill('test-no-matching-judgment');
  await id('graph-no-results').getByRole('button').click();
  assert.equal(await page.locator('.jg-filter').inputValue(), '');
  await id('graph-filter').click();
  await id('graph-node').nth(1).click();
  const title = await id('graph-node').nth(1).locator('strong span').innerText();
  assert.equal(await id('graph-context').innerText(), '@ ' + title);
  assert.match(await id('desktop-graph').innerText(), /600519\.SH/);
  await capture('graph');
  await id('workspace-agent-toggle').click();
  await id('assistant-focus').waitFor();
  assert.match(await id('context-chip').innerText(), /600519\.SH/);
  assert.equal(await id('agent-input').inputValue(), '未发送的原会话草稿');
  await page.keyboard.press('Escape');
  await current('graph');
  await nav('lab');
  await id('lab-new').waitFor();
  assert.match(await id('desktop-lab').innerText(), /开发题/);
  await capture('lab');
  await id('lab-history').click();
  await page.waitForFunction(() => document.querySelector('.td-lab-summary dd')?.textContent === '0');
  await button('进入评测中心').click();
  await id('evaluation-center').waitFor();
  await nav('methods');
  await button('查看技能').click();
  await id('skills-search').waitFor();
  for (const [key, target] of [['portfolio', 'portfolio-view'], ['discover', 'discover-view'], ['thesis', 'thesis-panel']]) {
    await nav(key);
    await id(target).waitFor();
  }
  await id('desktop-more').click();
  await page.getByRole('dialog').getByRole('button', { name: '对比', exact: true }).click();
  await id('compare-workspace').waitFor();
  await nav('desk');
  assert.equal(await id('agent-input').inputValue(), '未发送的原会话草稿');
  console.log('PASS archive/tasks, evidence selection, wide graph and lab, existing evaluation, skills, portfolio, discover, thesis and compare');

  await nav('entry');
  await id('entry-ticker').fill('600519.SH');
  await id('entry-question').fill(question);
  await capture('entry');
  await id('entry-assistant').click();
  await id('assistant-focus').waitFor();
  assert.equal(await id('agent-input').inputValue(), question);
  const draftSession = await page.locator('.trail-session-row--active').getAttribute('data-session-id');
  assert.notEqual(draftSession, originalSession);
  const messages = session => page.evaluate(async session => {
    const response = await window.electronAPI.kernel.getMessages(session);
    if (!response.ok) throw Error('Message lookup failed');
    return response.data;
  }, session);
  assert.deepEqual(await messages(draftSession), []);
  await page.locator('[data-session-id="' + originalSession + '"] .trail-session-select').click();
  assert.equal(await id('agent-input').inputValue(), '未发送的原会话草稿');
  await page.locator('[data-session-id="' + draftSession + '"] .trail-session-select').click();
  assert.equal(await id('agent-input').inputValue(), question);
  await id('assistant-expand').click();
  await nav('desk');
  await id('agent-input').fill('600519.SH 行情');
  await id('agent-input').press('Enter');
  await id('run-footer').waitFor();
  await page.waitForFunction(async sid => {
    const response = await window.electronAPI.kernel.getMessages(sid);
    return response.data?.some(item => item.role === 'assistant');
  }, draftSession);
  const saved = await messages(draftSession);
  assert.ok(saved.some(message => message.role === 'user' && message.content === '600519.SH 行情'));
  assert.ok(!saved.some(message => message.content === question));
  await nav('tasks');
  await nav('desk');
  assert.match(await id('agent-panel').innerText(), /600519\.SH 行情/);
  await id('agent-input').fill('跨布局保留');
  await id('assistant-collapse').click();
  await id('agent-panel').waitFor({ state: 'hidden' });
  await id('workspace-agent-toggle').click();
  assert.equal(await id('agent-input').inputValue(), '跨布局保留');
  console.log('PASS unsent draft with separate session, explicit local query, persisted messages, collapse and reopen', draftSession);

  await resize(900, 700);
  await page.locator('.td-rail[data-collapsed="true"]').waitFor();
  assert.equal(await id('agent-panel').count(), 0);
  await capture('narrow');
  await id('desktop-rail-toggle').click();
  assert.equal(await id('desktop-rail').getAttribute('data-collapsed'), 'false');
  await capture('narrow-expanded');
  await id('desktop-rail-toggle').click();
  await id('workspace-agent-toggle').click();
  await id('assistant-focus').waitFor();
  assert.equal(await id('agent-input').inputValue(), '跨布局保留');
  await capture('narrow-assistant');
  await id('assistant-expand').click();
  await nav('entry');
  await capture('narrow-entry');
  await nav('desk');
  await resize(1536, 960);
  await id('agent-panel').waitFor();
  await id('desktop-rail-toggle').click();
  await page.locator('.td-rail[data-collapsed="true"]').waitFor();
  await id('desktop-rail-toggle').click();
  await id('return-to-classic').click();
  await id('sidebar').waitFor();
  assert.equal(await pref('desktop2'), false);
  assert.equal(await id('agent-input').inputValue(), '跨布局保留');
  assert.deepEqual(await messages(draftSession), saved);
  await capture('classic-return');
  console.log('PASS 900x700 responsive rail, narrow assistant, classic switch with transcript and draft');

  await id('enable-trail-desktop').click();
  await nav('settings');
  await page.getByRole('combobox', { name: '语言' }).click();
  await page.getByRole('option', { name: 'English' }).click();
  await button('Research desk').waitFor();
  await nav('desk');
  await id('workspace-theme-toggle').click();
  await page.locator('html.dark').waitFor();
  await id('assistant-collapse').click();
  assert.equal(await pref('desktopAssistant'), false);
  const route = await id('desktop-nav-evaluation').locator('span').boundingBox();
  const lab = await id('desktop-nav-lab').boundingBox();
  assert.ok(route.x + route.width <= lab.x, 'The evaluation label must not overlap the lab button');
  await capture('english-dark');
  assert.equal(await pref('desktop2'), true);
  console.log('PASS live language and theme changes with independent desktop assistant preference');
});

await run(async ({ page, id, nav, pref, research, current, capture }) => {
  await current('desk');
  await page.locator('html.dark').waitFor();
  assert.equal(await pref('desktop2'), true);
  assert.equal(await id('agent-panel').count(), 0);
  assert.equal(await id('desktop-nav-desk').innerText(), 'Research desk');
  assert.deepEqual((await research('listReports', {})).map(report => report.id).sort(), reports.slice().sort());
  await page.waitForFunction(() => document.querySelectorAll('.td-list .td-item').length === 6);
  await capture('desktop-restart');
  await nav('settings');
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: '简体中文' }).click();
  await page.getByRole('button', { name: '研究台', exact: true }).waitFor();
  await id('workspace-theme-toggle').click();
  await id('return-to-classic').click();
  await id('sidebar').waitFor();
  await id('agent-panel').waitFor();
  assert.equal(await pref('desktop2'), false);
  console.log('PASS desktop, language, theme, hidden assistant and unchanged reports on restart, classic panel retained');
});

await run(async ({ page, application, id, button, pref, current, capture }) => {
  await id('enable-trail-desktop').waitFor();
  assert.equal(await pref('desktop2'), false);
  assert.equal(await page.locator('html.dark').count(), 0);
  await capture('classic-restart-v2');
  await id('enable-trail-desktop').click();
  await current('desk');
  await page.locator('[data-symbol="688981.SH"]').hover();
  await button('移除 688981.SH').click();
  await page.waitForFunction(() => document.querySelectorAll('.td-market .td-spark').length === 3);
  await application.evaluate(() => { globalThis.offlineQuoteFailure = true; });
  await id('workspace-refresh').click();
  // The main process caches valid quotes for 30s. Exercise the real next
  // refresh instead of bypassing the cache or advancing a fake clock.
  await page.getByText('正在显示上次报价', { exact: true }).first().waitFor({ timeout: 65_000 });
  await id('desktop-watchlist-add').click();
  await page.getByRole('dialog').locator('input').fill('002594.SZ');
  await page.getByRole('dialog').locator('input').press('Enter');
  await page.locator('[data-ticker="002594.SZ"]').getByText('暂无报价').waitFor();
  await capture('quote-unavailable');
  await id('desk-indices').click();
  await id('desk-indices-unavailable').waitFor();
  assert.equal(await id('desk-index').count(), 0);
  await capture('01-indices-unavailable');
  await id('desk-indices').click();
  await application.evaluate(() => { globalThis.offlineQuoteFailure = false; });
  await id('workspace-refresh').click();
  await page.waitForFunction(() => document.querySelectorAll('.td-market .td-spark').length === 4);
  assert.equal(await page.locator('.td-quote em').count(), 0);
  await capture('quote-restored');
  console.log('PASS classic restored on restart, provider failure, stale and missing quotes, manual recovery');
});
