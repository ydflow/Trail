import assert from 'node:assert/strict';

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
