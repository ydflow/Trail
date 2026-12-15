import type { ResearchReport, ResearchRunStep, ResearchRunSummary } from '@finagent/core';
import { semanticCapabilityLabelKey } from '../../lib/agentPresentation';

export type TraceSource = ResearchReport | ResearchRunSummary;
export const filters = ['all', 'success', 'failed', 'blocked', 'recovery'] as const;
export type Filter = typeof filters[number];
export const eventLabels: Record<string, string> = {
  started: 'Started', interrupted: 'Interrupted', recovery: 'Recovery', synthesis: 'Synthesis', published: 'Published',
  paused: 'Paused', resumed: 'Resumed', approval_requested: 'Approval', approved: 'Approved', declined: 'Declined',
  cancelled: 'Cancelled', supplement: 'Supplement', retry: 'Retry', unknown: 'Unknown', budget: 'Budget',
  permissions: 'Permissions', failed: 'Failed', followup: 'Followup', queued: 'Queued', revoked: 'Revoked',
  pause_requested: 'PauseRequested', dispatch: 'Started', step: 'Other',
};
export const recoveryEvents = new Set(['interrupted', 'recovery', 'paused', 'resumed', 'approval_requested',
  'approved', 'declined', 'retry', 'unknown', 'revoked']);
const statuses = new Set(['running', 'success', 'failed', 'unavailable', 'cancelled', 'unknown']);
const reasons = new Set([
  'AS_OF_FUTURE', 'AS_OF_UNKNOWN_TIME', 'AS_OF_SYMBOL_MISMATCH', 'AS_OF_UNSUPPORTED', 'AS_OF_UNVERIFIED',
  'RESEARCH_PERMISSION_DENIED', 'RESEARCH_DEMO_EXCLUDED', 'RESEARCH_MODEL_UNAVAILABLE', 'RESEARCH_PLAN_CHANGED',
  'RESEARCH_BUDGET_EXHAUSTED', 'RESEARCH_SOURCE_UNAVAILABLE', 'RESEARCH_IDENTITY_CHANGED', 'RESEARCH_CAPABILITY_UNSAFE',
  'CANCELLED', 'SOURCE_UNAVAILABLE', 'SOURCE_TIMEOUT', 'RETRIEVAL_FAILED', 'IDENTITY_CHANGED', 'MODEL_UNAVAILABLE',
  'RESEARCH_CALL_UNCERTAIN', 'TIMEOUT', 'UNAVAILABLE', 'TOOL_FAILED', 'BUDGET', 'PERMISSIONS', 'UNCERTAIN',
]);
export const safeCode = (value?: string) => value && reasons.has(value) ? value : undefined;
const number = (value?: number) => value != null && Number.isFinite(value) && value >= 0 ? value : undefined;
const capability = (key: string) => typeof key === 'string' && semanticCapabilityLabelKey(key)?.startsWith?.('research.capabilities.')
  ? key : 'other';
export const isBlocked = (step: ResearchRunStep) => !!step.error && (
  step.error.startsWith('AS_OF_') || ['PERMISSIONS', 'RESEARCH_PERMISSION_DENIED', 'RESEARCH_DEMO_EXCLUDED',
    'RESEARCH_CAPABILITY_UNSAFE', 'RESEARCH_PLAN_CHANGED', 'RESEARCH_BUDGET_EXHAUSTED'].includes(step.error));
export const stepStatus = (step: ResearchRunStep) => isBlocked(step) ? 'blocked' : step.status;

export function filteredSteps(steps: ResearchRunStep[], filter: Filter, followUp: boolean) {
  return steps.filter(step => {
    if (followUp && step.round < 2) return false;
    switch (filter) {
      case 'success': return step.status === 'success';
      case 'failed': return ['failed', 'unavailable', 'unknown'].includes(step.status);
      case 'blocked': return isBlocked(step);
      case 'recovery': return step.round > 1 || step.status === 'unknown';
      default: return true;
    }
  });
}

