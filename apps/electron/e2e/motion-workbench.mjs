// Run after building. For A/B, set TRAIL_MOTION_RENDERER to a saved renderer
// directory. --baseline records the old behavior without asserting new UX.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { motionBudgets } from './motion-budget.mjs';
import { _electron } from 'playwright-core';
import { closeOffline, offlineOptions, testProfile } from './offline-harness.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const profile = testProfile('en-US');
const hz = Number(process.env.TRAIL_FRAME_HZ || 60);
assert.ok([60, 120].includes(hz), 'Expected 60 or 120 Hz');
const rendererIndex = join(resolve(process.env.TRAIL_MOTION_RENDERER ?? join(appRoot, 'dist/renderer')), 'index.html');
const baseline = process.argv.includes('--baseline');
function frameMetrics(intervals, longTasks) {
  intervals.sort((a, b) => a - b);
  const percentile = p => Number(intervals[Math.floor((intervals.length - 1) * p)].toFixed(1));
  return { frames: intervals.length, p50ms: percentile(.5), p95ms: percentile(.95), maxMs: percentile(1),
    over25ms: intervals.filter(t => t > 25).length, over50ms: intervals.filter(t => t > 50).length,
    longTasksOver50ms: longTasks.length, longestTaskMs: longTasks.length ? Math.max(...longTasks) : 0 };
}

async function measureDrag(page, paintCount) {
  const panel = page.getByTestId('agent-panel');
  const input = page.getByTestId('agent-input');
  const sash = await page.locator('.sash').last().boundingBox();
  assert.ok(sash);
  const x = sash.x + sash.width / 2;
  const y = sash.y + sash.height / 2;
  const widthOfPanel = () => panel.evaluate(el => el.getBoundingClientRect().width);
  const oldWidth = await widthOfPanel();
  await input.fill('Review the selected draft text.');
  await input.evaluate(el => { el.focus(); el.setSelectionRange(11, 19); });
  const selectedRange = () => input.evaluate(el => [el.selectionStart, el.selectionEnd]);
  const selectionBefore = await selectedRange();
  assert.deepEqual(selectionBefore, [11, 19]);
  const activeControl = () => page.evaluate(() =>
    document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName);
  const focusBefore = await activeControl();
  assert.equal(focusBefore, 'agent-input', 'A writer is focused before the drag');
  await page.mouse.move(x, y);
  const paintsBefore = await paintCount();
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="agent-panel"]');
    const widths = new Set();
    const resize = new ResizeObserver(() => widths.add(el.getBoundingClientRect().width));
    resize.observe(el);
    const times = [];
    const longTasks = [];
    let last, raf, pointerMoves = 0;
    function onMove(event) { if (event.isTrusted && event.buttons === 1) pointerMoves++; }
    function sample(t) {
      if (last !== undefined) times.push(t - last);
      last = t;
      raf = requestAnimationFrame(sample);
    }
    document.addEventListener('pointermove', onMove, true);
    const observer = new PerformanceObserver(list => longTasks.push(...list.getEntries().map(entry => entry.duration)));
    observer.observe({ type: 'longtask' });
    raf = requestAnimationFrame(sample);
    const start = performance.now();
    window.endDragSample = () => {
      const durationMs = Math.round(performance.now() - start);
      cancelAnimationFrame(raf);
      document.removeEventListener('pointermove', onMove, true);
      resize.disconnect();
      longTasks.push(...observer.takeRecords().map(entry => entry.duration));
      observer.disconnect();
      return { durationMs, times, longTasks, pointerMoves, distinctWidths: widths.size };
    };
  });
  await page.mouse.down();
  const focusDuringDrag = await activeControl();
  await page.mouse.move(x - 100, y, { steps: 48 });
  const widest = await widthOfPanel();
  await page.mouse.move(x, y, { steps: 48 });
  await page.mouse.up();
  const { durationMs, times, longTasks, pointerMoves, distinctWidths } = await page.evaluate(() => window.endDragSample());
  const paints = (await paintCount()) - paintsBefore;
  const releasedWidth = await widthOfPanel();
  await page.waitForTimeout(200);
  const settledWidth = await widthOfPanel();
  const focusAfterRelease = await activeControl();
  const selectionAfter = await selectedRange();
  assert.ok(widest - oldWidth >= 98 && pointerMoves > 0 && distinctWidths >= 10, 'Pane followed real pointer input');
  assert.ok(Math.abs(settledWidth - oldWidth) <= 1 && Math.abs(settledWidth - releasedWidth) <= 1, 'Pane returned and held its final width');
  assert.ok(paints > 0 && times.length > 0);
  if (!baseline) {
    assert.equal(focusDuringDrag, focusBefore, 'Starting a sash drag retains the active composer');
    assert.equal(focusAfterRelease, focusBefore, 'Releasing the sash retains the active composer');
    assert.deepEqual(selectionAfter, selectionBefore, 'Sash drag retains the draft text selection');
    const original = await input.inputValue();
    await page.keyboard.insertText('verified');
    assert.equal(await input.inputValue(), original.slice(0, 11) + 'verified' + original.slice(19));
  }
  return { durationMs, ...frameMetrics(times, longTasks), paints, pointerMoves, distinctWidths, oldWidth, widest,
    releasedWidth, settledWidth, focusBefore, focusDuringDrag, focusAfterRelease, selectionBefore, selectionAfter };
}
const logJson = (name, value) => writeFileSync(join(profile, name), JSON.stringify(value));
const sessionId = 'motion-reading';
const messages = Array.from({ length: 120 }, (_, i) => ({
  id: 'turn-' + i, role: i % 2 ? 'assistant' : 'user', timestamp: Date.now(),
  content: i % 2 ? '## 研究记录\n\n这里是用于检查阅读位置的本地示例。\n\n' + '这一段保留了来源与核对说明。'.repeat(12) : '查看本次研究的证据。',
}));
mkdirSync(join(profile, 'store', 'sessions', sessionId), { recursive: true });
logJson('onboarding.json', { completed: true });
logJson('app-preferences.json', { locale: 'en-US' });
logJson('store/sessions.json', { sessions: [{
  id: sessionId, title: 'Reading sample', status: 'idle', messageCount: messages.length,
  createdAt: Date.now(), updatedAt: Date.now(), lastMessageAt: Date.now(),
}] });
logJson('store/sessions/' + sessionId + '/messages.json', { messages });

