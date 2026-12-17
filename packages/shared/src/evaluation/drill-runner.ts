import { randomUUID } from 'node:crypto';
import { matchMethod, type MethodRecipe, type TrialAnswer, type TrialArm } from '@finagent/core';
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
import { hash, type Sample } from './drill-data.ts';

export const budget = Object.freeze({ toolCalls: 1, modelCalls: 4, searchIterations: 3 });
export const baseline = 'two-probe-v1';
const ranker = 'fts5-dice-v1';
export const model = 'local-research-v1/' + ranker;
const pairs = (q: string) => {
  const s = q.replace(/\s|[、，。]/g, '');
  return new Set(Array.from(s.slice(1), (_, i) => s.slice(i, i + 2)));
};

// Deterministic lexical reranking. No token, remote model or user profile is available to this runner.
async function decide(query: string, texts: string[]) {
  const left = pairs(query);
  return texts.map(text => {
    const right = pairs(text);
    const overlap = [...left].filter(pair => right.has(pair)).length;
    return 2 * overlap / Math.max(1, left.size + right.size);
  });
}

export async function executeSample(item: Sample, arm: TrialArm, recipe: MethodRecipe, scorer: string,
  observe?: (trace: import('@finagent/core').LabTrace) => void): Promise<TrialAnswer> {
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
  const candidate = arm === 'candidate' && matchMethod(recipe, question) === 'match';
  const pin = candidate ? hash(recipe) : undefined;
  const identity = { provider: 'local', model: 'local-research-v1', config: hash(file) };
  // Fix the research clock to the sample date. No live capability or supplemental scope.
  const plan = resolveResearchPlan({
    version: 1, mode: 'standard', timeZone: 'Asia/Shanghai', symbol, question, strategyId: 'value',
    allowedSources: ['company'], model: 'local', options: { tools: ['company.profile'], decision: 'single', probe: true },
    filingRefs: [{ documentId: file.document.id, segmentId: file.segments[0].id }],
    permissions: { personalNotes: false, externalModel: false, portfolio: false },
    budget: { modelCalls: budget.modelCalls, toolCalls: budget.toolCalls },
  }, registry, identity, at, undefined, false, pin);
  const id = randomUUID();
  const cp: ResearchCheckpoint = {
    version: CHECKPOINT_VERSION, materials: [], identity,
    plan: plan.capabilityIds.map(capabilityId => ({ capabilityId, available: !!registry.get(capabilityId),
      input: buildCapabilityInput(capabilityId, symbol) })),
    summary: { id, symbol, strategyId: plan.request.strategyId, startedAt: at, status: 'queued', locale: 'zh-CN',
      plan, plannedCapabilities: plan.capabilityIds, completedCapabilities: [], failedCapabilities: [], steps: [] },
    phase: 'fetching', outcomes: [], budget: { limits: { ...budget }, usage: createUsage() },
    retry: { attempts: {}, synthesisAttempts: 0 }, inFlight: [], events: [],
  };
  let ranks = 0;
  const runner = new ResearchRunner({
    registry, now, executor: new CapabilityExecutor({ now }), synthesizer: new LocalResearchSynthesizer(),
    replaySearch: { rankerId: ranker, decide: (q, rows) => { ++ranks; return decide(q, rows); }, omitProbes: arm === 'off' },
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
  const amendment = refs.find(ref => changedTerm(file, ref));
  const number = /营业收入|营收/.test(question) && /多少|数值/.test(question)
    ? refs.find(ref => locateFact(file, ref)?.numeric?.field === '营业收入') : undefined;
  const ref = number ?? amendment;
  const segment = file.segments.find(s => s.id === ref?.segmentId);
  const citation = segment && ref && { documentId: ref.documentId, segment: ref.segmentId, quote: segment.text,
    published: file.document.published };
  const verdict = number ? 'value' : amendment ? 'changed' : 'unknown';
  const finding = number ? '营业收入 ' + segment?.text + ' 元。' : amendment ? segment!.text : '当前资料不足以确认变更或需求归因。';
  const charged = cp.budget.usage;
  if (charged.modelCalls !== ranks + 1 || charged.toolCalls !== calls.length ||
    charged.searchIterations !== report.retrieval.decisions?.steps.length) throw Error('budget');
  const answer: TrialAnswer = {
    runId: id, symbol: report.symbol, answer: finding + '\n' + report.summary, verdict, citation, plan: report.plan.id,
    method: report.plan.methodPin, strategy: report.strategyId ?? '', targets: branches.map(b => b.target),
    model: report.plan.model.model + '/' + ranker, scorer, snapshot: report.plan.model.config, calls, ranks,
    latencyMs: performance.now() - started, cost: 0,
  };
  if (observe) {
    const steps = report.retrieval.decisions!.steps.map(({ lane, called, state, candidates, scores }) =>
      ({ lane, called, state, candidates, scores }));
    const successful = report.capabilityRuns.filter(r => r.status === 'success');
    observe({ ...answer, id: item.id, steps, verified: report.verification?.blocked === false &&
      report.verification.runId === id && report.verification.sources.some(s => s.version === file.version),
      tool: successful.map(r => r.capabilityId).join(','),
      units: charged.toolCalls + charged.modelCalls + charged.searchIterations + 1 });
  }
  return answer;
}
