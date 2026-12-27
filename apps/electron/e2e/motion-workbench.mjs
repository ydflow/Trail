// Run after building. For A/B, set TRAIL_MOTION_RENDERER to a saved renderer
// directory. --baseline records the old behavior without asserting new UX.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { frameMetrics, motionBudgets, observePaints } from './motion-budget.mjs';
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
// NavigationStart and trace timestamps share Chromium's monotonic clock.
// Other windows and unrelated frame sources must never supply ticks.
async function startFrameTrace(page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable');
  const { metrics } = await session.send('Performance.getMetrics');
  const origin = Math.round(metrics.find(m => m.name === 'NavigationStart').value * 1e6);
  const frames = [];
  const tasks = [];
  let browserMain;
  let renderer;
  session.on('Tracing.dataCollected', ({ value }) => {
    for (const { name, ts, pid, tid, dur, args } of value) {
      if (name === 'trail-frame-source') renderer = pid;
      if (name === 'BeginFrame') frames.push({ pid, ts });
      if (name === 'thread_name' && args?.name === 'CrBrowserMain') browserMain = { pid, tid };
      if (name === 'ThreadControllerImpl::RunTask' && dur > 8000) tasks.push({ pid, tid, ts, dur });
    }
  });
  await session.send('Tracing.start', { categories: '-*,disabled-by-default-devtools.timeline.frame,blink.user_timing,toplevel' });
  await page.evaluate(() => performance.mark('trail-frame-source'));
  return async () => {
    const done = new Promise(resolve => session.once('Tracing.tracingComplete', resolve));
    await session.send('Tracing.end');
    const { dataLossOccurred } = await done;
    await session.detach();
    assert.ok(!dataLossOccurred && renderer && browserMain, 'Incomplete frame trace');
    const ticks = frames.filter(f => f.pid === renderer).map(f => f.ts - origin).sort((a, b) => a - b);
    const browserTasks = tasks.filter(t => t.pid === browserMain.pid && t.tid === browserMain.tid)
      .map(t => ({ startUs: t.ts - origin, durationUs: t.dur }));
    return { ticks, browserTasks };
  };
}