const options = offlineOptions(profile);
options.args = options.args.filter(arg => arg !== '--disable-gpu');
options.args.push('--disable-backgrounding-occluded-windows');
options.env.FINAGENT_DEMO_DATA = '1';
const app = await _electron.launch(options);
try {
  const startupPage = await app.firstWindow();
  await startupPage.goto('about:blank');
  const pageCreated = app.waitForEvent('window');
  const windowId = await app.evaluate(async ({ BrowserWindow }, options) => {
    const offscreen = new BrowserWindow({
      width: 1440, height: 900, show: false, focusable: false, frame: false, useContentSize: true,
      webPreferences: { offscreen: true, backgroundThrottling: false, preload: options.preload,
        contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    offscreen.webContents.setFrameRate(options.hz);
    offscreen.webContents.on('paint', () => { offscreen.paintCount = (offscreen.paintCount ?? 0) + 1; });
    await offscreen.loadFile(options.index);
    return offscreen.id;
  }, { hz, index: rendererIndex, preload: join(appRoot, 'src/preload/index.cjs') });
  const page = await pageCreated;
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.getByTestId('sidebar').waitFor();
  await page.evaluate(() => {
    localStorage.setItem('trail.theme', 'system');
    localStorage.setItem('trail.prefs.agentPanelVisible', 'true');
  });
  await page.reload();
  const about = page.getByRole('button', { name: 'About Trail', exact: true });
  const dialog = page.getByRole('dialog');
  const body = page.locator('.trail-agent-body');
  async function closeDialog() {
    await page.keyboard.press('Escape');
    try {
      await dialog.waitFor({ state: 'detached', timeout: 2000 });
    } catch (error) {
      const state = await dialog.evaluate(el => ({
        state: el.dataset.state, opacity: getComputedStyle(el).opacity,
        animation: getComputedStyle(el).animation, visibility: document.visibilityState,
        running: el.getAnimations().map(animation => [animation.id, animation.playState, animation.currentTime]),
      }));
      throw new Error('Dialog exit failed: ' + JSON.stringify(state), { cause: error });
    }
  }
  const paintCount = () => app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).paintCount ?? 0, windowId);
  const output = [];
  for (const [width, height, colorScheme, reducedMotion] of [
    [1440, 900, 'light', 'no-preference'], [900, 600, 'dark', 'no-preference'],
    [1440, 900, 'dark', 'reduce'], [900, 600, 'light', 'reduce'],
  ]) {
    await app.evaluate(({ BrowserWindow }, options) => {
      BrowserWindow.fromId(options.id).setContentSize(options.width, options.height);
    }, { id: windowId, width, height });
    await page.emulateMedia({ colorScheme, reducedMotion });
    await page.waitForFunction(dark => document.documentElement.classList.contains('dark') === dark, colorScheme === 'dark');
    await page.locator('.trail-chat-turn').first().waitFor();
    const turns = await page.locator('.trail-chat-turn').count();
    assert.ok(turns >= 100, 'Long conversation is mounted');
    const cadence = await page.evaluate(() => new Promise(resolve => {
      const intervals = [];
      let previous, frame;
      const timeout = setTimeout(() => { cancelAnimationFrame(frame); resolve(null); }, 2000);
      function tick(now) {
        if (previous !== undefined) intervals.push(now - previous);
        previous = now;
        if (intervals.length === 12) {
          clearTimeout(timeout);
          resolve(intervals.sort((a, b) => a - b)[5]);
        } else frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }));
    assert.ok(cadence !== null && Math.abs(cadence * hz / 1000 - 1) < 0.3, hz + 'Hz offscreen frame clock unavailable: ' + cadence);
    await about.click();
    await dialog.waitFor();
    await closeDialog();
    const anchor = await body.evaluate(el => {
      el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / 2);
      return el.scrollTop;
    });
    assert.ok(anchor > 0);
    const paintsBefore = await paintCount();
    await page.evaluate(() => {
      const times = [];
      const longTasks = [];
      const taskObserver = new PerformanceObserver(list => {
        longTasks.push(...list.getEntries().map(entry => entry.duration));
      });
      taskObserver.observe({ type: 'longtask' });
      const transitioningFrames = { open: 0, closed: 0 };
      let raf, previous;
      function sample(now) {
        if (previous !== undefined) times.push(now - previous);
        previous = now;
        const modal = document.querySelector('[role="dialog"]');
        if (modal) {
          // Intermediate visual values distinguish real transitions from a
          // declared duration or the empty keyframe used for Radix presence.
          const opacity = Number(getComputedStyle(modal).opacity);
          if (opacity > .001 && opacity < .999) transitioningFrames[modal.dataset.state]++;
        }
        raf = requestAnimationFrame(sample);
      }
      raf = requestAnimationFrame(sample);
      window.endMotionSample = () => {
        cancelAnimationFrame(raf);
        longTasks.push(...taskObserver.takeRecords().map(entry => entry.duration));
        taskObserver.disconnect();
        return { times, longTasks, transitioningFrames };
      };
    });
    let dialogDuration;
    let focusReturns = 0;
    for (let i = 0; i < 10; i++) {
      await about.click();
      await dialog.waitFor();
      assert.equal(await dialog.count(), 1, 'A single dialog opens');
      dialogDuration = await dialog.evaluate(el => getComputedStyle(el).transitionDuration);
      // Alternate a fully presented dialog and an immediate Escape during entry.
      if (i % 2 === 0) await page.waitForTimeout(200);
      await closeDialog();
      await page.evaluate(() => new Promise(requestAnimationFrame));
      if (await about.evaluate(el => document.activeElement === el)) focusReturns++;
    }
    const { times: intervals, longTasks, transitioningFrames } = await page.evaluate(() => window.endMotionSample());
    const paints = (await paintCount()) - paintsBefore;
    const openerDuration = await about.evaluate(el => getComputedStyle(el).transitionDuration);
    const readingDrift = Math.abs(await body.evaluate(el => el.scrollTop) - anchor);
    const geometry = await page.evaluate(() => ({
      width: innerWidth, height: innerHeight, horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
    }));
    assert.equal(geometry.horizontalOverflow, 0);
    assert.ok(readingDrift <= 1, 'Opening a dialog preserves the reading position');
    assert.ok(paints > 0, 'Electron produced real offscreen paint events');
    assert.ok(intervals.length > 30, 'Sufficient samples on the requested frame clock');
    if (!baseline) {
      assert.equal(focusReturns, 10, 'Every close restores focus to the opener');
      if (reducedMotion === 'reduce') {
        assert.equal(dialogDuration, '0s');
        assert.equal(openerDuration, '0s');
        assert.deepEqual(transitioningFrames, { open: 0, closed: 0 });
      } else {
        assert.ok(transitioningFrames.open > 0 && transitioningFrames.closed > 0,
          'Both presentation and dismissal traverse intermediate opacity values');
      }
    }
    const drag = width === 1440 && colorScheme === 'light' ? await measureDrag(page, paintCount) : undefined;
    output.push({ ...geometry, cadence, colorScheme, reducedMotion, turns, ...frameMetrics(intervals, longTasks), paints,
      readingDrift, focusReturns, dialogDuration, openerDuration, transitioningFrames, drag });
  }
  assert.deepEqual(errors, []);
  const runtime = await app.evaluate(({ app }) => ({
    electron: process.versions.electron, chromium: process.versions.chrome, platform: process.platform,
    gpuCompositing: app.getGPUFeatureStatus().gpu_compositing,
  }));
  const run = { mode: hz + 'Hz offscreen', baseline, runtime, output };
  const reference = process.env.TRAIL_MOTION_REFERENCE;
  const budgets = motionBudgets(run, reference ? JSON.parse(readFileSync(reference, 'utf8')) : undefined);
  const json = JSON.stringify({ ...run, budgets }, null, 2);
  if (process.env.TRAIL_TEST_OUTPUT) {
    mkdirSync(process.env.TRAIL_TEST_OUTPUT, { recursive: true });
    writeFileSync(join(process.env.TRAIL_TEST_OUTPUT, 'motion-' + hz + '.json'), json, { flag: 'wx' });
  }
  console.log(json);
  if (process.argv.includes('--enforce-budget')) {
    assert.ok(budgets.every(metric => metric.passed), 'Missed frame budget at ' + hz + ' Hz');
  }
} finally {
  await closeOffline(app);
}
