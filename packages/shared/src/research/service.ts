import { randomUUID } from 'node:crypto';
import type {
  EffectiveResearchPlan, CapabilityRegistry, ResearchExecutionIdentity, ResearchReport, ResearchReportVersion, ResearchRunSummary,
  ResearchRequestV1, ResearchRole, ResearchRunCommand, ResearchSynthesizer, StrategyId, SupportedLocale,
} from '@finagent/core';
import { i18nCurrentLocale } from '@finagent/i18n';
import { redact } from '../diagnostics/redact.ts';
import { createCodeError } from '../agent/errors.ts';
import { createUsage, resolveBudget, type ResolveBudgetInput } from '../kernel/run-budget.ts';
import { configuredRoles, parseRequest, resolveResearchPlan, verifyPublicScope } from './request.ts';
import { isStrategyId } from '../strategies/presets.ts';
import { buildCapabilityInput, planForStrategy } from './planner.ts';
import { CHECKPOINT_VERSION, materialDigests, SETTLED_RESEARCH_STATUSES, upgradeAttempts, type ResearchCheckpoint } from './checkpoint.ts';
import {
  appendSupplement, closeRunningSteps, invalidControl, markUnknown, parseControl, project, recordEvent, requestApproval, retryable,
} from './session.ts';
import { ResearchReportRepository } from './repository.ts';
import { reviewStored, searchStored, type ReadSources } from './verification.ts';
import { ResearchRunner, type ResearchRunResult } from './runner.ts';

export interface ResearchServiceOptions {
  /** Trusted offline host only. Never read from a renderer request or persisted plan. */
  replaySearch?: import('./filing-search.ts').ReplaySearch;
  methods?: Pick<import('./methods.ts').MethodLibrary, 'resolve'>;
  readSources?: ReadSources;
  registry: CapabilityRegistry;
  assertFilings?: (plan: EffectiveResearchPlan) => Promise<void>;
  synthesizer: ResearchSynthesizer;
  repository: ResearchReportRepository;
  now?: () => number;
  /** Best-effort projection of visible progress, never the private checkpoint. */
  onProgress?: (summary: ResearchRunSummary) => Promise<void> | void;
  /** Must be idempotent by report id; replayed after a publication crash. */
  onReport?: (report: ResearchReport) => Promise<void> | void;
  /** Observability runs after durable publication and cannot fail the research run. */
  onRunComplete?: (result: ResearchRunResult) => Promise<void> | void;
  /** Hash of the current public data routing settings. Does not load a model. */
  getSourceConfig?: () => Promise<string>;
  /** A cloud scorer must be resolved again before every dispatch. */
  getDecision?: (route?: import('@finagent/core').DecisionRoute) => Promise<import('../retrieval/decisions.ts').Decide | null>;
  getRoleModel?: () => Promise<ResearchExecutionIdentity | undefined>;
  runRole?: (role: ResearchRole, identity: ResearchExecutionIdentity, prompt: string, signal?: AbortSignal) => Promise<string>;
  readNotes?: (symbol: string) => Promise<string[]>;
  /** Trusted host confirmation. Persisted permissions alone never grant access. */
  confirmAccess?: (plan: EffectiveResearchPlan) => Promise<boolean>;
  getIdentity?: () => Promise<ResearchExecutionIdentity>;
  budgets?: ResolveBudgetInput;
}

interface ActiveRun {
  runId: string;
  cp: ResearchCheckpoint;
  pause?: (supplement?: string) => Promise<void>;
  controller: AbortController;
  publishing?: boolean;
  done?: Promise<void>;
}

interface PlanGrant {
  id?: string;
  expires: number;
  consumed: boolean;
}

function sensitive(request: ResearchRequestV1) {
  return request.permissions.personalNotes || request.permissions.externalModel || !!request.options?.decisionRoute;
}

function accessNarrowed(current: EffectiveResearchPlan, next: ResearchRequestV1) {
  const { request } = current;
  const tools = next.options?.tools;
  return request.options?.decisionRoute?.revision !== next.options?.decisionRoute?.revision ||
    (request.permissions.personalNotes && !next.permissions.personalNotes) ||
    (request.options?.probe && !next.options?.probe) ||
    (!!request.options?.decision && (request.options.decision !== next.options?.decision ||
      request.filingRefs?.some(ref => !next.filingRefs?.some(nextRef => nextRef.documentId === ref.documentId)))) ||
    configuredRoles(request).some(role => next.options?.roles?.[role] !== 'configured') ||
    request.allowedSources.some(source => !next.allowedSources.includes(source)) ||
    (tools && current.capabilityIds.some(key => !tools.includes(key))) ||
    (request.mode !== 'quick' && next.mode === 'quick') || request.strategyId !== next.strategyId;
}

