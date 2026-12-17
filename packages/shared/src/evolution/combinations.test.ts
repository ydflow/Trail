import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { LabCandidate } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import { labCommand } from './lab.ts';
import { development, grade, measure } from './measure.ts';
import { validateConfig } from './search.ts';
import { factorial, rankCombinations } from './combinations.ts';

test('the first four variants hold all other dimensions fixed', () => {
  const four = factorial({ trigger: 'channel', target: 'settlement' });
  expect(four.map(c => [c.expansion, c.counter])).toEqual([[false,false],[true,false],[false,true],[true,true]]);
  expect(new Set(four.map(c => [c.trigger, c.target, c.tool, c.ranker].join())).size).toBe(1);
});

test('reject unknown skill, tool, workflow, model and incomplete or incompatible tuples', () => {
  const valid = factorial({ trigger: 'terms', target: 'settlement' })[0];
  for (const change of [{ tool: 'net' }, { expansion: 0 }, { counter: undefined }, { ranker: 'online' },
    { trigger: 'ticker' }, { target: 'auto' }, { target: 'auto', trigger: 'auto' }, { verify: false }]) {
    expect(validateConfig({ ...valid, ...change })).toBe(false);
  }
});

test('real 2×2, single swaps and paired ablation use observed calls and separate model changes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'trail-components-'));
  const store = new JsonFileStore(dir);
  const methods = { command: async () => [] };
  try {
    const view = await labCommand(store, methods, { action: 'start', combinations: true, seed: 20261217 });
    expect(Object.keys(view.questions)).toEqual(development.map(s => s.id));
    let run = view.run!;
    expect((await labCommand(store, methods, { action: 'load' })).run).toBeNull();
    expect(run.manifest.limits).toEqual({ toolCalls: 1, modelCalls: 6, searchIterations: 5, average: 8.5, p95: 2500 });
    while (run.state === 'paused') {
      run = (await labCommand(store, methods, { action: 'advance', combinations: true, id: run.id, revision: run.revision })).run!;
    }
    expect(run.state).toBe('complete');
    const [base, off, expand, counter, both, skill, tool, model, pair] = run.candidates;
    expect(run.candidates).toHaveLength(9);
    expect([off,expand,counter,both].map(c => c.traces[0].targets)).toEqual([
      [], ['receipts'], ['settlement'], ['receipts','settlement'],
    ]);
    for (const c of run.candidates) {
      expect(c.traces).toHaveLength(16);
      expect(c.traces.every(t => t.verified && t.steps.length <= 5 && t.ranks + 1 <= 6 && t.calls.length === 1)).toBe(true);
    }
    expect([skill,tool,model].map(c => c.changes)).toEqual([['trigger'],['tool'],['ranker']]);
    expect(pair.parent).toBe(skill.id);
    expect(pair.config).toEqual({ ...skill.config, tool: 'multi' });
    expect(tool.traces.some(r => r.steps.filter(s => s.lane === 'initial').length > 1)).toBe(true);
    expect(tool.traces.some(r => r.execution?.method === 'sag2-v1')).toBe(true);
    expect(counter.traces.every(r => r.execution?.method === 'decision-v1')).toBe(true);
    expect(counter.rank).toBe(1);
    expect(counter.metrics!.average).toBeLessThan(both.metrics!.average);
    expect(tool.metrics!.correct).toBe(8);
    expect(tool.reason).toBe('budget');
    expect(tool.rank).toBeUndefined();
    expect(model.reason).toBe('modelOnly');
    expect(model.rank).toBeUndefined();
    expect(model.traces.map(t => t.steps.map(s => s.scores))).not.toEqual(counter.traces.map(t => t.steps.map(s => s.scores)));
    const evaluate = (c: LabCandidate) => grade(c, view.source, run.manifest.limits, base.metrics);
    // Dispatch the wrong workflow, including a forged label. The actual ledger has no counter lane.
    const ignored = await measure(development[0], off.config, view.source);
    const lost = structuredClone(counter);
    lost.traces[0] = { ...ignored, model: counter.traces[0].model };
    lost.reason = evaluate(lost);
    expect(lost.reason).toBe('inactive');
    rankCombinations([lost]);
    expect(lost.rank).toBeUndefined();
    for (const override of [{ verified: false }, { model: 'fake' }, { targets: [] }, { method: 'ignored' },
      { scorer: 'custom' }, { tool: 'other' }, { execution: { ...counter.traces[0].execution!, method: 'sag2-v1' as const } },
       { execution: { ...counter.traces[0].execution!, trigger: 'terms' as const } }]) {
      const changed = structuredClone(counter);
      Object.assign(changed.traces[0], override);
      expect(evaluate(changed)).toBe('inactive');
    }
    expect(run.eligible).toBe(false);
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 90000);
