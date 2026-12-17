import type { LabCandidate, LabRun, LabTrace, MethodRecipe, TuneRun, TuningArm, TuningPoint } from '@finagent/core';
import { hash } from '../evaluation/drill-data.ts';
import { pairs } from '../evaluation/drill-runner.ts';
import type { Decide } from '../retrieval/decisions.ts';
import { legal, population } from './cma.ts';
import { development, grade, measure } from './measure.ts';
import { proposal } from './search.ts';

export const arms: TuningArm[] = ['fixed','random','diagonal','full'];
export const seeds = [17, 61, 103];
export const generations = 3;
export const total = seeds.length * arms.length * generations * population;

// Weighted Sørensen–Dice. Charge a fixed window across the initial question,
// expansion A and counter-probe B. Direct evidence still has its original gate.
export function weighted(values: number[], log: NonNullable<LabTrace['allocation']>): Decide {
  if (!legal(values)) throw Error('bounds');
  const [gate, weight, first, reserve] = values;
  const initial = Math.floor(80*first), B = Math.floor(80*reserve);
  const limits = { initial, B, A: 80-initial-B };
  return async (question, texts, _signal, context) => {
    if (!context) throw Error('invalid');
    const { lane, query } = context;
    const limit = limits[lane];
    const direct = pairs(query);
    const left = [...pairs(question)].slice(0, limit);
    const factor = left.map(pair => direct.has(pair) ? 1 : weight);
    const size = factor.reduce((a,b) => a+b, 0);
    const entry = { lane, limit, used: left.length, extended: left.filter(x => !direct.has(x)).length, rejected: 0 };
    log.push(entry);
    return texts.map(text => {
      const right = pairs(text);
      const overlap = left.reduce((sum,pair,i) => sum + (right.has(pair) ? factor[i] : 0), 0);
      const score = 2*overlap/Math.max(1,size+right.size);
      if (lane !== 'initial' && score < gate) { entry.rejected++; return 0; }
      return score;
    });
  };
}

export const outcome = (r: LabTrace) => [r.id, r.symbol, r.verdict, r.citation, r.targets, r.units, r.verified, r.answer];
export async function evaluatePoint(parent: LabCandidate, recipe: MethodRecipe, manifest: LabRun['manifest'],
  values: number[], fixed: boolean) {
  const candidate = proposal([], 0, 'control', parent.config);
  for (const s of development) for (let i = 0; i < manifest.repeats; ++i) {
    const allocation: LabTrace['allocation'] = [];
    const trace = await measure(s, parent.config, recipe, weighted(values, allocation));
    if (trace.steps.filter(step => step.called).map(step => step.lane).join() !== allocation.map(a => a.lane).join() ||
        allocation.some(a => !a.used || a.used > a.limit)) throw Error('invalid');
    candidate.traces.push({ ...trace, allocation });
  }
  const reason = grade(candidate, recipe, manifest.limits);
  const { metrics: m, traces } = candidate;
  if (reason === 'budget') throw Error(reason);
  if (!m || reason !== 'baseline' || m.unsupported || m.stable !== m.count || !m.required ||
      !traces.some(r => r.allocation!.some(a => a.extended)) ||
      fixed && hash(traces.map(outcome)) !== hash(parent.traces.map(outcome))) throw Error('invalid');
  const point: TuningPoint = { values, digest: hash(traces), recall: m.recalled/m.required, retained: m.retained,
    cited: m.cited, correct: m.correct, units: traces.reduce((s,r) => s+r.units,0),
    // Lexicographic order, at most eight cases in each digit.
    loss: (m.anchors-m.retained)*1000 + (m.count-m.correct)*100 + (m.required-m.recalled)*10 + m.citations-m.cited };
  return { traces, point };
}

const mean = (xs: number[]) => xs.reduce((s,x) => s+x,0)/xs.length;
export function compareArms(run: TuneRun) {
  const best: TuningPoint[][] = [];
  const comparisons = arms.map(arm => {
    const groups = seeds.map(seed => run.rounds.filter(r => r.arm === arm && r.seed === seed).flatMap(r => r.samples));
    if (groups.some(g => g.length !== population * generations)) throw Error('invalid');
    const winners = groups.map(g => g.reduce((a,b) => b.loss < a.loss ? b : a));
    best.push(winners);
    const means = groups.map(g => mean(g.map(p => p.recall)));
    const avg = mean(means);
    return { arm, means, mean: avg, sd: Math.sqrt(means.reduce((s,v) => s+(v-avg)**2,0)/(seeds.length-1)),
      worst: Math.min(...groups.flat().map(p => p.recall)), best: winners.map(w => w.recall),
      units: groups.flat().reduce((s,p) => s+p.units,0) };
  });
  if (comparisons.some(c => c.units !== comparisons[0].units)) throw Error('budget');
  const full = comparisons.at(-1)!;
  const gain = comparisons.slice(0,-1).every((other,k) =>
    full.mean - other.mean > Math.max(full.sd, other.sd) && best.at(-1)!.every((w,i) => {
      const b = best[k][i];
      return w.recall - b.recall >= .05 && w.loss < 1000 && w.retained >= b.retained && w.correct >= b.correct && w.cited >= b.cited;
    }));
  run.comparisons = comparisons;
  run.decision = gain ? 'review' : 'keep';
}
