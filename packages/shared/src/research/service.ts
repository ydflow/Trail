import { randomUUID } from 'node:crypto';
import type {
  EffectiveResearchPlan, CapabilityRegistry, ResearchExecutionIdentity, ResearchReport, ResearchReportVersion, ResearchRunSummary,
  ResearchRequestV1, ResearchRole, ResearchSynthesizer, StrategyId, SupportedLocale,
} from '@finagent/core';
import { i18nCurrentLocale } from '@finagent/i18n';
import { redact } from '../diagnostics/redact.ts';
import { createCodeError } from '../agent/errors.ts';
import { createUsage, resolveBudget, type ResolveBudgetInput } from '../kernel/run-budget.ts';
import { configuredRoles, parseRequest, resolveResearchPlan } from './request.ts';
import { isStrategyId } from '../strategies/presets.ts';
import { buildCapabilityInput, planForStrategy } from './planner.ts';
import { CHECKPOINT_VERSION, SETTLED_RESEARCH_STATUSES, type ResearchCheckpoint } from './checkpoint.ts';
import { ResearchReportRepository } from './repository.ts';
import { ResearchRunner, type ResearchRunResult } from './runner.ts';

export interface ResearchServiceOptions {
  registry: CapabilityRegistry;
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
  return request.permissions.personalNotes || request.permissions.externalModel;
}

