import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { motionBudgets, checkBudget } from '../../apps/electron/e2e/motion-budget.mjs';

const { before, beforeLongConversationOptimization: slow, final } = JSON.parse(readFileSync(
  new URL('../../docs/ui-review/motion-benchmark-2026-12-01.json', import.meta.url), 'utf8'));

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
