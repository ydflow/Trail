import { randomUUID } from 'node:crypto';
import { matchMethod, type LabComponents, type MethodRecipe, type TrialAnswer, type TrialArm } from '@finagent/core';
import { CapabilityExecutor, createCapabilityRegistry } from '../capabilities/index.ts';
import { createCompanyProfileCapability } from '../capabilities/manifests/company-profile.ts';
import { locateFact } from '../filings/facts.ts';
import { visibleFrom } from '../filings/validation.ts';
import { createUsage } from '../kernel/run-budget.ts';
import { CHECKPOINT_VERSION, type ResearchCheckpoint } from '../research/checkpoint.ts';
import { buildCapabilityInput } from '../research/planner.ts';
import { changedTerm } from '../research/probe.ts';
import { resolveResearchPlan } from '../research/request.ts';
import { ResearchRunner } from '../research/runner.ts';
import { LocalResearchSynthesizer } from '../research/synthesizer-local.ts';
import type { Decide } from '../retrieval/decisions.ts';
import { directAmount, rank } from '../retrieval/search.ts';
import { hash, type Sample } from './drill-data.ts';

export const budget = Object.freeze({ toolCalls: 1, modelCalls: 4, searchIterations: 3 });
export const baseline = 'two-probe-v1';
export const ranker = 'fts5-dice-v2';
export const cosineRanker = 'fts5-cosine-v2';
export const combinationBudget = Object.freeze({ toolCalls: 1, modelCalls: 6, searchIterations: 5 });
export const model = 'local-research-v1/' + ranker;
export const pairs = (q: string) => {
  const s = q.replace(/\s|[、，。]/g, '');
  return new Set(Array.from(s.slice(1), (_, i) => s.slice(i, i + 2)));
};

// Deterministic lexical reranking. No token, remote model or user profile is available to this runner.
export async function decide(query: string, texts: string[], cosine: boolean) {
  const left = pairs(query);
  return texts.map(text => {
    const right = pairs(text);
    const overlap = [...left].filter(pair => right.has(pair)).length;
    if (cosine) return overlap / Math.sqrt(Math.max(1, left.size * right.size));
    return 2 * overlap / Math.max(1, left.size + right.size);
  });
}