function accessNarrowed(current: EffectiveResearchPlan, next: ResearchRequestV1) {
  const { request } = current;
  const tools = next.options?.tools;
  return (request.permissions.personalNotes && !next.permissions.personalNotes) ||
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

  private async resolve(request: ResearchRequestV1) {
    let roleModel: ResearchExecutionIdentity | undefined;
    if (request.options && this.options.runRole) {
      try { roleModel = await this.options.getRoleModel?.(); }
      catch { /* The local plan is still usable. Explicit configured roles fail below. */ }
    }
    const plan = resolveResearchPlan(request, this.options.registry, await this.localIdentity(), this.now(),
      roleModel, !!this.options.readNotes);
    this.limits(plan);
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
    const revocable = active && !active.publishing && current && sensitive(current.request);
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

  private async startNew(symbol: string, strategyId?: StrategyId, locale?: SupportedLocale, effective?: EffectiveResearchPlan): Promise<ResearchRunSummary> {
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
      ...(effective ? { plan: effective } : {}),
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
    await this.persist(cp);
    this.launch(cp);
    return structuredClone(summary);
  }

  resume(runId: string): Promise<ResearchRunSummary> {
    return this.command(async () => {
      const summary = await this.getRun(runId);
      if (!summary) throw createCodeError('RESEARCH_RUN_NOT_FOUND', 'Research run not found.');
      if (this.active.get(summary.symbol)?.runId === runId || SETTLED_RESEARCH_STATUSES.has(summary.status)) return summary;
      this.assertInactive(summary.symbol);
      const cp = await this.options.repository.getCheckpoint(runId);
      if (!cp) throw createCodeError('RESEARCH_CHECKPOINT_MISSING', 'This legacy run has no checkpoint. Restart or discard it.');
      const saved = cp.summary.plan;
      const plan = saved && await this.confirm(saved.request, saved.id);
      if (plan && (JSON.stringify({ ...plan, availableModel: undefined }) !== JSON.stringify({ ...saved, availableModel: undefined }) ||
          JSON.stringify(this.limits(plan)) !== JSON.stringify(cp.budget.limits) ||
          cp.plan.some(step => step.available !== !!this.options.registry.get(step.capabilityId)))) {
        throw createCodeError('RESEARCH_PLAN_CHANGED', 'Saved research plan or permissions changed.');
      }
      const identity = plan?.model ?? await this.identity();
      if (JSON.stringify(identity) !== JSON.stringify(cp.identity)) {
        throw createCodeError('RESEARCH_IDENTITY_CHANGED', 'Provider/model/config changed. Restore the original configuration or restart.');
      }
      cp.summary = { ...cp.summary, status: 'recovering', error: undefined, finishedAt: undefined,
        recoverable: false, recoveryCount: (cp.summary.recoveryCount ?? 0) + 1 };
      cp.events.push({ runId, parentRunId: runId, spanId: randomUUID(), type: 'recovery', at: this.now() });
      await this.persist(cp);
      const recovering = structuredClone(cp.summary);
      this.launch(cp);
      return recovering;
    });
  }

  restart(runId: string): Promise<ResearchRunSummary> {
    return this.command(async () => {
      const summary = await this.getRun(runId);
      if (!summary) throw createCodeError('RESEARCH_RUN_NOT_FOUND', 'Research run not found.');
      this.assertInactive(summary.symbol);
      const plan = summary.plan && await this.confirm(summary.plan.request, summary.plan.id);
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
    this.assertInactive(summary.symbol);
    if (summary.status === 'completed' || summary.status === 'partial') {
      throw createCodeError('RESEARCH_RUN_FINISHED', 'Completed reports cannot be discarded as interrupted runs.');
    }
    const cancelled: ResearchRunSummary = { ...summary, status: 'cancelled', cancelled: true, recoverable: false, finishedAt: this.now() };
    let cp: ResearchCheckpoint | undefined;
    try { cp = await this.options.repository.getCheckpoint(runId); } catch { /* Preserve corrupt original. */ }
    if (cp) { cp.summary = cancelled; await this.persist(cp); }
    else { await this.options.repository.saveRunSummary(cancelled); this.updateProgress(cancelled); }
  }

  async cancel(runId: string): Promise<void> {
    await this.ready;
    const active = [...this.active.values()].find((run) => run.runId === runId);
    if (!active) throw createCodeError('RESEARCH_RUN_NOT_FOUND', 'No active research run.');
    if (active.publishing) throw createCodeError('RESEARCH_RUN_FINISHED', 'Report publication has already started.');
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

  private assertInactive(symbol: string): void {
    if (this.active.has(symbol)) throw createCodeError('RESEARCH_RUN_ACTIVE', 'A research run for this symbol is already active.');
  }

  private async persist(cp: ResearchCheckpoint): Promise<void> {
    if (this.active.get(cp.summary.symbol)?.controller.signal.aborted) {
      cp.summary = { ...cp.summary, status: 'cancelled', cancelled: true, recoverable: false, finishedAt: this.now() };
    }
    await this.options.repository.saveCheckpoint(cp);
    await this.options.repository.saveRunSummary(cp.summary);
    this.updateProgress(cp.summary);
  }

  private updateProgress(summary: ResearchRunSummary): void {
    const previous = this.memory.get(summary.id);
    this.memory.set(summary.id, structuredClone(summary));
    // Budget and execution metadata can change without any new UI progress.
    if (previous?.status === summary.status &&
        previous.completedCapabilities.length === summary.completedCapabilities.length &&
        previous.failedCapabilities.length === summary.failedCapabilities.length) return;
    notify(this.options.onProgress, summary);
  }

  private launch(cp: ResearchCheckpoint): void {
    const active: ActiveRun = { runId: cp.summary.id, controller: new AbortController() };
    this.active.set(cp.summary.symbol, active);
    active.done = this.execute(cp, active).finally(() => {
      this.active.delete(cp.summary.symbol);
      if (this.grants.get(cp.summary.symbol)?.consumed) this.grants.delete(cp.summary.symbol);
    });
    void active.done.catch(() => undefined);
  }

  private async execute(cp: ResearchCheckpoint, active: ActiveRun): Promise<void> {
    const plan = cp.summary.plan;
    const limit = cp.budget.limits.wallClockMs;
    const deadline = plan && limit !== undefined ? cp.summary.startedAt + limit : Infinity;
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
      const verifyGrant = () => {
        checkTime();
        signal.throwIfAborted();
        const grant = this.grants.get(cp.summary.symbol);
        if (!plan || !grant?.consumed || grant.id !== plan.id) {
          throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Access was revoked.');
        }
      };
      if (plan && sensitive(plan.request)) verifyGrant();
      const verifyIdentity = async () => {
        checkTime();
        const identity = await interruptible(signal, () => plan ? this.localIdentity() : this.identity());
        checkTime();
        if (JSON.stringify(identity) !== JSON.stringify(cp.identity)) {
          throw createCodeError('RESEARCH_IDENTITY_CHANGED', 'Provider/model/config changed while fetching. Restore it before resuming.');
        }
      };
      const result = await this.runner.run({
        runId: cp.summary.id, symbol: cp.summary.symbol, strategyId: cp.summary.strategyId,
        locale: cp.summary.locale, signal, checkpoint: cp,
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
        beforeSynthesis: verifyIdentity,
        verifySource: verifyIdentity,
      });
      checkTime();
      clearTimeout(timer);
      if (result.report && !active.controller.signal.aborted) {
        // Once publication starts, the report must not be labelled cancelled.
        active.publishing = true;
        await this.options.repository.saveReport(result.report);
        await this.options.onReport?.(result.report);
        cp.summary = { ...cp.summary, status: result.report.runStatus,
          reportId: result.report.id, finishedAt: this.now(), recoverable: false };
        cp.events.push({ runId: cp.summary.id, parentRunId: cp.summary.id, spanId: randomUUID(), type: 'published', at: this.now() });
      } else {
        cp.summary = result.summary;
      }
      cp.budget.usage.wallClockMs = this.now() - cp.summary.startedAt;
      await this.persist(cp);
      // Versioned requests never use generic telemetry or agent publication.
      if (!cp.summary.plan) notify(this.options.onRunComplete, {
        summary: cp.summary,
        report: cp.summary.reportId ? result.report : undefined,
      });
    } catch (error) {
      // Reload the last committed checkpoint, not uncommitted worker memory.
      try {
        const saved = await this.options.repository.getCheckpoint(cp.summary.id);
        if (!saved) throw error;
        const expired = timeout.signal.aborted || this.now() >= deadline;
        if (expired) saved.budget.usage.wallClockMs = Math.max(saved.budget.usage.wallClockMs, this.now() - saved.summary.startedAt);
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
        if (!SETTLED_RESEARCH_STATUSES.has(cp.summary.status)) {
          cp.summary = { ...cp.summary, status: 'interrupted', recoverable: true };
          cp.events.push({ runId, parentRunId: runId, spanId: randomUUID(), type: 'interrupted', at: this.now() });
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
      if (!SETTLED_RESEARCH_STATUSES.has(summary.status) && summary.status !== 'interrupted') {
        summary.status = 'interrupted';
        summary.recoverable = false;
        summary.error = 'Legacy run has no durable checkpoint. Restart or discard it.';
      }
    }
    await repository.replaceRunSummaries([...this.memory.values()]);
  }
}
