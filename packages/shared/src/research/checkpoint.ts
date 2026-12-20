import { createHash, randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { ResearchExecutionIdentity, ResearchReport, ResearchRunSummary, ResearchSynthesis } from '@finagent/core';
import type { RunOutcome } from '../capabilities/executor.ts';
import { BUDGET_KEYS, type RunBudgetLimits, type RunBudgetUsage } from '../kernel/run-budget.ts';
import { createCodeError } from '../agent/errors.ts';
import { parseSynthesisJson } from './agent-synth.ts';
import { buildCapabilityInput, type PlannedCapability } from './planner.ts';
import { eventTypes, stepError, traceCodes } from './session.ts';

export const CHECKPOINT_VERSION = 3;

export function materialDigests(outcomes: RunOutcome[]) {
  return outcomes.filter(o => o.record.status === 'success').map(o => ({
    runId: o.record.id,
    digest: createHash('sha256').update(JSON.stringify(o.result)).digest('hex'),
  }));
}
export const SETTLED_RESEARCH_STATUSES = new Set(['completed', 'partial', 'failed', 'cancelled']);

/** The checkpoint is authoritative; runs.json is only its UI projection. */
export interface ResearchCheckpoint {
  version: 1 | 2 | 3;
  pauseRequested?: boolean;
  /** No further access to tools, configured models or notes after a refusal. */
  localOnly?: boolean;
  extraToolCalls?: number;
  retriedFrom?: string;
  materials?: ResearchReport['materials'];
  summary: ResearchRunSummary;
  identity: ResearchExecutionIdentity;
  plan: Array<PlannedCapability & { input: unknown }>;
  outcomes: RunOutcome[];
  decisions?: import('@finagent/core').DecisionLedger;
  synthesis?: ResearchSynthesis;
  report?: ResearchReport;
  phase: 'fetching' | 'synthesizing' | 'publishing';
  budget: { limits: RunBudgetLimits; usage: RunBudgetUsage };
  retry: { attempts: Record<string, number>; synthesisAttempts: number };
  /** Persisted before dispatch. Never reissue an uncertain call on resume. */
  inFlight: string[];
  events: Array<{
    runId: string;
    spanId: string;
    parentRunId: string;
    type: typeof eventTypes[number];
    code?: typeof traceCodes[number];
    at: number;
    stepId?: string;
    agentRunId?: string;
    sessionId?: string;
  }>;
}

const number = Type.Number({ minimum: 0 });
const strings = Type.Array(Type.String());
const provenance = Type.Object({
  provider: Type.String(), fetchedAt: number, stale: Type.Boolean(),
});
const usage = Type.Object(Object.fromEntries(BUDGET_KEYS.map((key) => [key, number])));
const code = Type.Union(traceCodes.map(item => Type.Literal(item)));
const schema = Type.Object({
  version: Type.Union([Type.Literal(1), Type.Literal(2), Type.Literal(CHECKPOINT_VERSION)]),
  pauseRequested: Type.Optional(Type.Boolean()),
  localOnly: Type.Optional(Type.Boolean()),
  extraToolCalls: Type.Optional(Type.Integer({ minimum: 1, maximum: 16 })),
  retriedFrom: Type.Optional(Type.String({ pattern: '^[a-zA-Z0-9_-]+$' })),
  summary: Type.Object({
    id: Type.String({ pattern: '^[a-zA-Z0-9_-]+$' }),
    symbol: Type.String({ minLength: 1 }),
    status: Type.Union(['queued', 'fetching', 'synthesizing', 'interrupted', 'recovering',
      'paused', 'waiting_approval', 'completed', 'partial', 'failed', 'cancelled'].map((s) => Type.Literal(s))),
    revision: Type.Optional(Type.Integer({ minimum: 0 })),
    supplements: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 500 }), { maxItems: 5 })),
    approval: Type.Optional(Type.Object({
      kind: Type.Union(['budget', 'permissions', 'uncertain'].map(k => Type.Literal(k))),
      extraToolCalls: Type.Optional(Type.Integer({ minimum: 1, maximum: 16 })),
      stepIds: Type.Optional(strings),
      model: Type.Optional(Type.Literal(true)),
    }, { additionalProperties: false })),
    steps: Type.Optional(Type.Array(Type.Object({
      id: Type.String({ pattern: '^step-[a-f0-9-]{36}$' }), capabilityId: Type.String(), branch: Type.String(),
      round: Type.Integer({ minimum: 1 }), startedAt: number, finishedAt: Type.Optional(number),
      runId: Type.Optional(Type.String()), error: Type.Optional(code),
      status: Type.Union(['running', 'success', 'failed', 'unavailable', 'cancelled', 'unknown'].map(s => Type.Literal(s))),
    }, { additionalProperties: false }))),
    startedAt: number,
    finishedAt: Type.Optional(number), reportId: Type.Optional(Type.String()),
    strategyId: Type.Optional(Type.String()), locale: Type.Optional(Type.Union([Type.Literal('en-US'), Type.Literal('zh-CN')])),
    recoveryCount: Type.Optional(Type.Integer({ minimum: 0 })), recoverable: Type.Optional(Type.Boolean()),
    cancelled: Type.Optional(Type.Boolean()), error: Type.Optional(Type.String()),
    plannedCapabilities: strings, completedCapabilities: strings, failedCapabilities: strings,
  }),
  identity: Type.Object({ provider: Type.String(), model: Type.String(), config: Type.String() }),
  plan: Type.Array(Type.Object({ capabilityId: Type.String(), available: Type.Boolean(), input: Type.Unknown() })),
  outcomes: Type.Array(Type.Object({
    record: Type.Object({
      id: Type.String(), capabilityId: Type.String(), startedAt: number, finishedAt: number,
      durationMs: number,
      status: Type.Union(['success', 'failed', 'unavailable', 'cancelled'].map((s) => Type.Literal(s))),
    }),
    result: Type.Optional(Type.Object({ data: Type.Unknown(), provenance })),
  })),
  phase: Type.Union(['fetching', 'synthesizing', 'publishing'].map((s) => Type.Literal(s))),
  decisions: Type.Optional(Type.Object({
    snapshot: Type.String({ pattern: '^[a-f0-9]{64}$' }),
    steps: Type.Array(Type.Object({
      lane: Type.Union(['initial', 'A', 'B'].map(s => Type.Literal(s))), round: Type.Integer({ minimum: 1, maximum: 3 }),
      state: Type.Union(['pending', 'judged', 'disabled', 'failed', 'empty', 'interrupted'].map(s => Type.Literal(s))),
      called: Type.Boolean(), elapsedMs: number, candidates: Type.String({ pattern: '^[a-f0-9]{64}$' }),
      scores: Type.Optional(Type.Array(Type.Number({ minimum: 0, maximum: 1 }), { minItems: 1, maxItems: 6 })),
    }, { additionalProperties: false }), { minItems: 1, maxItems: 5 }),
  }, { additionalProperties: false })),
  budget: Type.Object({ limits: Type.Record(Type.String(), number), usage }),
  retry: Type.Object({
    attempts: Type.Record(Type.String(), Type.Integer({ minimum: 0 })),
    synthesisAttempts: Type.Integer({ minimum: 0 }),
  }),
  inFlight: strings,
  events: Type.Array(Type.Object({
    runId: Type.String(), spanId: Type.String(), parentRunId: Type.String(),
    type: Type.Union(eventTypes.map((s) => Type.Literal(s))),
    code: Type.Optional(code),
    stepId: Type.Optional(Type.String()),
    at: number,
  })),
});

