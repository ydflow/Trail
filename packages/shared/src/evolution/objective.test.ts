import { expect, test } from 'bun:test';
import type { LabTrace, MethodRecipe, TuneRun } from '@finagent/core';
import { initial } from './cma.ts';
import { proposal } from './search.ts';
import { manifest } from './measure.ts';
import { arms, compareArms, evaluatePoint, seeds, total, weighted } from './objective.ts';

test('query budget goes to the actual branches, and only supplemental evidence is gated', async () => {
  const log: LabTrace['allocation'] = [];
  const score = weighted([.5,.5,.3,.2],log);
  const results = [];
  for (const lane of ['initial','A','B'] as const) {
    results.push(await score('营业收入 营收 销售收现', ['销售收现'], undefined, { lane, query:'营业收入' }));
  }
  expect(log.map(x => x.limit)).toEqual([24,40,16]);
  expect(log.map(x => x.rejected)).toEqual([0,1,1]);
  expect(results[0][0]).toBeGreaterThan(0);
  const all = await weighted([0,1,.3,.2],[])('营业收入 营收 销售收现',['销售收现'],undefined,{lane:'A',query:'营业收入'});
  expect(all[0]).toBeGreaterThan(results[0][0]);
  expect(() => weighted([0,1,.55,.4],log)).toThrow();
});

test('verified evidence and operation counts survive a change in probe recall', async () => {
  const source: MethodRecipe = { trigger: 'channel', target: 'settlement', counter: 'timing', skip: 'numeric' };
  const parent = proposal([],0,'control',{ trigger:source.trigger, target:source.target, expansion:true,
    counter:true, tool:'single',ranker:'dice' });
  const snapshot = manifest(source,0,17,true);
  const a = await evaluatePoint(parent,source,snapshot,initial(17).mean,false);
  const b = await evaluatePoint(parent,source,snapshot,[.5,.1,.3,.15],false);
  expect(a.point.recall).toBe(1);
  expect(b.point.recall).toBeLessThan(1);
  expect(a.point.units).toBe(b.point.units);
  expect(b.traces.every(r => r.verified && r.calls.length === 1 && r.ranks === r.allocation!.length)).toBe(true);
  expect(new Set([...a.traces,...b.traces].map(r => r.runId)).size).toBe(32);
  await expect(evaluatePoint(parent,source,snapshot,initial(17).mean,true)).rejects.toThrow('invalid');
});

test('unequal costs block comparison and ties or a single losing seed keep the original', () => {
  const run: TuneRun = { id:'a',parent:'b',state:'paused',reserved:0,revision:144,
    rounds:arms.flatMap(arm => seeds.map(seed => ({ arm, seed, before:initial(seed),
      samples:Array.from({ length:12 },() => ({ values:[], loss:0, units:128, digest:'a',
        recall:arm === 'full' && seed !== seeds[0] ? 1 : .9, retained:2, correct:8, cited:5 })) }))) };
  compareArms(run);
  expect(seeds).toEqual([17, 61, 103]);
  const { size, repeats } = manifest({ trigger: 'channel', target: 'settlement', skip: 'numeric', counter: 'timing' }, 0, seeds[0]);
  expect(total / arms.length * size * repeats).toBe(576);
  const full = run.comparisons!.find(item => item.arm === 'full')!;
  expect(full.mean).toBeCloseTo(2.9 / 3, 10);
  expect(full.sd).toBeCloseTo(0.1 / Math.sqrt(3), 10);
  expect(run.decision).toBe('keep');
  run.rounds.at(-1)!.samples[0].units++;
  expect(() => compareArms(run)).toThrow('budget');
});