// Count half-open intervals. A step ending exactly when another starts is not parallel.
export function peakConcurrency(steps: ResearchRunStep[], now: number) {
  const edges = steps.flatMap(step => {
    const end = step.finishedAt ?? (step.status === 'running' ? now : step.startedAt);
    if (!(end > step.startedAt)) return [];
    return [{ at: step.startedAt, change: 1 }, { at: end, change: -1 }];
  }).sort((a, b) => a.at - b.at || a.change - b.change);
  let current = 0;
  return edges.reduce((peak, edge) => Math.max(peak, current += edge.change), 0);
}

export function projectTrace(source: TraceSource, now: number) {
  const report = 'capabilityRuns' in source ? source : undefined;
  const summary = 'startedAt' in source ? source : undefined;
  const legacy = !source.steps;
  const stopped = summary && ['cancelled', 'interrupted', 'failed'].includes(summary.status);
  const steps: ResearchRunStep[] = source.steps?.map(step => {
    if (!stopped || step.status !== 'running') return step;
    return summary.status === 'cancelled' ? { ...step, status: 'cancelled' as const }
      : { ...step, status: 'unknown' as const, error: 'UNCERTAIN' };
  }) ?? report?.capabilityRuns.map((item, index) => ({
    id: 'legacy-' + index, runId: item.runId, capabilityId: item.capabilityId, round: 1,
    branch: item.capabilityId.split('.')[0], status: item.status, error: item.error, startedAt: 0,
  })) ?? [];
  const events = source.events ?? [];
  const last = events[events.length - 1]?.at;
  const idle = stopped || summary?.status === 'paused' || summary?.status === 'waiting_approval';
  const end = summary?.finishedAt ?? report?.generatedAt ?? (idle && last ? last : now);
  const start = Math.min(end, summary?.startedAt ?? end, ...events.map(e => e.at),
    ...(legacy ? [] : steps.map(s => s.startedAt)));
  const { budget, options } = source.plan?.request ?? {};
  return {
    steps, events, start, end, legacy, report, summary, plan: source.plan, status: summary?.status ?? report?.runStatus,
    limits: {
      toolCalls: number(source.limits?.toolCalls ?? budget?.toolCalls),
      modelCalls: number(source.limits?.modelCalls ?? budget?.modelCalls),
      wallClockMs: number(source.limits?.wallClockMs ?? (options?.maxMinutes && options.maxMinutes * 60_000)),
    },
    usage: {
      toolCalls: number(source.usage?.toolCalls), modelCalls: number(source.usage?.modelCalls),
      wallClockMs: number(summary?.usage?.wallClockMs ?? report?.activeMs),
    },
  };
}

// New allowlisted objects only. Never export raw run IDs, arguments, user text,
// model responses, errors, provider settings, symbols, wall dates or note content.
export function publicLog(trace: ReturnType<typeof projectTrace>) {
  const ordinal = new Map(trace.steps.map((step, i) => [step.id, i + 1]));
  return {
    version: 1, usage: trace.usage, limits: trace.limits,
    decisions: trace.report?.retrieval?.decisions?.steps.map(step => ({
      lane: step.lane === 'A' || step.lane === 'B' ? step.lane : 'initial',
      round: number(step.round), durationMs: number(step.elapsedMs), called: step.called === true,
      state: ['judged', 'empty', 'disabled', 'interrupted', 'failed'].includes(step.state) ? step.state : 'unknown',
    })),
    steps: trace.steps.map((step, i) => ({
      id: i + 1, capabilityId: capability(step.capabilityId),
      branch: ['market', 'company', 'research', 'report'].includes(step.branch) ? step.branch : 'other',
      round: number(step.round), status: statuses.has(step.status) ? step.status : 'unknown',
      startedMs: trace.legacy ? undefined : number(step.startedAt - trace.start),
      durationMs: step.status === 'unknown' || step.finishedAt === undefined ? undefined : number(step.finishedAt - step.startedAt),
      uncertainAfterMs: step.status === 'unknown' && step.finishedAt !== undefined
        ? number(step.finishedAt - step.startedAt) : undefined,
      error: safeCode(step.error),
    })),
    events: trace.events.map(event => ({
      type: Object.hasOwn(eventLabels, event.type) ? event.type : 'other',
      atMs: number(event.at - trace.start), stepId: event.stepId ? ordinal.get(event.stepId) : undefined,
      code: safeCode(event.code),
    })),
  };
}
