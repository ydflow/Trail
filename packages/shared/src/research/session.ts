import { randomUUID } from 'node:crypto';
import type { ResearchRunCommand, ResearchRunSummary } from '@finagent/core';
import type { RunOutcome } from '../capabilities/executor.ts';
import { createCodeError } from '../agent/errors.ts';
import type { ResearchCheckpoint } from './checkpoint.ts';

export const eventTypes = [
  'started', 'dispatch', 'step', 'synthesis', 'published', 'interrupted', 'recovery', 'pause_requested',
  'paused', 'supplement', 'approval_requested', 'approved', 'declined', 'unknown', 'retry', 'cancelled',
] as const;
export const traceCodes = [
  'BUDGET', 'PERMISSIONS', 'UNCERTAIN', 'CANCELLED', 'SOURCE_UNAVAILABLE', 'RETRIEVAL_FAILED',
  'RESEARCH_DEMO_EXCLUDED', 'AS_OF_UNVERIFIED', 'AS_OF_SYMBOL_MISMATCH', 'AS_OF_UNSUPPORTED',
  'AS_OF_UNKNOWN_TIME', 'AS_OF_FUTURE', 'SOURCE_TIMEOUT', 'IDENTITY_CHANGED', 'MODEL_UNAVAILABLE',
] as const;
type TraceCode = typeof traceCodes[number];
type Approval = NonNullable<ResearchRunSummary['approval']>;

export function invalidControl(): never {
  throw createCodeError('RESEARCH_CONTROL_INVALID', 'This command does not apply to the current research task.');
}

export function parseControl(command: ResearchRunCommand): ResearchRunCommand {
  if (!command || typeof command !== 'object' || Object.getPrototypeOf(command) !== Object.prototype) invalidControl();
  if (command.action === 'supplement') {
    if (Object.keys(command).length !== 2 || typeof command.text !== 'string' || !command.text.trim() ||
        command.text.length > 500) invalidControl();
    return { action: 'supplement', text: command.text.trim() };
  }
  if (Object.keys(command).length !== 1 || !['pause', 'approve', 'decline', 'retry'].includes(command.action)) invalidControl();
  return { action: command.action };
}

export function recordEvent(cp: ResearchCheckpoint, type: typeof eventTypes[number], at: number,
  code?: TraceCode, stepId?: string) {
  const runId = cp.summary.id;
  cp.events.push({ runId, parentRunId: runId, spanId: randomUUID(), type, at,
    ...(code && { code }), ...(stepId && { stepId }) });
}

export function project(cp: ResearchCheckpoint) {
  const { usage, limits } = cp.budget;
  const ids = new Set(cp.summary.steps?.map(step => step.id));
  cp.summary.usage = { toolCalls: usage.toolCalls, modelCalls: usage.modelCalls, wallClockMs: usage.wallClockMs };
  cp.summary.limits = { toolCalls: limits.toolCalls, modelCalls: limits.modelCalls, wallClockMs: limits.wallClockMs };
  cp.summary.events = cp.events.map(({ type, at, stepId, code }) => ({
    type, at, ...(stepId && ids.has(stepId) && { stepId }), ...(code && { code }),
  }));
}

export function stepError(record: RunOutcome['record']): TraceCode | undefined {
  if (record.status === 'success') return undefined;
  if (record.status === 'cancelled') return 'CANCELLED';
  if (traceCodes.includes(record.error as TraceCode)) return record.error as TraceCode;
  if (/timeout|timed out/i.test(record.error ?? '')) return 'SOURCE_TIMEOUT';
  if (/permission|denied|unauthorized|forbidden/i.test(record.error ?? '')) return 'PERMISSIONS';
  return record.status === 'unavailable' ? 'SOURCE_UNAVAILABLE' : 'RETRIEVAL_FAILED';
}

export function retryable(o: RunOutcome) {
  // Retrying the same record cannot make an unverified timestamp or demo eligible.
  const error = stepError(o.record);
  return error === 'RETRIEVAL_FAILED' || error === 'SOURCE_UNAVAILABLE' || error === 'SOURCE_TIMEOUT';
}

export function dispatch(cp: ResearchCheckpoint, id: string, at: number) {
  const stepId = 'step-' + randomUUID();
  (cp.summary.steps ??= []).push({ id: stepId, capabilityId: id, branch: id.split('.')[0],
    round: cp.retry.attempts[id], status: 'running', startedAt: at });
  recordEvent(cp, 'dispatch', at, undefined, stepId);
}

export function settleStep(cp: ResearchCheckpoint, result: RunOutcome, at: number) {
  const { capabilityId, status, id } = result.record;
  const step = cp.summary.steps?.find(s => s.capabilityId === capabilityId && s.status === 'running');
  if (!step) invalidControl();
  const error = stepError(result.record);
  Object.assign(step, { status, finishedAt: at, runId: id, ...(error && { error }) });
  recordEvent(cp, 'step', at, error, step.id);
}

export function markUnknown(cp: ResearchCheckpoint, at: number) {
  for (const id of cp.inFlight) {
    // Pre-v3 checkpoints track the capability but have no independent attempt id.
    if (!cp.summary.steps?.some(s => s.capabilityId === id && s.round === cp.retry.attempts[id])) {
      dispatch(cp, id, cp.summary.startedAt);
    }
    const step = cp.summary.steps!.find(s => s.capabilityId === id && s.status === 'running');
    if (!step) continue;
    Object.assign(step, { status: 'unknown', error: 'UNCERTAIN', finishedAt: at });
    recordEvent(cp, 'unknown', at, 'UNCERTAIN', step.id);
  }
}

export function closeRunningSteps(cp: ResearchCheckpoint, at: number) {
  for (const step of cp.summary.steps ?? []) {
    if (step.status !== 'running') continue;
    Object.assign(step, { status: 'cancelled', finishedAt: at, error: 'CANCELLED' });
    recordEvent(cp, 'step', at, 'CANCELLED', step.id);
  }
  cp.inFlight = [];
}

export function requestApproval(cp: ResearchCheckpoint, approval: Approval, at: number) {
  cp.summary = { ...cp.summary, status: 'waiting_approval', approval, recoverable: true };
  recordEvent(cp, 'approval_requested', at, approval.kind.toUpperCase() as TraceCode);
}

export function appendSupplement(cp: ResearchCheckpoint, text: string, at: number) {
  if (!cp.summary.plan || (cp.summary.supplements?.length ?? 0) >= 5) invalidControl();
  (cp.summary.supplements ??= []).push(text);
  recordEvent(cp, 'supplement', at);
}

/** A shortfall may be approved once. Never raise a host ceiling. */
export function needBudget(cp: ResearchCheckpoint, keys: string[], at: number) {
  const extra = cp.budget.usage.toolCalls + keys.length - (cp.budget.limits.toolCalls ?? Infinity);
  if (extra <= 0) return false;
  if (!cp.summary.plan) {
    throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Research budget exhausted: toolCalls');
  }
  if (cp.extraToolCalls) {
    // An interrupted repeat can itself be uncertain. Preserve the earlier
    // results instead of silently creating a second budget extension.
    cp.localOnly = true;
    recordEvent(cp, 'interrupted', at, 'BUDGET');
    return false;
  }
  const stepIds = cp.summary.steps?.filter(s => keys.includes(s.capabilityId) &&
    s.round === cp.retry.attempts[s.capabilityId]).map(s => s.id);
  requestApproval(cp, { kind: 'budget', extraToolCalls: extra, stepIds }, at);
  return true;
}
