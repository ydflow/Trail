import assert from 'node:assert/strict';

// Chromium exposes rAF time in 100 µs buckets. Match each observed callback
// to its real compositor tick, never fill gaps with the requested refresh rate.
export function frameMetrics(times, longTasks, ticks) {
  assert.ok(times.length > 1);
  const intervals = [];
  const raw = [];
  let cursor = 0;
  let previous;
  for (const [i, time] of times.entries()) {
    const us = Math.round(time * 1000);
    while (ticks[cursor] < us - 200) cursor++;
    const tick = ticks[cursor];
    assert.ok(Number.isSafeInteger(tick) && Math.abs(tick - us) <= 200, 'Missing BeginFrame for rAF at ' + time);
    assert.ok(!(ticks[cursor + 1] <= us + 200), 'Ambiguous BeginFrame');
    if (i > 0) {
      assert.ok(tick > previous && time > times[i - 1]);
      intervals.push((tick - previous) / 1000);
      raw.push(Math.round((time - times[i - 1]) * 1000) / 1000);
    }
    previous = tick;
    cursor++;
  }
  const sorted = intervals.toSorted((a, b) => a - b);
  const percentile = (p, data = sorted) => data[Math.ceil(data.length * p) - 1];
  return {
    frames: intervals.length, p50ms: percentile(.5), p95ms: percentile(.95), maxMs: sorted.at(-1),
    rawP95ms: percentile(.95, raw.toSorted((a, b) => a - b)),
    over25ms: intervals.filter(t => t > 25).length, over50ms: intervals.filter(t => t > 50).length,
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
  return output.flatMap(row => [checkBudget(row, hz), ...(row.drag ? [checkBudget(row.drag, hz)] : [])]);
}