export async function executeSample(item: Sample, arm: TrialArm, recipe: MethodRecipe, scorer: string,
  observe?: (trace: import('@finagent/core').LabTrace) => void, components?: LabComponents,
  tune?: Decide): Promise<TrialAnswer> {
  const limits = components ? combinationBudget : budget;
  const decision = components?.tool ?? 'single';
  const cosine = components?.ranker === 'cosine';
  const rankerId = cosine ? cosineRanker : ranker;
  const lanes = (['A', 'B'] as const).filter(lane => !components || (lane === 'A' ? components.expansion : components.counter));
  const started = performance.now();
  const { symbol, question, file } = item;
  const at = visibleFrom(item.cutoff);
  const now = () => at;
  const calls: string[] = [];
  const registry = createCapabilityRegistry([createCompanyProfileCapability({
    async getStaticInfo(input) {
      calls.push(input);
      if (input !== symbol) throw Error('company');
      return { symbol, name: '演练样本', lotSize: 100, currency: 'CNY', exchange: symbol.endsWith('SH') ? 'SSE' : 'SZSE' };
    },
  })]);
  const routing = arm === 'candidate' ? matchMethod(recipe, question) : 'auto';
  const candidate = routing === 'match';
  const pin = candidate ? hash(recipe) : undefined;
  const identity = { provider: 'local', model: 'local-research-v1', config: hash(file) };
  // Fix the research clock to the sample date. No live capability or supplemental scope.
  const plan = resolveResearchPlan({
    version: 1, mode: 'standard', timeZone: 'Asia/Shanghai', symbol, question, strategyId: 'value',
    allowedSources: ['company'], model: 'local', options: { tools: ['company.profile'], decision, probe: true },
    filingRefs: [{ documentId: file.document.id, segmentId: file.segments[0].id }],
    permissions: { personalNotes: false, externalModel: false, portfolio: false },
    budget: { modelCalls: decision === 'multi' ? combinationBudget.modelCalls : budget.modelCalls, toolCalls: limits.toolCalls },
  }, registry, identity, at, undefined, false, pin);
  const id = randomUUID();
  const cp: ResearchCheckpoint = {
    version: CHECKPOINT_VERSION, materials: [], identity,
    plan: plan.capabilityIds.map(capabilityId => ({ capabilityId, available: !!registry.get(capabilityId),
      input: buildCapabilityInput(capabilityId, symbol) })),
    summary: { id, symbol, strategyId: plan.request.strategyId, startedAt: at, status: 'queued', locale: 'zh-CN',
      plan, plannedCapabilities: plan.capabilityIds, completedCapabilities: [], failedCapabilities: [], steps: [] },
    phase: 'fetching', outcomes: [], budget: { limits: { ...limits }, usage: createUsage() },
    retry: { attempts: {}, synthesisAttempts: 0 }, inFlight: [], events: [],
  };
  let ranks = 0;
  const runner = new ResearchRunner({
    registry, now, executor: new CapabilityExecutor({ now }), synthesizer: new LocalResearchSynthesizer(),
    replaySearch: { rankerId, lanes, fixtureRank: tune ? rank : undefined,
      decide: (q, rows, signal, context) => {
        ++ranks;
        return tune ? tune(q, rows, signal, context) : decide(q, rows, cosine);
      },
      omitProbes: arm === 'off' },
    readSources: async scope => {
      if (scope.id !== plan.id || scope.request.symbol !== file.document.symbol) throw Error('company');
      if (visibleFrom(file.document.published) > at) throw Error('future');
      return [file];
    },
  });
  const { report } = await runner.run({ symbol, runId: id, checkpoint: cp, locale: 'zh-CN', strategyId: plan.request.strategyId,
    authorizeMethod: pin ? async () => recipe.target : undefined });
  if (!report?.retrieval || !report.plan || report.runStatus !== 'completed' || report.verification?.blocked ||
    report.retrieval.decisions?.steps.some(s => !['judged', 'empty'].includes(s.state))) throw Error('runtime');
  const { probe, matches } = report.retrieval;
  const branches = probe?.branches ?? [];
  const refs = [...matches, ...branches.flatMap(b => b.accepted)];
  const amount = directAmount(question);
  const amendment = !amount ? refs.find(ref => changedTerm(file, ref)) : undefined;
  const number = amount && refs.map(ref => locateFact(file, ref)).find(source => {
    const fact = source?.numeric;
    return fact && amount.fields.includes(fact.field) && (!amount.yuan || fact.unit === '元') &&
      (!amount.annual || (fact.period.endsWith('-12-31') && fact.basis === 'ytd'));
  });
  const ref = number?.ref ?? amendment;
  const segment = file.segments.find(s => s.id === ref?.segmentId);
  const citation = segment && ref && { documentId: ref.documentId, segment: ref.segmentId, quote: segment.text,
    published: file.document.published };
  const verdict = number ? 'value' : amendment ? 'changed' : 'unknown';
  const finding = number?.numeric ? number.numeric.field + ' ' + number.numeric.value + ' ' + number.numeric.unit + '。'
    : amount ? '当前资料不足以核实所问金额。' : amendment ? segment!.text : '当前资料不足以确认变更或需求归因。';
  const charged = cp.budget.usage;
  if (charged.modelCalls !== ranks + 1 || charged.toolCalls !== calls.length ||
    charged.searchIterations !== report.retrieval.decisions?.steps.length) throw Error('budget');
  const answer: TrialAnswer = {
    runId: id, symbol: report.symbol, answer: finding + '\n' + report.summary, verdict, citation, plan: report.plan.id,
    method: report.plan.methodPin, strategy: report.strategyId ?? '', targets: branches.map(b => b.target),
    model: report.plan.model.model + '/' + rankerId, scorer, snapshot: report.plan.model.config, calls, ranks,
    latencyMs: performance.now() - started, cost: 0,
  };
  if (observe) {
    const steps = report.retrieval.decisions!.steps.map(({ lane, called, state, candidates, scores }) =>
      ({ lane, called, state, candidates, scores }));
    const successful = report.capabilityRuns.filter(r => r.status === 'success');
    observe({ ...answer, id: item.id, steps, verified: report.verification?.blocked === false &&
      report.verification.runId === id && report.verification.sources.some(s => s.version === file.version),
      ...(components && { execution: {
        trigger: arm === 'candidate' ? recipe.trigger : 'auto', target: arm === 'candidate' ? recipe.target : 'auto',
        verdict: routing, retrieval: report.plan.request.options!.decision!, gap: !!probe?.before.open.length,
        method: report.retrieval.method, modelCalls: charged.modelCalls, searchIterations: charged.searchIterations,
      } }),
      tool: successful.map(r => r.capabilityId).join(','),
      units: charged.toolCalls + charged.modelCalls + charged.searchIterations + 1 });
  }
  return answer;
}
