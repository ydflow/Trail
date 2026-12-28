import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { motionBudgets, checkBudget, frameMetrics, observePaints } from '../../apps/electron/e2e/motion-budget.mjs';

const { before, beforeLongConversationOptimization: slow, final } = JSON.parse(readFileSync(
  new URL('../../docs/ui-review/motion-benchmark-2026-12-01.json', import.meta.url), 'utf8'));

it('batches full offscreen bitmaps even when only one pixel changed', async () => {
  let paint;
  const win = { webContents: {
    isOffscreen: () => true,
    on: (event, listener) => { expect(event).toBe('paint'); paint = listener; },
  } };
  const requests = [];
  const { promise, resolve } = Promise.withResolvers();
  observePaints({ BrowserWindow: { fromId: () => win } }, 1, options => {
    requests.push(options);
    return promise;
  });
  const frame = () => paint({}, { width: 1, height: 1 }, { getSize: () => ({ width: 1440, height: 900 }) });
  for (let i = 0; i < 19; i++) await frame();
  expect(requests).toHaveLength(0);
  const first = frame();
  for (let i = 0; i < 20; i++) await frame();
  expect(requests).toEqual([{ type: 'minor', execution: 'async' }]);
  resolve();
  await first;
  await frame();
  expect(requests).toHaveLength(2);
  expect(win.paintStats).toEqual({ paints: 41, collections: 2, peakBatchBytes: 21 * 1440 * 900 * 4 });
});

it('keeps the 120 Hz gaps and distinguishes missing ticks from delayed callbacks', () => {
  const ticks = Array.from({ length: 15 }, (_, i) => i * 8333);
  const task = { startUs: 35000, durationUs: 38000 };
  const result = frameMetrics([0, 33.3, 75, 116.6], [], ticks, [task]);
  expect(result).toMatchObject({
    frames: 3, maxMs: 41.665, over25ms: 3,
    slowFrames: [
      { index: 1, startUs: 0, endUs: 33332, interveningTicks: 3, browserTasks: [] },
      { index: 2, startUs: 33332, endUs: 74997, interveningTicks: 4, browserTasks: [task] },
      { index: 3, startUs: 74997, endUs: 116662, interveningTicks: 4, browserTasks: [] },
    ],
  });
  expect(checkBudget(result, 120).passed).toBe(false);
  const stalled = frameMetrics([0, 33.3], [], [0, 33332]);
  expect(stalled.slowFrames[0].interveningTicks).toBe(0);
  expect(frameMetrics([0, 25], [], [0, 25000]).slowFrames).toEqual([]);
});

it('rejects the three 120 Hz stalls even though each workload passed its own budget', () => {
  const sample = (frames, over25ms) => ({ frames, over25ms, p95ms: 8.333, longTasksOver50ms: 0 });
  const output = [
    { ...sample(456, 1), drag: sample(115, 1) }, sample(444, 1), sample(234, 0), sample(226, 0),
  ];
  const run = { mode: '120Hz offscreen', runtime: final.runtime, output };
  for (const s of [...output, output[0].drag]) expect(checkBudget(s, 120).passed).toBe(true);
  expect(motionBudgets(run).map(b => b.passed)).toEqual([false, false, false, true, true]);
  output[0].over25ms = 0;
  expect(motionBudgets(run).every(b => b.passed)).toBe(false);
  output[1].over25ms = 0;
  expect(motionBudgets(run).every(b => b.passed)).toBe(true);
});

it('uses the actual compositor clock and keeps missing callbacks in the frame interval', () => {
  const ticks = Array.from({ length: 101 }, (_, i) => i * 8333);
  const raf = ticks.map(t => Math.round(t / 100) / 10);
  const measured = frameMetrics(raf, [], ticks);
  expect(measured).toMatchObject({ frames: 100, rawP95ms: 8.4, p95ms: 8.333 });
  expect(checkBudget(measured, 120).passed).toBe(true);

  for (const period of [8334, 8400, 16666]) {
    const slower = ticks.map((_, i) => i * period);
    const actual = frameMetrics(slower.map(t => Math.round(t / 100) / 10), [], slower);
    expect(checkBudget(actual, 120).passed).toBe(false);
    expect(checkBudget(actual, 60).passed).toBe(true);
  }
  const skipped = frameMetrics(raf.filter((_, i) => i % 10 !== 1), [], ticks);
  expect(skipped).toMatchObject({ frames: 90, p95ms: 16.666 });
  expect(checkBudget(skipped, 120).passed).toBe(false);
  const stalled = frameMetrics(raf.slice(0, 5).concat(raf.slice(8)), [], ticks);
  expect(stalled).toMatchObject({ frames: 97, maxMs: 33.332, over25ms: 1 });
  expect(checkBudget(stalled, 60).passed).toBe(false);
  expect(checkBudget(frameMetrics(raf, [51], ticks), 120).passed).toBe(false);
});