export function checkpointError(message: string): Error {
  return createCodeError('RESEARCH_CHECKPOINT_INVALID', message);
}

/** Only upgrade when the recorded outcomes and uncertain calls account for
 * every previous charge. Never invent missing historical round data. */
export function upgradeAttempts(cp: ResearchCheckpoint) {
  if (cp.version !== 2) return;
  const steps = cp.summary.steps ??= [];
  for (const { record } of cp.outcomes) {
    if (steps.some(s => s.runId === record.id)) continue;
    const { capabilityId, status, startedAt, finishedAt, id } = record;
    steps.push({ id: 'step-' + randomUUID(), branch: capabilityId.split('.')[0], capabilityId,
      round: cp.retry.attempts[capabilityId], runId: id, status, startedAt, finishedAt, error: stepError(record) });
  }
  if (steps.length !== cp.budget.usage.toolCalls) {
    throw checkpointError('Incomplete historical attempt record. Original checkpoint preserved.');
  }
  cp.version = CHECKPOINT_VERSION;
}

export function validateCheckpoint(value: unknown, runId: string, counterOnlyPin?: string): ResearchCheckpoint {
  if (!value || typeof value !== 'object' || !('version' in value) ||
      (value.version !== 1 && value.version !== 2 && value.version !== CHECKPOINT_VERSION)) {
    throw checkpointError('Unsupported research checkpoint version. Original file preserved.');
  }
  if (!Value.Check(schema, value)) throw checkpointError('Invalid research checkpoint schema. Original file preserved.');
  const cp = value as ResearchCheckpoint;
  const ids = cp.plan.map((p) => p.capabilityId);
  const resultIds = cp.outcomes.map((o) => o.record.capabilityId);
  if (cp.summary.id !== runId || new Set(ids).size !== ids.length ||
      JSON.stringify(ids) !== JSON.stringify(cp.summary.plannedCapabilities) ||
      new Set(resultIds).size !== resultIds.length ||
      resultIds.some((id) => !ids.includes(id)) ||
      cp.outcomes.some((o) => o.record.status === 'success' && !o.result) ||
      cp.inFlight.some((id) => !ids.includes(id)) ||
      new Set(cp.inFlight).size !== cp.inFlight.length ||
      Object.keys(cp.retry.attempts).some((id) => !ids.includes(id)) ||
      Object.keys(cp.budget.limits).some((key) => !BUDGET_KEYS.includes(key as typeof BUDGET_KEYS[number])) ||
      cp.events.some((e) => e.runId !== runId || e.parentRunId !== runId)) {
    throw checkpointError('Checkpoint identity, plan or evidence is inconsistent.');
  }
  const plan = cp.summary.plan;
  const decisions = cp.decisions?.steps ?? [];
  const mode = plan?.request.options?.decision;
  const initial = decisions.filter(d => d.lane === 'initial').length;
  const extra = decisions.length - initial;
  // Only the isolated host may pin a B-only replay. No saved flag can change
  // the default A-then-B history of an ordinary research repository.
  const counterOnly = !!counterOnlyPin && plan?.methodPin === counterOnlyPin;
  const lanes = counterOnly ? ['B'] : ['A','B'];
  if (initial > (mode === 'multi' ? 3 : mode ? 1 : 0) ||
      (extra && (!initial || !plan?.request.options?.probe || extra > lanes.length)) ||
      decisions.length > Math.min(cp.budget.usage.searchIterations, cp.budget.limits.searchIterations ?? Infinity) ||
      decisions.some((d, i) => d.lane !== (i < initial ? 'initial' : lanes[i-initial]) ||
        d.round !== (i < initial ? i + 1 : 1) || (d.state === 'judged') !== !!d.scores ||
        d.called !== !['disabled', 'empty'].includes(d.state) ||
        ((d.lane === 'initial' ? d.state !== 'judged' : d.state === 'pending') && i < decisions.length - 1))) {
    throw checkpointError('Invalid local filing decision history.');
  }
  const steps = cp.summary.steps ?? [];
  if ((cp.summary.status === 'waiting_approval') !== !!cp.summary.approval ||
      (cp.summary.approval?.kind === 'budget' && (!cp.summary.approval.extraToolCalls || cp.extraToolCalls)) ||
      (cp.summary.approval?.model && cp.summary.approval.kind !== 'uncertain') ||
      (cp.extraToolCalls && (cp.version !== 3 || cp.extraToolCalls > ids.length ||
        cp.events.filter(e => e.type === 'approved' && e.code === 'BUDGET').length !== 1)) ||
      (cp.retriedFrom && (cp.version !== 3 || !cp.events.some(e => e.type === 'retry'))) ||
      new Set(steps.map(s => s.id)).size !== steps.length ||
      new Set(steps.map(s => s.capabilityId + ':' + s.round)).size !== steps.length ||
      steps.some(s => !ids.includes(s.capabilityId) || s.branch !== s.capabilityId.split('.')[0] ||
        s.round > (cp.retry.attempts[s.capabilityId] ?? 0) ||
        (s.status === 'running' && !cp.inFlight.includes(s.capabilityId))) ||
      (cp.version === 3 && (steps.length !== cp.budget.usage.toolCalls ||
        cp.inFlight.some(id => !steps.some(s => s.capabilityId === id &&
          s.round === cp.retry.attempts[id] && (s.status === 'running' || s.status === 'unknown'))) ||
        cp.outcomes.some(o => !steps.some(s => s.runId === o.record.id && s.capabilityId === o.record.capabilityId &&
          s.status === o.record.status) && !cp.retriedFrom)))) {
    throw checkpointError('Checkpoint attempt history or approval is inconsistent.');
  }
  if ((cp.version >= 2) !== !!plan ||
      (plan && (JSON.stringify(cp.materials) !== JSON.stringify(materialDigests(cp.outcomes)) ||
        (cp.report && JSON.stringify(cp.report.materials) !== JSON.stringify(cp.materials))))) {
    throw checkpointError('Checkpoint request or material digests are inconsistent.');
  }
  if (plan && (
    plan.version !== 1 || plan.request?.version !== 1 || plan.request.symbol !== cp.summary.symbol ||
    plan.request.strategyId !== cp.summary.strategyId || JSON.stringify(plan.model) !== JSON.stringify(cp.identity) ||
    JSON.stringify(plan.capabilityIds) !== JSON.stringify(ids) ||
    cp.plan.some(p => JSON.stringify(p.input) !== JSON.stringify(buildCapabilityInput(p.capabilityId, cp.summary.symbol))) ||
    cp.budget.limits.toolCalls !== plan.request.budget.toolCalls + (cp.extraToolCalls ?? 0) ||
    cp.budget.limits.modelCalls !== plan.request.budget.modelCalls ||
    (plan.request.options?.maxMinutes !== undefined &&
      cp.budget.limits.wallClockMs !== plan.request.options.maxMinutes * 60_000) ||
    cp.budget.usage.toolCalls > cp.budget.limits.toolCalls || cp.budget.usage.modelCalls > plan.request.budget.modelCalls ||
    cp.budget.usage.toolCalls !== Object.values(cp.retry.attempts).reduce((a, b) => a + b, 0) ||
    cp.budget.usage.modelCalls !== cp.retry.synthesisAttempts + decisions.filter(d => d.called).length
  )) throw checkpointError('Saved request, model, budget or tool input is inconsistent.');
  if (cp.report && JSON.stringify(cp.report.plan) !== JSON.stringify(plan)) {
    throw checkpointError('Report does not belong to the saved request.');
  }
  if (cp.report?.followUpTools && (!plan?.request.options?.followUp ||
      JSON.stringify(cp.report.followUpTools) !== JSON.stringify(ids.filter(id =>
        !cp.outcomes.some(o => o.record.capabilityId === id && o.record.status === 'success'))))) {
    throw checkpointError('Follow-up tools must match the unfulfilled part of the plan.');
  }
  if (cp.synthesis) {
    parseSynthesisJson(JSON.stringify(cp.synthesis));
    const keys = cp.synthesis.sections.map((s) => s.key);
    if (new Set(keys).size !== keys.length || keys.length !== ids.length || keys.some((id) => !ids.includes(id))) {
      throw checkpointError('Synthesis sections do not match the saved plan.');
    }
  }
  if (cp.phase === 'publishing' && (!cp.report || !cp.synthesis)) {
    throw checkpointError('Publishing checkpoint is missing its report or synthesis.');
  }
  if (cp.report) {
    const r = cp.report;
    parseSynthesisJson(JSON.stringify(r));
    if (r.id !== 'report-' + runId || r.symbol !== cp.summary.symbol ||
        !Number.isFinite(r.generatedAt) || !['completed', 'partial', 'failed'].includes(r.runStatus) ||
        r.sections.length !== ids.length || r.sections.some((s) => !ids.includes(s.key)) ||
        !Array.isArray(r.capabilityRuns) || r.capabilityRuns.length !== ids.length ||
        new Set(r.capabilityRuns.map((c) => c.capabilityId)).size !== ids.length ||
        r.capabilityRuns.some((c) => !ids.includes(c.capabilityId)) ||
        new Set(r.sections.map((s) => s.key)).size !== r.sections.length ||
        r.sections.some((s) => !Array.isArray(s.evidence) || s.evidence.length > 1 || s.evidence.some((e) =>
          e.capabilityId !== s.key ||
          !cp.outcomes.some((o) => o.record.id === e.runId && o.record.capabilityId === e.capabilityId && o.record.status === 'success')))) {
      throw checkpointError('Checkpoint report has inconsistent evidence.');
    }
  }
  return cp;
}

export function encodeCheckpoint(cp: ResearchCheckpoint, counterOnlyPin?: string): string {
  validateCheckpoint(cp, cp.summary.id, counterOnlyPin);
  const payload = JSON.stringify(cp);
  return JSON.stringify({ checksum: createHash('sha256').update(payload).digest('hex'), payload });
}

export function decodeCheckpoint(text: string, runId: string, counterOnlyPin?: string): ResearchCheckpoint {
  try {
    const envelope = JSON.parse(text);
    if (typeof envelope.payload !== 'string' ||
        createHash('sha256').update(envelope.payload).digest('hex') !== envelope.checksum) {
      throw checkpointError('Checkpoint checksum mismatch. Original file preserved.');
    }
    return validateCheckpoint(JSON.parse(envelope.payload), runId, counterOnlyPin);
  } catch (error) {
    if (error instanceof Error && 'code' in error) throw error;
    throw checkpointError('Unreadable research checkpoint. Original file preserved.');
  }
}
