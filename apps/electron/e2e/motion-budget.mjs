import assert from 'node:assert/strict';

// Playwright serializes this function into the isolated Electron main process.
// Even a count-only paint listener gets full NativeImages. Reclaim short-lived
// bitmaps in small batches instead of freeing hundreds of MiB in one task.
export function observePaints({ BrowserWindow }, id, collect = globalThis.gc) {
  const win = BrowserWindow.fromId(id);
  if (!win.webContents.isOffscreen() || typeof collect !== 'function') throw new Error('Expected offscreen GC hook');
  const stats = { paints: 0, collections: 0, peakBatchBytes: 0 };
  win.paintStats = stats;
  let bytes = 0;
  let pending = false;
  async function collectBatch() {
    bytes = 0;
    pending = true;
    try {
      await collect({ type: 'minor', execution: 'async' });
      stats.collections++;
    } catch (error) {
      stats.error = String(error);
    } finally {
      pending = false;
    }
  }
  win.webContents.on('paint', (_event, _dirty, image) => {
    stats.paints++;
    const { width, height } = image.getSize();
    bytes += width * height * 4;
    stats.peakBatchBytes = Math.max(stats.peakBatchBytes, bytes);
    if (bytes >= 96 * 1024 * 1024 && !pending) return collectBatch();
  });
}

// Chromium exposes rAF time in 100 µs buckets. Match each observed callback
// to its real compositor tick, never fill gaps with the requested refresh rate.
export function frameMetrics(times, longTasks, ticks, browserTasks = []) {
  assert.ok(times.length > 1);
  const intervals = [];
  const raw = [];
  const slowFrames = [];
  let cursor = 0;
  let previous;
  let previousIndex;
  for (const [i, time] of times.entries()) {
    if (i > 0) assert.ok(time > times[i - 1], 'Repeated or out-of-order rAF timestamp at ' + time);
    const us = Math.round(time * 1000);
    while (ticks[cursor] < us - 200) cursor++;
    const tick = ticks[cursor];
    assert.ok(Number.isSafeInteger(tick) && Math.abs(tick - us) <= 200, 'Missing BeginFrame for rAF at ' + time);
    assert.ok(!(ticks[cursor + 1] <= us + 200), 'Ambiguous BeginFrame');
    if (i > 0) {
      assert.ok(tick > previous);
      intervals.push((tick - previous) / 1000);
      if (tick - previous > 25000) {
        slowFrames.push({
          index: i, startUs: previous, endUs: tick, interveningTicks: cursor - previousIndex - 1,
          browserTasks: browserTasks.filter(t => t.startUs < tick && t.startUs + t.durationUs > previous),
        });
      }
      raw.push(Math.round((time - times[i - 1]) * 1000) / 1000);
    }
    previous = tick;
    previousIndex = cursor;
    cursor++;
  }
  const sorted = intervals.toSorted((a, b) => a - b);
  const percentile = (p, data = sorted) => data[Math.ceil(data.length * p) - 1];
  return {
    frames: intervals.length, p50ms: percentile(.5), p95ms: percentile(.95), maxMs: sorted.at(-1),
    rawP95ms: percentile(.95, raw.toSorted((a, b) => a - b)),
    over25ms: slowFrames.length, slowFrames, over50ms: intervals.filter(t => t > 50).length,
    longTasksOver50ms: longTasks.length, longestTaskMs: longTasks.length ? Math.max(...longTasks) : 0,
  };
}

export function checkBudget(sample, hz) {
  const { frames, p95ms, over25ms, longTasksOver50ms } = sample;
  assert.ok(hz === 60 || hz === 120);
  assert.ok(Number.isSafeInteger(frames) && frames > 0);
  assert.ok(Number.isFinite(p95ms) && p95ms > 0);
  assert.ok(Number.isSafeInteger(over25ms) && over25ms >= 0 && over25ms <= frames);
  assert.ok(Number.isSafeInteger(longTasksOver50ms) && longTasksOver50ms >= 0);
  const targetMs = hz === 60 ? 18 : 1000 / hz;
  return {
    targetMs, lateFraction: over25ms / frames,
    passed: p95ms <= targetMs && over25ms * 100 <= frames && longTasksOver50ms === 0,
  };
}

export function motionBudgets(run, reference) {
  const { mode, output, runtime } = run;
  assert.match(mode, /^(60|120)Hz offscreen$/);
  const hz = Number.parseInt(mode);
  for (const key of ['platform', 'electron', 'chromium', 'gpuCompositing']) assert.ok(runtime[key]);
  const workloads = rows => rows.map(({ width, height, colorScheme, reducedMotion, turns, drag }) =>
    [width, height, colorScheme, reducedMotion, turns, Boolean(drag)]);
  if (reference) {
    assert.equal(mode, reference.mode);
    assert.deepEqual(runtime, reference.runtime);
    assert.deepEqual(workloads(output), workloads(reference.output));
  }
  assert.equal(output.length, 4);
  assert.equal(output.filter(row => row.drag).length, 1);
  const samples = output.flatMap(row => row.drag ? [row, row.drag] : [row]);
  // A single scheduling outlier can occur on a shared runner. Repeated stalls
  // at 120 Hz must not disappear into separate per-workload percentages.
  const late = samples.reduce((sum, sample) => sum + sample.over25ms, 0);
  return samples.map(sample => {
    const budget = checkBudget(sample, hz);
    return hz === 120 && late > 1 && sample.over25ms > 0
      ? { ...budget, passed: false, reason: 'Repeated intervals over 25 ms across the 120 Hz run' }
      : budget;
  });
}