/** A non-cooperative provider must not keep the runner alive beyond cancellation. */
async function interruptible<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([work(), cancelled]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

/** The renderer and telemetry may disconnect or stall after a durable write. */
function notify<T>(listener: ((snapshot: T) => Promise<void> | void) | undefined, snapshot: T): void {
  if (!listener) return;
  try {
    void Promise.resolve(listener(structuredClone(snapshot))).catch(() => undefined);
  } catch {
    // Observers never own the run, its publication or its retry slot.
  }
}

/** Main-process owner of durable research runs. Renderer state is a projection. */
export class ResearchService {
  private readonly runner: ResearchRunner;
  private readonly now: () => number;
  private readonly active = new Map<string, ActiveRun>();
  private worker?: ActiveRun;
  /** Never serialized. A persisted plan or a renderer digest is not consent. */
  private readonly grants = new Map<string, PlanGrant>();
  private readonly memory = new Map<string, ResearchRunSummary>();
  private readonly ready: Promise<void>;
  private commands: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: ResearchServiceOptions) {
    this.now = options.now ?? Date.now;
    this.runner = new ResearchRunner(options);
    // All public methods await reconciliation: it cannot race with start().
    this.ready = this.reconcile();
    void this.ready.catch(() => undefined);
  }

  hasActiveRuns() { return this.active.size > 0; }

  private command<T>(work: () => Promise<T>): Promise<T> {
    const result = this.commands.then(async () => { await this.ready; return work(); });
    this.commands = result.catch(() => undefined);
    return result;
  }

  private async identity(): Promise<ResearchExecutionIdentity> {
    return this.options.getIdentity?.() ?? { provider: 'injected', model: 'injected', config: 'v1' };
  }

  private async localIdentity(): Promise<ResearchExecutionIdentity> {
    return { provider: 'local', model: 'local-research-v1', config: await this.options.getSourceConfig?.() ?? 'v1' };
  }

  private async verifyFilings(plan: EffectiveResearchPlan) {
    if (!plan.request.filingRefs?.length) return;
    if (!this.options.assertFilings) throw createCodeError('FILING_DENIED', 'Local filings unavailable.');
    await this.options.assertFilings(plan);
  }

  private async authorizeMethod(plan: EffectiveResearchPlan) {
    const current = await this.options.methods?.resolve(plan.request);
    if (!current || current.pin !== plan.methodPin) {
      throw createCodeError('RESEARCH_PLAN_CHANGED', 'Review method access and start a new plan.');
    }
    return current.target;
  }

  private async resolve(request: ResearchRequestV1) {
    let roleModel: ResearchExecutionIdentity | undefined;
    if (request.options && this.options.runRole) {
      try { roleModel = await this.options.getRoleModel?.(); }
      catch { /* The local plan is still usable. Explicit configured roles fail below. */ }
    }
    if (request.options?.decisionRoute && !await this.options.getDecision?.(request.options.decisionRoute)) {
      throw createCodeError('RESEARCH_MODEL_UNAVAILABLE', 'Review decision model settings.');
    }
    const method = await this.options.methods?.resolve(request);
    const plan = resolveResearchPlan(request, this.options.registry, await this.localIdentity(), this.now(),
      roleModel, !!this.options.readNotes, method?.pin);
    this.limits(plan);
    if (request.filingRefs) await this.verifyFilings(plan);
    return { plan, roleModel };
  }

  async preview(input: unknown): Promise<EffectiveResearchPlan> {
    // Invalidate a pending approval even if the edit fails to validate. An
    // earlier asynchronous preview must not re-enable a revoked permission.
    const symbol = input && typeof input === 'object' && 'symbol' in input && typeof input.symbol === 'string'
      ? input.symbol.trim().toUpperCase() : '';
    const active = this.active.get(symbol);
    if (!active) this.grants.delete(symbol);
    const current = active && this.memory.get(active.runId)?.plan;
    const revocable = active && !active.publishing && current && (sensitive(current.request) || current.request.options?.decision);
    let request: ResearchRequestV1;
    try {
      request = parseRequest(input);
    } catch (error) {
      if (revocable) active.controller.abort();
      throw error;
    }
    if (revocable && accessNarrowed(current, request)) active.controller.abort();
    const grant: PlanGrant = { expires: this.now() + 300_000, consumed: false };
    if (sensitive(request) && !active) this.grants.set(symbol, grant);
    const { plan } = await this.resolve(request);
    if (this.grants.get(symbol) === grant) grant.id = plan.id;
    return plan;
  }

  private limits(plan?: EffectiveResearchPlan) {
    const limits = resolveBudget(this.options.budgets ?? {}).limits;
    if (!plan) return limits;
    const { toolCalls, modelCalls } = plan.request.budget;
    const maxMinutes = plan.request.options?.maxMinutes;
    const wallClockMs = maxMinutes === undefined ? limits.wallClockMs : maxMinutes * 60_000;
    if (toolCalls > (limits.toolCalls ?? Infinity) || modelCalls > (limits.modelCalls ?? Infinity) ||
        (wallClockMs !== undefined && wallClockMs > (limits.wallClockMs ?? Infinity))) {
      throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Request exceeds the research budget.');
    }
    return { ...limits, toolCalls, modelCalls, ...(wallClockMs !== undefined && { wallClockMs }) };
  }

  private async confirm(input: unknown, planId: string) {
    const request = parseRequest(input);
    const grant = this.grants.get(request.symbol);
    const { plan } = await this.resolve(request);
    if (plan.id !== planId) {
      throw createCodeError('RESEARCH_PLAN_CHANGED', 'Research configuration changed. Review the plan again.');
    }
    if (sensitive(request)) {
      const valid = () => grant && grant === this.grants.get(request.symbol) && this.now() < grant.expires;
      if (!grant || !valid() || grant.id !== planId || grant.consumed) {
        throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Review the permissions again before continuing.');
      }
      grant.consumed = true;
      let approved = false;
      try { approved = await this.options.confirmAccess?.(structuredClone(plan)) === true; }
      catch { /* A closed or unavailable native confirmation denies the request. */ }
      if (!approved || !valid()) {
        throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Access was declined or the confirmation expired.');
      }
      const confirmed = await this.resolve(request);
      if (!valid() || confirmed.plan.id !== plan.id) {
        throw createCodeError('RESEARCH_PLAN_CHANGED', 'Research configuration changed during confirmation.');
      }
    }
    return plan;
  }

  startRequest(input: unknown, planId: string, locale?: SupportedLocale) {
    const snapshot = structuredClone(input);
    return this.command(async () => {
      const plan = await this.confirm(snapshot, planId);
      return this.startNew(plan.request.symbol, plan.request.strategyId, locale, plan);
    });
  }

  start(symbol: string, strategyId?: StrategyId, locale?: SupportedLocale): Promise<ResearchRunSummary> {
    return this.command(() => this.startNew(symbol, strategyId, locale));
  }

  private async startNew(symbol: string, strategyId?: StrategyId, locale?: SupportedLocale, effective?: EffectiveResearchPlan,
    previous?: ResearchCheckpoint): Promise<ResearchRunSummary> {
    const key = symbol.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,6}\.(US|HK|SG|SH|SZ|HAS)$/.test(key)) {
      throw createCodeError('RESEARCH_SYMBOL_INVALID', 'Research requires a valid market symbol.');
    }
    if (strategyId !== undefined && !isStrategyId(strategyId)) {
      throw createCodeError('RESEARCH_STRATEGY_INVALID', 'Unknown research strategy.');
    }
    this.assertInactive(key);
    const steps = effective
      ? effective.capabilityIds.map(capabilityId => ({ capabilityId, available: !!this.options.registry.get(capabilityId) }))
      : planForStrategy(strategyId, this.options.registry);
    const plan = steps.map((p) => ({ ...p, input: buildCapabilityInput(p.capabilityId, key) }));
    const summary: ResearchRunSummary = {
      id: 'research-' + randomUUID(), symbol: key, status: 'queued', startedAt: this.now(),
      ...(effective ? { plan: effective, steps: [] } : {}),
      plannedCapabilities: plan.map((p) => p.capabilityId),
      completedCapabilities: [], failedCapabilities: [],
      strategyId, locale: locale ?? i18nCurrentLocale(), recoveryCount: 0,
    };
    const cp: ResearchCheckpoint = {
      ...(effective ? { version: CHECKPOINT_VERSION, materials: [] } : { version: 1 as const }),
      summary, plan, outcomes: [], phase: 'fetching',
      identity: effective?.model ?? await this.identity(),
      budget: { limits: this.limits(effective), usage: createUsage() },
      retry: { attempts: {}, synthesisAttempts: 0 }, inFlight: [],
      events: [{ runId: summary.id, parentRunId: summary.id, spanId: randomUUID(), type: 'started', at: this.now() }],
    };
    if (previous) {
      cp.retriedFrom = previous.summary.id;
      cp.outcomes = previous.outcomes.filter(o => !retryable(o));
      cp.materials = materialDigests(cp.outcomes);
      cp.summary.completedCapabilities = cp.outcomes.filter(o => o.record.status === 'success').map(o => o.record.capabilityId);
      cp.summary.supplements = previous.summary.supplements;
      recordEvent(cp, 'retry', this.now());
    }
    await this.persist(cp);
    this.launch(cp);
    return structuredClone(summary);
  }

  resume(runId: string): Promise<ResearchRunSummary> {
    return this.command(async () => {
      const summary = await this.getRun(runId);
      if (!summary) throw createCodeError('RESEARCH_RUN_NOT_FOUND', 'Research run not found.');
      if (this.active.get(summary.symbol)?.runId === runId || SETTLED_RESEARCH_STATUSES.has(summary.status)) return summary;
      this.assertInactive(summary.symbol, runId);
      const cp = await this.options.repository.getCheckpoint(runId);
      if (!cp) throw createCodeError('RESEARCH_CHECKPOINT_MISSING', 'This legacy run has no checkpoint. Restart or discard it.');
      if (cp.summary.approval) return summary;
      return this.continueRun(cp);
    });
  }

  private async continueRun(cp: ResearchCheckpoint, approved?: 'permissions' | 'uncertain' | 'budget') {
    const saved = cp.summary.plan;
    const now = this.now();
    if (saved) {
      verifyPublicScope(saved, this.options.registry, now);
      if (saved.methodPin) await this.authorizeMethod(saved);
      if (saved.request.filingRefs) await this.verifyFilings(saved);
    } else {
      const { strategyId, symbol } = cp.summary;
      if (!/^[A-Z0-9]{1,6}\.(US|HK|SG|SH|SZ|HAS)$/.test(symbol) ||
          (strategyId !== undefined && !isStrategyId(strategyId))) invalidControl();
      const canonical = planForStrategy(strategyId, this.options.registry);
      if (canonical.length !== cp.plan.length || cp.plan.some(({ capabilityId, available, input }, index) => {
        const cap = this.options.registry.get(capabilityId);
        return canonical[index].capabilityId !== capabilityId ||
          JSON.stringify(input) !== JSON.stringify(buildCapabilityInput(capabilityId, symbol)) ||
          ((available || cp.outcomes.some(o => o.record.capabilityId === capabilityId)) &&
            (!cap || cap.auth !== 'public' || cap.riskLevel !== 'read'));
      })) throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Review the legacy inputs and start a new plan.');
    }
    if (saved && !cp.localOnly && cp.inFlight.length &&
        JSON.stringify(await this.localIdentity()) !== JSON.stringify(cp.identity)) {
      throw createCodeError('RESEARCH_IDENTITY_CHANGED', 'Public source configuration changed before recovery.');
    }
    const legacyModel = !saved && cp.retry.synthesisAttempts > 0 &&
      (cp.events.some(e => e.agentRunId) || !['injected', 'local'].includes(cp.identity.provider));
    const remote = saved?.request.permissions.externalModel && cp.retry.synthesisAttempts > (cp.version === 2 ? 0 : 1);
    if (!cp.localOnly && !cp.synthesis && (legacyModel || remote)) {
      requestApproval(cp, { kind: 'uncertain', model: true }, now);
      await this.persist(cp);
      return structuredClone(cp.summary);
    }
    if (!cp.localOnly && cp.inFlight.length) {
      markUnknown(cp, now);
      requestApproval(cp, { kind: 'uncertain',
        stepIds: cp.summary.steps?.filter(s => s.status === 'unknown').map(s => s.id) }, now);
      await this.persist(cp);
      return structuredClone(cp.summary);
    }
    if (saved && !cp.localOnly) {
      if (sensitive(saved.request) && approved !== 'permissions') {
        requestApproval(cp, { kind: 'permissions' }, now);
        await this.persist(cp);
        return structuredClone(cp.summary);
      }
      if (approved === 'permissions') await this.preview(saved.request);
      const plan = await this.confirm(saved.request, saved.id);
      const limits = this.limits(plan);
      if (cp.extraToolCalls) limits.toolCalls! += cp.extraToolCalls;
      const ceiling = resolveBudget(this.options.budgets ?? {}).limits.toolCalls ?? Infinity;
      if (JSON.stringify({ ...plan, availableModel: undefined }) !== JSON.stringify({ ...saved, availableModel: undefined }) ||
          JSON.stringify(limits) !== JSON.stringify(cp.budget.limits) || limits.toolCalls! > ceiling ||
          cp.plan.some(step => step.available !== !!this.options.registry.get(step.capabilityId))) {
        throw createCodeError('RESEARCH_PLAN_CHANGED', 'Saved research plan or permissions changed.');
      }
    } else if (!saved && !cp.localOnly && JSON.stringify(await this.identity()) !== JSON.stringify(cp.identity)) {
      throw createCodeError('RESEARCH_IDENTITY_CHANGED', 'Provider/model/config changed. Restore the original configuration or restart.');
    }
    delete cp.pauseRequested;
    cp.summary = { ...cp.summary, status: 'recovering', error: undefined, finishedAt: undefined,
      recoverable: false, recoveryCount: (cp.summary.recoveryCount ?? 0) + 1 };
    recordEvent(cp, 'recovery', this.now());
    await this.persist(cp);
    const recovering = structuredClone(cp.summary);
    this.launch(cp);
    return recovering;
  }

  async control(runId: string, command: ResearchRunCommand): Promise<ResearchRunSummary> {
    const input = parseControl(command);
    const revision = this.memory.get(runId)?.revision;
    return this.command(async () => {
      const summary = await this.getRun(runId);
      if (!summary) throw createCodeError('RESEARCH_RUN_NOT_FOUND', 'Research run not found.');
      const active = this.active.get(summary.symbol);
      if (active && active.runId !== runId) invalidControl();
      if (active && active.done) {
        if (input.action !== 'pause' && input.action !== 'supplement') invalidControl();
        if (!active.pause || active.publishing) invalidControl();
        await active.pause(input.action === 'supplement' ? input.text : undefined);
        await active.done;
        return (await this.getRun(runId))!;
      }
      const cp = active?.cp ?? await this.options.repository.getCheckpoint(runId);
      if (!cp) throw createCodeError('RESEARCH_CHECKPOINT_MISSING', 'No durable checkpoint for this task.');
      const saved = cp.summary.plan;
      if (input.action === 'pause' || input.action === 'supplement') {
        if (!active && summary.status !== 'paused') invalidControl();
        if (input.action === 'supplement') appendSupplement(cp, input.text, this.now());
        if (active) {
          this.active.delete(summary.symbol);
          this.grants.delete(summary.symbol);
          cp.summary.status = 'paused';
          cp.summary.recoverable = true;
          recordEvent(cp, 'paused', this.now());
        }
        await this.persist(cp);
        return structuredClone(cp.summary);
      }
      if (active) invalidControl();
      this.assertInactive(summary.symbol, runId);
      if (input.action === 'retry') {
        if (!saved || !cp.summary.retryable || cp.retriedFrom ||
            !['partial', 'failed'].includes(cp.summary.status) || !cp.outcomes.some(retryable)) invalidControl();
        const plan = await this.confirmRerun(saved);
        return this.startNew(summary.symbol, summary.strategyId, summary.locale, plan, cp);
      }
      const approval = cp.summary.approval;
      if (cp.summary.status !== 'waiting_approval' || !approval ||
          (revision !== undefined && revision !== cp.summary.revision)) invalidControl();
      const { kind } = approval;
      const code = kind === 'budget' ? 'BUDGET' : kind === 'permissions' ? 'PERMISSIONS' : 'UNCERTAIN';
      delete cp.summary.approval;
      if (input.action === 'decline') {
        this.grants.delete(summary.symbol);
        cp.localOnly = true;
        cp.inFlight = [];
        recordEvent(cp, 'declined', this.now(), code);
        return this.continueRun(cp);
      }
      if (approval.model) invalidControl();
      if (kind === 'budget') {
        const extra = approval.extraToolCalls;
        if (!saved || !extra || cp.extraToolCalls || extra > cp.plan.length) invalidControl();
        const missing = cp.plan.filter(p => p.available && !cp.outcomes.some(o => o.record.capabilityId === p.capabilityId));
        const retries = saved.request.options?.followUp && !cp.retriedFrom
          ? cp.outcomes.filter(o => retryable(o) && cp.retry.attempts[o.record.capabilityId] === 1).length : 0;
        if (cp.budget.usage.toolCalls + (missing.length || retries) !== saved.request.budget.toolCalls + extra) invalidControl();
        const limit = saved.request.budget.toolCalls + extra;
        const ceiling = resolveBudget(this.options.budgets ?? {}).limits.toolCalls ?? Infinity;
        if (limit > ceiling) throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Host budget ceiling reached.');
        upgradeAttempts(cp);
        cp.extraToolCalls = extra;
        cp.budget.limits.toolCalls = limit;
      } else if (kind === 'uncertain') {
        // A retry always receives a new step id. Keep the unknown attempt and
        // its cost, and leave all known successes untouched.
        cp.outcomes = cp.outcomes.filter(o => o.record.status === 'success' || !cp.inFlight.includes(o.record.capabilityId));
        cp.inFlight = [];
      }
      recordEvent(cp, 'approved', this.now(), code);
      return this.continueRun(cp, kind);
    });
  }

  private async confirmRerun(saved: EffectiveResearchPlan) {
    // Grants are single-use. Recheck the saved plan ID and ask for consent
    // again before replacing the old task or spending any new budget.
    if (sensitive(saved.request)) await this.preview(saved.request);
    return this.confirm(saved.request, saved.id);
  }

  restart(runId: string): Promise<ResearchRunSummary> {
    return this.command(async () => {
      const summary = await this.getRun(runId);
      if (!summary) throw createCodeError('RESEARCH_RUN_NOT_FOUND', 'Research run not found.');
      this.assertInactive(summary.symbol, runId);
      const plan = summary.plan && await this.confirmRerun(summary.plan);
      await this.discardRun(runId);
      return this.startNew(plan?.request.symbol ?? summary.symbol, plan?.request.strategyId ?? summary.strategyId, summary.locale, plan);
    });
  }

  discard(runId: string): Promise<void> {
    return this.command(() => this.discardRun(runId));
  }

  private async discardRun(runId: string): Promise<void> {
    const summary = await this.getRun(runId);
    if (!summary) throw createCodeError('RESEARCH_RUN_NOT_FOUND', 'Research run not found.');
    this.assertInactive(summary.symbol, runId);
    if (summary.status === 'completed' || summary.status === 'partial') {
      throw createCodeError('RESEARCH_RUN_FINISHED', 'Completed reports cannot be discarded as interrupted runs.');
    }
    const cancelled: ResearchRunSummary = { ...summary, status: 'cancelled', approval: undefined,
      cancelled: true, recoverable: false, finishedAt: this.now() };
    let cp: ResearchCheckpoint | undefined;
    try { cp = await this.options.repository.getCheckpoint(runId); } catch { /* Preserve corrupt original. */ }
    if (cp) {
      cp.summary = cancelled;
      recordEvent(cp, 'cancelled', this.now());
      await this.persist(cp);
    }
    else { await this.options.repository.saveRunSummary(cancelled); this.updateProgress(cancelled); }
  }

  async cancel(runId: string): Promise<void> {
    await this.ready;
    const active = [...this.active.values()].find((run) => run.runId === runId);
    if (!active) {
      const summary = this.memory.get(runId);
      if (summary && ['paused', 'waiting_approval', 'interrupted'].includes(summary.status)) return this.discard(runId);
      throw createCodeError('RESEARCH_RUN_NOT_FOUND', 'No active research run.');
    }
    if (active.publishing) throw createCodeError('RESEARCH_RUN_FINISHED', 'Report publication has already started.');
    if (!active.done) {
      this.active.delete(active.cp.summary.symbol);
      this.grants.delete(active.cp.summary.symbol);
      return this.discard(runId);
    }
    active.controller.abort();
    // Only the worker can commit cancellation. Re-saving an earlier snapshot
    // here races its last capability result and can undo already accounted work.
    await active.done;
  }

  async getRun(runId: string): Promise<ResearchRunSummary | undefined> {
    await this.ready;
    return structuredClone(this.memory.get(runId) ?? await this.options.repository.getRunSummary(runId));
  }

  async listRuns(): Promise<ResearchRunSummary[]> {
    await this.ready;
    return structuredClone([...this.memory.values()].reverse().sort((a, b) => b.startedAt - a.startedAt));
  }

  async searchReport(input: unknown) {
    await this.ready;
    return searchStored(this.options.repository, this.options.readSources, input);
  }

  // Also called inside plan resolution. A queued checkReport here would wait on itself.
  async methodSource(reportId: string) {
    const report = await this.options.repository.getReport(reportId);
    if (!report?.plan || !report.verification || report.verification.blocked) return;
    await this.verifyFilings(report.plan);
    const checks = await reviewStored(this.options.repository, this.options.readSources,
      { action: 'read', reportId }, this.now);
    return checks.blocked ? undefined : report;
  }

  checkReport(input: unknown) {
    return this.command(() => reviewStored(this.options.repository, this.options.readSources, input, this.now));
  }

  async assertFinal(report: ResearchReport) {
    if (!report.verification) return;
    const checks = await this.checkReport({ action: 'read', reportId: report.id });
    if (report.verification.blocked || checks.blocked) {
      throw createCodeError('REPORT_BLOCKED', 'Recheck the evidence before using this report.');
    }
    return checks;
  }

  async getReport(reportId: string): Promise<ResearchReport | undefined> {
    await this.ready;
    return this.options.repository.getReport(reportId);
  }

  async listReports(symbol?: string): Promise<ResearchReport[]> {
    await this.ready;
    return this.options.repository.listBySymbol(symbol?.trim().toUpperCase());
  }

  async listReportVersions(symbol?: string): Promise<ResearchReportVersion[]> {
    await this.ready;
    const summaries = await this.options.repository.listSummaries(symbol?.trim().toUpperCase());
    // Do not expose a verdict or evidence before the body has been checked.
    return summaries.map(({ id, symbol, generatedAt }) => ({ id, symbol, generatedAt }));
  }

  private assertInactive(symbol: string, except?: string): void {
    if (this.active.has(symbol) || [...this.memory.values()].some(run => run.id !== except && run.symbol === symbol &&
        (run.status === 'paused' || run.status === 'waiting_approval'))) {
      throw createCodeError('RESEARCH_RUN_ACTIVE', 'A research run for this symbol is already active.');
    }
  }

  private async persist(cp: ResearchCheckpoint): Promise<void> {
    if (this.active.get(cp.summary.symbol)?.controller.signal.aborted) {
      closeRunningSteps(cp, this.now());
      cp.summary = { ...cp.summary, status: 'cancelled', approval: undefined, cancelled: true, recoverable: false, finishedAt: this.now() };
      recordEvent(cp, 'cancelled', this.now());
    }
    cp.summary.revision = (this.memory.get(cp.summary.id)?.revision ?? 0) + 1;
    project(cp);
    await this.options.repository.saveCheckpoint(cp);
    await this.options.repository.saveRunSummary(cp.summary);
    this.updateProgress(cp.summary);
  }

  private updateProgress(summary: ResearchRunSummary): void {
    const previous = this.memory.get(summary.id);
    this.memory.set(summary.id, structuredClone(summary));
    // Budget and execution metadata can change without any new UI progress.
    if ((!summary.plan || previous?.events?.length === summary.events?.length) && previous?.status === summary.status &&
        previous.decisionProgress?.rounds === summary.decisionProgress?.rounds &&
        previous.decisionProgress?.active === summary.decisionProgress?.active &&
        previous.completedCapabilities.length === summary.completedCapabilities.length &&
        previous.failedCapabilities.length === summary.failedCapabilities.length) return;
    notify(this.options.onProgress, summary);
  }

  private launch(cp: ResearchCheckpoint): void {
    const active: ActiveRun = { cp, runId: cp.summary.id, controller: new AbortController() };
    this.active.set(cp.summary.symbol, active);
    this.pump();
  }

  /** One foreground task at a time. The runner parallelizes its independent public reads. */
  private pump(): void {
    if (this.worker) return;
    const active = this.active.values().next().value;
    if (!active) return;
    this.worker = active;
    const { cp } = active;
    active.done = this.execute(cp, active).finally(() => {
      this.active.delete(cp.summary.symbol);
      if (this.grants.get(cp.summary.symbol)?.consumed) this.grants.delete(cp.summary.symbol);
      this.worker = undefined;
      this.pump();
    });
    void active.done.catch(() => undefined);
  }

  private async execute(cp: ResearchCheckpoint, active: ActiveRun): Promise<void> {
    const plan = cp.summary.plan;
    const limit = cp.budget.limits.wallClockMs;
    const began = this.now();
    const spent = cp.budget.usage.wallClockMs;
    const elapsed = () => spent + Math.max(0, this.now() - began);
    const deadline = plan && limit !== undefined ? began + limit - spent : Infinity;
    const timeout = new AbortController();
    const signal = AbortSignal.any([active.controller.signal, timeout.signal]);
    const exhausted = () => createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Research budget exhausted: wallClockMs');
    const checkTime = () => {
      if (timeout.signal.aborted || this.now() >= deadline) throw exhausted();
    };
    const timer = Number.isFinite(deadline)
      ? setTimeout(() => timeout.abort(exhausted()), Math.max(0, deadline - this.now())) : undefined;
    try {
      checkTime();
      if (plan) verifyPublicScope(plan, this.options.registry, this.now());
      if (plan?.methodPin) await this.authorizeMethod(plan);
      if (plan?.request.filingRefs) await this.verifyFilings(plan);
      const verifyGrant = () => {
        checkTime();
        signal.throwIfAborted();
        const grant = this.grants.get(cp.summary.symbol);
        if (!plan || !grant?.consumed || grant.id !== plan.id) {
          throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Access was revoked.');
        }
      };
      if (plan && sensitive(plan.request) && !cp.localOnly) {
        if (this.now() >= (this.grants.get(plan.request.symbol)?.expires ?? 0)) {
          requestApproval(cp, { kind: 'permissions' }, this.now());
          await this.persist(cp);
          return;
        }
        verifyGrant();
      }
      const verifyIdentity = async () => {
        checkTime();
        if (cp.localOnly) return;
        const identity = await interruptible(signal, () => plan ? this.localIdentity() : this.identity());
        checkTime();
        if (JSON.stringify(identity) !== JSON.stringify(cp.identity)) {
          throw createCodeError('RESEARCH_IDENTITY_CHANGED', 'Provider/model/config changed while fetching. Restore it before resuming.');
        }
      };
      const route = plan?.request.options?.decisionRoute;
      const result = await this.runner.run({
        decide: route ? async (...args) => {
          verifyGrant();
          const score = await this.options.getDecision?.(route);
          verifyGrant();
          if (!score) throw createCodeError('RESEARCH_PLAN_CHANGED', 'Decision service changed.');
          return score(...args);
        } : plan?.request.options?.decision ? await this.options.getDecision?.() : undefined,
        runId: cp.summary.id, symbol: cp.summary.symbol, strategyId: cp.summary.strategyId,
        locale: cp.summary.locale, signal, checkpoint: cp,
        elapsedMs: elapsed,
        registerPause: pause => { active.pause = pause; },
        access: {
          runRole: async (role, prompt) => {
            verifyGrant();
            if (!plan?.request.permissions.externalModel || plan.request.options?.roles?.[role] !== 'configured' ||
                !this.options.runRole) throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Role not authorized.');
            const { plan: current, roleModel } = await interruptible(signal, () => this.resolve(plan.request));
            if (!roleModel || current.id !== plan.id) {
              throw createCodeError('RESEARCH_PLAN_CHANGED', 'Configured model or route changed.');
            }
            verifyGrant();
            try {
              return await interruptible(signal, () => this.options.runRole!(role, roleModel, prompt, signal));
            } catch {
              signal.throwIfAborted();
              throw createCodeError('RESEARCH_MODEL_UNAVAILABLE', 'Configured model unavailable.');
            }
          },
          readNotes: async () => {
            verifyGrant();
            if (!plan?.request.permissions.personalNotes || plan.cutoffMs !== undefined || !this.options.readNotes) {
              throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Note access denied.');
            }
            try {
              return await interruptible(signal, () => this.options.readNotes!(cp.summary.symbol));
            } catch {
              signal.throwIfAborted();
              throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Local notes unavailable.');
            }
          },
        },
        onCheckpoint: async (snapshot) => {
          checkTime();
          if (!signal.aborted) await this.persist(snapshot);
        },
        authorizeMethod: plan?.methodPin ? () => this.authorizeMethod(plan) : undefined,
        beforeSynthesis: verifyIdentity,
        verifySource: verifyIdentity,
      });
      if (result.report && plan?.methodPin) await this.authorizeMethod(plan);
      checkTime();
      clearTimeout(timer);
      if (result.report && !active.controller.signal.aborted) {
        // Once publication starts, the report must not be labelled cancelled.
        active.publishing = true;
        await this.options.repository.saveReport(result.report);
        if (!cp.localOnly && !result.report.verification?.blocked) await this.options.onReport?.(result.report);
        cp.summary = { ...cp.summary, status: result.report.runStatus,
          reportId: result.report.id, finishedAt: this.now(), recoverable: false };
        cp.events.push({ runId: cp.summary.id, parentRunId: cp.summary.id, spanId: randomUUID(), type: 'published', at: this.now() });
      } else {
        cp.summary = result.summary;
      }
      cp.budget.usage.wallClockMs = elapsed();
      await this.persist(cp);
      // Versioned requests never use generic telemetry or agent publication.
      if (!cp.summary.plan && !cp.localOnly && SETTLED_RESEARCH_STATUSES.has(cp.summary.status)) notify(this.options.onRunComplete, {
        summary: cp.summary,
        report: cp.summary.reportId ? result.report : undefined,
      });
    } catch (error) {
      // Reload the last committed checkpoint, not uncommitted worker memory.
      try {
        const saved = await this.options.repository.getCheckpoint(cp.summary.id);
        if (!saved) throw error;
        const expired = timeout.signal.aborted || this.now() >= deadline;
        if (expired) closeRunningSteps(saved, this.now());
        else if (!active.controller.signal.aborted) markUnknown(saved, this.now());
        saved.budget.usage.wallClockMs = Math.max(elapsed(), expired ? limit ?? 0 : 0);
        saved.summary = { ...saved.summary, status: expired ? 'failed' : 'interrupted', recoverable: !expired,
          ...(expired && { finishedAt: this.now() }),
          error: expired ? exhausted().message : redact(error instanceof Error ? error.message : String(error)) };
        await this.persist(saved);
      } catch (storageError) {
        // A disk outage must not leave the renderer polling a dead worker forever.
        // Do not claim this diagnostic was persisted; startup reads the last good file.
        const previous = this.memory.get(cp.summary.id) ?? cp.summary;
        this.updateProgress({ ...previous, status: 'failed', recoverable: false,
          error: 'Recovery state could not be saved: ' + redact(storageError instanceof Error ? storageError.message : String(storageError)) });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private async reconcile(): Promise<void> {
    const repository = this.options.repository;
    let summaries: ResearchRunSummary[] = [];
    try {
      const loaded = await repository.listRunSummaries();
      if (Array.isArray(loaded)) summaries = loaded.filter((s) => s && typeof s.id === 'string' &&
        typeof s.symbol === 'string' && typeof s.status === 'string' && Number.isFinite(s.startedAt) &&
        Array.isArray(s.plannedCapabilities) && Array.isArray(s.completedCapabilities) && Array.isArray(s.failedCapabilities));
    }
    catch { /* Independently discoverable checkpoints remain authoritative. */ }
    for (const summary of summaries) this.memory.set(summary.id, summary);
    for (const runId of await repository.listCheckpointIds()) {
      try {
        const cp = await repository.getCheckpoint(runId);
        if (!cp) continue;
        // The durable payload can also repair a missing report/index projection.
        if (SETTLED_RESEARCH_STATUSES.has(cp.summary.status) && cp.report && cp.summary.reportId) {
          await repository.saveReport(cp.report);
        }
        this.memory.set(runId, cp.summary);
        if (!SETTLED_RESEARCH_STATUSES.has(cp.summary.status) &&
            cp.summary.status !== 'paused' && cp.summary.status !== 'waiting_approval') {
          markUnknown(cp, this.now());
          cp.summary = { ...cp.summary, status: 'interrupted', recoverable: true };
          cp.events.push({ runId, parentRunId: runId, spanId: randomUUID(), type: 'interrupted', at: this.now() });
          cp.summary.revision = (cp.summary.revision ?? 0) + 1;
          project(cp);
          await repository.saveCheckpoint(cp);
          this.memory.set(runId, cp.summary);
        }
      } catch (error) {
        const old = this.memory.get(runId);
        if (old?.status === 'cancelled') continue;
        this.memory.set(runId, {
          id: runId, symbol: old?.symbol ?? 'Unknown', startedAt: old?.startedAt ?? this.now(),
          ...old, status: 'failed', recoverable: false,
          plannedCapabilities: old?.plannedCapabilities ?? [], completedCapabilities: old?.completedCapabilities ?? [],
          failedCapabilities: old?.failedCapabilities ?? [],
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    for (const summary of this.memory.values()) {
      if (!SETTLED_RESEARCH_STATUSES.has(summary.status) && summary.status !== 'interrupted' &&
          summary.status !== 'paused' && summary.status !== 'waiting_approval') {
        summary.status = 'interrupted';
        summary.recoverable = false;
        summary.error = 'Legacy run has no durable checkpoint. Restart or discard it.';
      }
    }
    await repository.replaceRunSummaries([...this.memory.values()]);
  }
}