it('rejects missing, ambiguous or out-of-order frame timestamps', () => {
  const times = [0, 8.3, 16.7];
  for (const ticks of [[0, 16666], [0, 8333, 8334, 16666], [0, 8700, 16666], [0, 16666, 8333]]) {
    expect(() => frameMetrics(times, [], ticks)).toThrow();
  }
  expect(() => frameMetrics([0, 0, 16.7], [], [0, 8333, 16666])).toThrow(/Repeated or out-of-order rAF/);
  expect(() => frameMetrics([7871.766, 7871.766, 7880.1], [], [7871767, 7880100])).toThrow(/Repeated or out-of-order rAF/);
  expect(() => frameMetrics([0, 8.3, 16.7], [], [0, 16666])).toThrow(/Missing BeginFrame/);
  expect(() => frameMetrics([0], [], [0])).toThrow();
});

it('replays the actual measurements, including the intermediate regression', () => {
  expect(motionBudgets(final, before).every(metric => metric.passed)).toBe(true);
  expect(motionBudgets(slow, final).filter(metric => !metric.passed).length).toBeGreaterThanOrEqual(3);
  expect(slow.output[0].drag).toMatchObject({ maxMs: 83.4, longTasksOver50ms: 3 });
  expect(slow.output.slice(2).map(r => r.p95ms)).toEqual([33.3, 33.4]);
  for (const run of [before, final]) {
    for (const r of run.output) {
      expect(r.turns).toBe(120);
      expect(r.readingDrift).toBe(0);
      expect(r.horizontalOverflow).toBe(0);
      expect(r.focusReturns).toBe(run === final ? 10 : 0);
      expect(r.p95ms).toBeGreaterThanOrEqual(16.7);
      expect(r.p95ms).toBeLessThanOrEqual(16.8);
      if (r.reducedMotion === 'reduce') {
        expect(r.openerDuration.split(', ')[0]).toBe(run === final ? '0s' : '0.16s');
      }
      if (run === final) {
        for (const count of Object.values(r.transitioningFrames)) {
          expect(count > 0).toBe(r.reducedMotion !== 'reduce');
        }
      }
    }
    expect(run.output[0].drag).toMatchObject({ p95ms: 16.7, maxMs: 33.4 });
  }
  expect(final.output.reduce((n, r) => n + r.frames, 0)).toBe(771);
  expect(final.output.every(r => r.over25ms === 0)).toBe(true);
  expect(final.output[0].drag).toMatchObject({
    frames: 114, over25ms: 1, pointerMoves: 96, oldWidth: 390, widest: 490, releasedWidth: 390,
    settledWidth: 390, focusBefore: 'agent-input', focusDuringDrag: 'agent-input',
    focusAfterRelease: 'agent-input', selectionBefore: [11, 19], selectionAfter: [11, 19],
  });
});

it('rejects non-comparable pairs, malformed samples and one-over-budget events', () => {
  for (const change of [
    r => { r.mode = '120Hz offscreen'; }, r => { r.runtime.chromium += 'x'; },
    r => { r.output[0].turns--; }, r => { r.output[1].width++; },
    r => { r.output[2].reducedMotion = 'no-preference'; }, r => { r.output[0].drag = null; },
  ]) {
    const mismatch = structuredClone(final);
    change(mismatch);
    expect(() => motionBudgets(final, mismatch)).toThrow();
  }
  const ok = { frames: 100, p95ms: 18, over25ms: 1, longTasksOver50ms: 0 };
  expect(checkBudget(ok, 60).passed).toBe(true);
  for (const change of [{ p95ms: 18.01 }, { frames: 99 }, { longTasksOver50ms: 1 }]) {
    expect(checkBudget({ ...ok, ...change }, 60).passed).toBe(false);
  }
  for (const change of [{ frames: 0 }, { over25ms: -1 }, { p95ms: NaN }]) {
    expect(() => checkBudget({ ...ok, ...change }, 60)).toThrow();
  }
  expect(checkBudget({ ...ok, p95ms: 8.33 }, 120).passed).toBe(true);
  expect(checkBudget({ ...ok, p95ms: 8.4 }, 120).passed).toBe(false);
});