const afterReflow = page => page.evaluate(() => new Promise(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function checkDialogLayout(page, about, dialog, body, turns, closeDialog, resize) {
  const snapshot = () => body.evaluate(el => {
    const cards = [...el.querySelectorAll('.trail-chat-turn')];
    return {
      height: el.scrollHeight, position: el.scrollTop,
      visible: cards.filter(card => card.firstElementChild.checkVisibility({ contentVisibilityAuto: true })).length,
      reserved: cards.filter(card => card.style.contentVisibility || card.style.containIntrinsicBlockSize).length,
    };
  });
  if (resize) await body.evaluate(el => { el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / 2); });
  await afterReflow(page);
  const before = await snapshot();
  assert.equal(before.visible, turns);
  assert.equal(before.reserved, 0);
  await about.click();
  await dialog.waitFor();
  await afterReflow(page);
  const during = await snapshot();
  assert.ok(during.visible > 0 && during.visible < turns, 'Skip offscreen messages behind the dialog');
  assert.equal(during.height, before.height);
  assert.ok(Math.abs(during.position - before.position) <= 1);
  if (resize) {
    assert.ok(before.position > 0);
    await resize(900, 600);
    assert.equal((await snapshot()).reserved, 0, 'Discard stale heights when the window reflows behind the dialog');
    await resize(1440, 900);
  }
  await closeDialog();
  await afterReflow(page);
  assert.deepEqual(await snapshot(), before, 'Closing the dialog restores all turns and the reading position');
}

async function verifyReadingPosition(page, x, y) {
  const turn = page.locator('[data-message-id="turn-59"]');
  const offset = () => turn.evaluate(el =>
    el.getBoundingClientRect().top - el.closest('.trail-agent-body').getBoundingClientRect().top);
  await turn.evaluate(el => {
    const body = el.closest('.trail-agent-body');
    body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - 25;
  });
  await afterReflow(page);
  const before = await offset();
  assert.ok(Math.abs(before - 25) <= 1);
  // Two separate releases force long answers to unfold and then collapse again.
  const panel = page.getByTestId('agent-panel');
  const width = () => panel.evaluate(el => el.getBoundingClientRect().width);
  const original = await width();
  for (const end of [x - 100, x]) {
    await page.mouse.down();
    await page.mouse.move(end, y, { steps: 16 });
    await page.mouse.up();
    await afterReflow(page);
    assert.ok(Math.abs(await width() - (original + x - end)) <= 1, 'Panel follows each separate resize');
    assert.ok(Math.abs(await offset() - before) <= 1, 'Resize keeps the same message in view');
  }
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
    const resize = new ResizeObserver(([entry]) => widths.add(entry.borderBoxSize[0].inlineSize));
    resize.observe(el);
    const times = [];
    const longTasks = [];
    let raf, pointerMoves = 0;
    function onMove(event) { if (event.isTrusted && event.buttons === 1) pointerMoves++; }
    function sample(t) {
      times.push(t);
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
  const renderedTurns = () => page.locator('.trail-chat-turn > div').evaluateAll(turns =>
    turns.filter(turn => turn.checkVisibility({ contentVisibilityAuto: true })).length);
  const initialTurns = await renderedTurns();
  await page.mouse.down();
  const focusDuringDrag = await activeControl();
  await page.mouse.move(x - 100, y, { steps: 48 });
  const widest = await widthOfPanel();
  const duringDrag = await renderedTurns();
  await page.mouse.move(x, y, { steps: 48 });
  await page.mouse.up();
  await afterReflow(page);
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
    assert.ok(duringDrag > 0 && duringDrag < initialTurns, 'Drag only lays out the active reading region');
    assert.equal(await renderedTurns(), initialTurns, 'All messages resume normal layout on release');
    assert.equal(focusDuringDrag, focusBefore, 'Starting a sash drag retains the active composer');
    assert.equal(focusAfterRelease, focusBefore, 'Releasing the sash retains the active composer');
    assert.deepEqual(selectionAfter, selectionBefore, 'Sash drag retains the draft text selection');
    const original = await input.inputValue();
    await page.keyboard.insertText('verified');
    assert.equal(await input.inputValue(), original.slice(0, 11) + 'verified' + original.slice(19));
    await verifyReadingPosition(page, x, y);
  }
  return { durationMs, initialTurns, duringDrag, times, longTasks, paints, pointerMoves, distinctWidths, oldWidth, widest,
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
options.args.push('--disable-backgrounding-occluded-windows', '--js-flags=--expose-gc');
options.env.FINAGENT_DEMO_DATA = '1';
const app = await _electron.launch(options);
try {
  const startupPage = await app.firstWindow();
  assert.equal(await startupPage.evaluate(() => typeof globalThis.gc), 'undefined');
  await startupPage.goto('about:blank');
  const pageCreated = app.waitForEvent('window');
  const windowId = await app.evaluate(async ({ BrowserWindow }, options) => {
    const offscreen = new BrowserWindow({
      width: 1440, height: 900, show: false, focusable: false, frame: false, useContentSize: true,
      webPreferences: { offscreen: true, backgroundThrottling: false, preload: options.preload,
        contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    offscreen.webContents.setFrameRate(options.hz);
    await offscreen.loadFile(options.index);
    return offscreen.id;
  }, { hz, index: rendererIndex, preload: join(appRoot, 'src/preload/index.cjs') });
  await app.evaluate(observePaints, windowId);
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
  assert.equal(await page.evaluate(() => typeof globalThis.gc), 'undefined');
  const about = page.locator('.mac-titlebar').getByRole('button', { name: 'About Trail', exact: true });
  const dialog = page.locator('[role="dialog"]');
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
  const paintStats = () => app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).paintStats, windowId);
  const paintCount = async () => (await paintStats()).paints;
  const finishTrace = await startFrameTrace(page);
  const output = [];
  async function resize(width, height) {
    await app.evaluate(({ BrowserWindow }, options) => {
      BrowserWindow.fromId(options.id).setContentSize(options.width, options.height);
    }, { id: windowId, width, height });
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
    await afterReflow(page);
  }
  for (const [width, height, colorScheme, reducedMotion] of [
    [1440, 900, 'light', 'no-preference'], [900, 600, 'dark', 'no-preference'],
    [1440, 900, 'dark', 'reduce'], [900, 600, 'light', 'reduce'],
  ]) {
    await resize(width, height);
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
    if (baseline) {
      await about.click();
      await dialog.waitFor();
      await closeDialog();
    } else {
      await checkDialogLayout(page, about, dialog, body, turns, closeDialog, output.length === 0 ? resize : undefined);
    }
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
      let raf;
      function sample(now) {
        times.push(now);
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
    const { times, longTasks, transitioningFrames } = await page.evaluate(() => window.endMotionSample());
    const paints = (await paintCount()) - paintsBefore;
    const openerDuration = await about.evaluate(el => getComputedStyle(el).transitionDuration);
    const readingDrift = Math.abs(await body.evaluate(el => el.scrollTop) - anchor);
    const geometry = await page.evaluate(() => ({
      width: innerWidth, height: innerHeight, horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
    }));
    assert.equal(geometry.horizontalOverflow, 0);
    assert.ok(readingDrift <= 1, 'Opening a dialog preserves the reading position');
    assert.ok(paints > 0, 'Electron produced real offscreen paint events');
    assert.ok(times.length > 31, 'Sufficient samples on the requested frame clock');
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
    output.push({ ...geometry, cadence, colorScheme, reducedMotion, turns, times, longTasks, paints,
      readingDrift, focusReturns, dialogDuration, openerDuration, transitioningFrames, drag });
  }
  const { ticks, browserTasks } = await finishTrace();
  const paint = await paintStats();
  if (process.env.TRAIL_TEST_OUTPUT) {
    mkdirSync(process.env.TRAIL_TEST_OUTPUT, { recursive: true });
    writeFileSync(join(process.env.TRAIL_TEST_OUTPUT, 'clock-' + hz + '.json'), JSON.stringify({ ticks, browserTasks, paint, output }), { flag: 'wx' });
  }
  for (const row of output) {
    for (const sample of [row, row.drag].filter(Boolean)) {
      Object.assign(sample, frameMetrics(sample.times, sample.longTasks, ticks, browserTasks));
      delete sample.times;
      delete sample.longTasks;
    }
  }
  assert.deepEqual(errors, []);
  assert.ok(!paint.error && paint.collections > 0, paint.error ?? 'No paint batches collected');
  const runtime = await app.evaluate(({ app }) => ({
    electron: process.versions.electron, chromium: process.versions.chrome, platform: process.platform,
    gpuCompositing: app.getGPUFeatureStatus().gpu_compositing,
  }));
  const run = { mode: hz + 'Hz offscreen', baseline, runtime, paint, output };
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
