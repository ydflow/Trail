import type { LabCandidate, LabConfig, LabHypothesis, LabMetrics, LabReason, MethodRecipe } from '@finagent/core';

// The proposer receives only development aggregates. It has no evaluator, store or document access.
export type Feedback = Pick<LabCandidate, 'id' | 'generation' | 'config' | 'metrics' | 'reason'>;
const triggers = ['channel', 'terms', 'demand'] as const;
const targets = ['settlement', 'revenue'] as const;
export const control: LabConfig = { trigger: 'auto', target: 'auto' };
const axes: (keyof LabConfig)[] = ['trigger', 'target', 'expansion', 'counter', 'tool', 'ranker'];
export function validateConfig(value: unknown): value is LabConfig {
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'trigger') || !Object.hasOwn(value, 'target')) return false;
  const c = value as LabConfig;
  if (Object.keys(c).length !== 2 && (!axes.every(k => Object.hasOwn(c, k)) || Object.keys(c).length !== axes.length ||
      typeof c.expansion !== 'boolean' || typeof c.counter !== 'boolean' ||
      (c.tool !== 'single' && c.tool !== 'multi') || (c.ranker !== 'dice' && c.ranker !== 'cosine'))) return false;
  return c.trigger === 'auto' ? c.target === 'auto' && (!c.tool || !!c.expansion && !!c.counter && c.tool === 'single' && c.ranker === 'dice') :
    triggers.includes(c.trigger) && c.target !== 'auto' && targets.includes(c.target);
}

const diff = (a: LabConfig, b: LabConfig) => axes.filter(key => a[key] !== b[key]);
export function proposal(previous: Feedback[], generation: number, hypothesis: LabHypothesis,
  config: LabConfig, parent?: Feedback): LabCandidate {
  const valid = validateConfig(config);
  const changes = valid && parent ? diff(config, parent.config) : [];
  let reason: LabReason = 'pending';
  if (!valid || (generation > 0 && (!parent || parent.generation >= generation))) reason = 'invalid';
  else if (previous.some(row => !diff(config, row.config).length)) reason = 'duplicate';
  else if (changes.length > (hypothesis === 'factorial' ? 4 : generation === 1 ? 2 : 1)) reason = 'complexity';
  return { id: 'C' + String(previous.length).padStart(2, '0'), generation, parent: parent?.id,
    hypothesis, config, changes, reason, traces: [], issues: {}, reserved: 0 };
}

export function compare(a: Feedback, b: Feedback) {
  const ma = a.metrics!, mb = b.metrics!;
  return mb.correct - ma.correct || mb.recalled - ma.recalled || mb.cited - ma.cited ||
    ma.average - mb.average || diff(a.config, control).length - diff(b.config, control).length ||
    a.id.localeCompare(b.id);
}

export function classify(m: LabMetrics, base: LabMetrics): LabReason {
  if (m.stable !== m.count || base.stable !== base.count) return 'unstable';
  if (m.retained !== m.anchors || !m.anchors || m.unsupported || m.correct < base.correct ||
      !m.citations || m.cited * base.citations < base.cited * m.citations) return 'regression';
  const gain = m.recalled - base.recalled;
  if (!m.required || gain < .05 * m.required || gain <= base.noise) return 'flat';
  return 'selected';
}

// Deterministic tie-breaking without process-global randomness.
export function shuffled<T>(items: T[], seed: number) {
  const order = items.slice();
  let state = seed >>> 0;
  for (let i = items.length - 1; i > 0; --i) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(state / 4294967296 * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function propose(rows: Feedback[], recipe: MethodRecipe, seed: number): LabCandidate[] {
  if (!rows.length) return [proposal([], 0, 'control', control)];
  const generation = rows.at(-1)!.generation + 1;
  const base = rows[0];
  if (generation > 3 || base.reason !== 'baseline') return [];
  const usable = rows.filter(c => c.metrics && ['selected', 'dominated', 'flat', 'regression'].includes(c.reason)).sort(compare);
  const best = usable[0] ?? base;
  const missed = best.metrics!.recalled < best.metrics!.required;
  const stalled = generation > 1 && (!usable.length || best.reason !== 'selected' || best.generation < generation - 1);
  const output: LabCandidate[] = [];
  const add = (p: Feedback, c: LabConfig, why: LabHypothesis) => {
    const draft = proposal([...rows, ...output], generation, why, c, p);
    if (draft.reason !== 'duplicate' || !output.some(o => o.reason === 'duplicate')) output.push(draft);
  };
  if (generation === 1) {
    add(base, { trigger: recipe.trigger, target: recipe.target }, 'source');
    const alternatives = shuffled(triggers.filter(t => t !== recipe.trigger), seed);
    add(base, { trigger: alternatives[0], target: missed ? 'settlement' : 'revenue' }, missed ? 'coverage' : 'simplify');
    return output;
  }
  // Mutate a single axis of a measured parent. On a plateau, try unseen pairs
  // around other parents instead of repeatedly proposing the same local optimum.
  const parents = stalled ? shuffled(usable, seed + generation) : usable;
  for (const p of parents) {
    const variants = [...triggers.map(trigger => ({ ...p.config, trigger })),
      ...targets.map(target => ({ ...p.config, target }))].filter(c => diff(c, p.config).length);
    for (const c of shuffled(variants, seed + generation)) {
      add(p, c, stalled ? 'explore' : missed ? 'coverage' : 'simplify');
      if (output.filter(o => o.reason === 'pending').length === 2) return output;
    }
  }
  return output;
}

export function rerank(rows: LabCandidate[]) {
  const frontier: LabCandidate[] = [];
  for (const c of rows.filter(c => c.reason === 'selected' || c.reason === 'dominated').sort(compare)) {
    const m = c.metrics!;
    const dominated = frontier.some(f => f.metrics!.average <= m.average && f.metrics!.correct >= m.correct &&
      f.metrics!.recalled >= m.recalled && f.metrics!.cited >= m.cited);
    c.reason = dominated ? 'dominated' : 'selected';
    if (!dominated) frontier.push(c);
  }
}
