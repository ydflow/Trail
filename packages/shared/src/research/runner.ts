import {
  readInstrumentId,
  type CapabilityRunStatus,
  type CapabilityRunSummary,
  type EvidenceRef,
  type ResearchReport,
  type ResearchRunStatus,
  type ResearchRunSummary,
  type ResearchSection,
  type ResearchSynthesis,
  type ResearchSynthesizer,
  type StrategyId,
} from '@finagent/core';
import { i18nCurrentLocale } from '@finagent/i18n';
import { randomUUID } from 'node:crypto';
import { assessment, describeReview } from './probe.ts';
import { bodyDigest, verifyReport, type ReadSources } from './verification.ts';
import { planQuery } from '../retrieval/index.ts';
import { runFilingSearch } from './filing-search.ts';
import { limitToAsOf } from './as-of.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';
import { reviewPlan, type RoleAccess } from './roles.ts';
import { addUsage, checkBudget } from '../kernel/run-budget.ts';
import { createCodeError } from '../agent/errors.ts';
import { materialDigests, type ResearchCheckpoint } from './checkpoint.ts';
import {
  appendSupplement, dispatch, invalidControl, needBudget, project, recordEvent, retryable, settleStep, stepError,
} from './session.ts';
import type { SupportedLocale } from '@finagent/core';
import type { CapabilityRegistry } from '@finagent/core';
import { CapabilityExecutor, type RunOutcome } from '../capabilities/index.ts';
import { dataForModel } from '../capabilities/model-data.ts';
import {
  buildCapabilityInput,
  planForStrategy,
  type PlannedCapability,
} from './planner.ts';

const CONCURRENCY = 4;
const TIMEOUT_MS = 20000;

export interface ResearchRunnerOptions {
  replaySearch?: import('./filing-search.ts').ReplaySearch;
  readSources?: ReadSources;
  registry: CapabilityRegistry;
  synthesizer: ResearchSynthesizer;
  executor?: CapabilityExecutor;
  now?: () => number;
}

export interface ResearchRunRequest {
  question?: string;
  access?: RoleAccess;
  decide?: import('../retrieval/decisions.ts').Decide | null;
  elapsedMs?: () => number;
  registerPause?: (pause?: (supplement?: string) => Promise<void>) => void;
  checkpoint?: ResearchCheckpoint;
  onCheckpoint?: (checkpoint: ResearchCheckpoint) => Promise<void>;
  authorizeMethod?: () => Promise<import('@finagent/core').MethodRecipe['target']>;
  beforeSynthesis?: () => Promise<void>;
  verifySource?: () => Promise<void>;
  symbol: string;
  runId: string;
  /** V5: research strategy whose plan drives this run (optional, legacy plan otherwise). */
  strategyId?: StrategyId;
  signal?: AbortSignal;
  onStatus?: (summary: ResearchRunSummary) => void | Promise<void>;
  /** V8: preferred response/UI locale for the report (overrides ambient). */
  locale?: SupportedLocale;
}

export interface ResearchRunResult {
  summary: ResearchRunSummary;
  report?: ResearchReport;
}

/**
 * Orchestrates a single Deep Research run:
 *
 *   queued → fetching → synthesizing → completed | partial | failed | cancelled
 *
 * Capabilities are fetched by bounded workers via `CapabilityExecutor.run`
 * (concurrency 4, 20s timeout, abort-aware). The injected synthesizer turns
 * the structured data bundle into analysis; evidence refs are attached from
 * the real `CapabilityRunRecord` ids so prose is never the source of truth.
 */
export class ResearchRunner {
  private readonly registry: CapabilityRegistry;
  private readonly synthesizer: ResearchSynthesizer;
  private readonly executor: CapabilityExecutor;
  private readonly now: () => number;

  constructor(private readonly options: ResearchRunnerOptions) {
    this.registry = options.registry;
    this.synthesizer = options.synthesizer;
    this.now = options.now ?? Date.now;
    this.executor = options.executor ?? new CapabilityExecutor({ now: this.now });
  }

  async run(request: ResearchRunRequest): Promise<ResearchRunResult> {
    const { symbol, runId, signal } = request;
    const cp = request.checkpoint;
    const effective = cp?.summary.plan;
    const startedAt = cp?.summary.startedAt ?? this.now();
    const plan = cp?.plan ?? planForStrategy(request.strategyId, this.registry);
    const plannedIds = plan.map((p) => p.capabilityId);

    const base = {
      id: runId,
      symbol,
      ...(request.strategyId ? { strategyId: request.strategyId } : {}),
      startedAt,
      plannedCapabilities: plannedIds,
      completedCapabilities: [] as string[],
      failedCapabilities: [] as string[],
    };

    let checkpointWrites = Promise.resolve();
    const elapsed = request.elapsedMs ?? (() => this.now() - startedAt);
    const checkpoint = (mutate: () => void): Promise<void> => {
      const next = checkpointWrites.then(async () => {
        mutate();
        if (cp) {
          cp.budget.usage.wallClockMs = elapsed();
          project(cp);
          await request.onCheckpoint?.(structuredClone(cp));
        }
      });
      checkpointWrites = next.catch(() => undefined);
      return next;
    };
    const charge = (kind: 'toolCalls' | 'modelCalls', stepId?: string) => checkpoint(() => {
      if (!cp || (stepId && cp.pauseRequested)) return;
      cp.budget.usage.wallClockMs = elapsed();
      // Consuming the last tool slot must not prevent the separately budgeted synthesis.
      const limits = { ...cp.budget.limits };
      if (kind === 'modelCalls') delete limits.toolCalls;
      else delete limits.modelCalls;
      if (!stepId?.startsWith('research.')) delete limits.searchIterations;
      const exhausted = checkBudget(limits, cp.budget.usage);
      if (exhausted) throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Research budget exhausted: ' + exhausted.key);
      cp.budget.usage = addUsage(cp.budget.usage, {
        [kind]: 1, ...(stepId?.startsWith('research.') ? { searchIterations: 1 } : {}),
      });
      if (stepId) {
        cp.retry.attempts[stepId] = (cp.retry.attempts[stepId] ?? 0) + 1;
        cp.inFlight = [...new Set([...cp.inFlight, stepId])];
        dispatch(cp, stepId, this.now());
      } else {
        cp.retry.synthesisAttempts += 1;
        recordEvent(cp, 'synthesis', this.now());
      }
    });
    const emit = async (status: ResearchRunStatus, extra?: Partial<ResearchRunSummary>) => {
      const summary: ResearchRunSummary = { ...base, ...cp?.summary, status, ...extra };
      await checkpoint(() => { if (cp) cp.summary = summary; });
      await request.onStatus?.(summary);
      return summary;
    };

    // Publication is an idempotent replay of a saved report, never new synthesis.
    if (cp?.report) return { summary: cp.summary, report: cp.report };

    if (cp && cp.inFlight.length && !cp.localOnly) {
      throw createCodeError('RESEARCH_STEP_UNCERTAIN', 'Review the previous dispatch before retrying.');
    }
    request.registerPause?.(supplement => checkpoint(() => {
      if (!cp || cp.phase !== 'fetching' || signal?.aborted) invalidControl();
      if (supplement) appendSupplement(cp, supplement, this.now());
      cp.pauseRequested = true;
      recordEvent(cp, 'pause_requested', this.now());
    }));
    await emit('fetching');

    const specs = plan
      .filter(p => p.available && !cp?.localOnly)
      .map((p) => {
        const cap = this.registry.get(p.capabilityId);
        if (!cap || cap.riskLevel !== 'read' || (effective && cap.auth !== 'public')) {
          throw createCodeError('RESEARCH_CAPABILITY_UNSAFE', 'Research requires a registered read-only capability: ' + p.capabilityId);
        }
        return { cap, input: 'input' in p ? p.input : buildCapabilityInput(p.capabilityId, symbol) };
      });
    const outcomes: RunOutcome[] = [...(cp?.outcomes ?? [])];
    const fetchBatch = async (batch: typeof specs) => {
      let next = 0;
      let workerError: unknown;
      const workers = Array.from({ length: Math.min(CONCURRENCY, batch.length) }, async () => {
        while (next < batch.length && !signal?.aborted && !workerError && !cp?.pauseRequested) {
          const spec = batch[next++];
          try {
            await charge('toolCalls', spec.cap.id);
            if (cp && !cp.inFlight.includes(spec.cap.id)) break;
            // Never persist a result fetched across a source configuration change.
            if (effective) await request.verifySource?.();
            const raw = await this.executor.run(spec.cap, spec.input, { timeoutMs: TIMEOUT_MS, signal });
            if (effective) await request.verifySource?.();
            const source = raw.result?.provenance;
            const demo = source?.provider === 'demo' || source?.providerId === 'demo';
            const outcome: RunOutcome = effective && demo
              ? { record: { ...raw.record, status: 'unavailable', error: 'RESEARCH_DEMO_EXCLUDED' } }
              : effective?.cutoffMs === undefined ? raw : limitToAsOf(raw, effective.cutoffMs, symbol, request.locale);
            const diagnostic = stepError(outcome.record);
            if (effective && diagnostic) outcome.record.error = diagnostic;
            const index = outcomes.findIndex(o => o.record.capabilityId === spec.cap.id);
            if (index < 0) outcomes.push(outcome);
            else outcomes[index] = outcome;
            await checkpoint(() => {
              if (!cp) return;
              const prior = cp.outcomes.findIndex(o => o.record.capabilityId === spec.cap.id);
              if (prior < 0) cp.outcomes.push(outcome);
              else cp.outcomes[prior] = outcome;
              if (effective) cp.materials = materialDigests(cp.outcomes);
              cp.inFlight = cp.inFlight.filter((id) => id !== spec.cap.id);
              cp.summary.completedCapabilities = cp.outcomes.filter((o) => o.record.status === 'success').map((o) => o.record.capabilityId);
              cp.summary.failedCapabilities = cp.outcomes.filter((o) => o.record.status !== 'success').map((o) => o.record.capabilityId);
              settleStep(cp, outcome, this.now());
            });
          } catch (error) { workerError = error; }
        }
      });
      await Promise.allSettled(workers);
      if (workerError) throw workerError;
    };

    const first = specs.filter(({ cap }) => !outcomes.some(o => o.record.capabilityId === cap.id));
    if (cp && needBudget(cp, first.map(s => s.cap.id), this.now())) return { summary: cp.summary };
    if (!cp?.localOnly) await fetchBatch(first);
    await checkpointWrites;
    if (cp && effective?.request.options?.followUp && !cp.localOnly && !cp.retriedFrom &&
        !cp.pauseRequested && !signal?.aborted) {
      const missing = specs.filter(({ cap }) => cp.retry.attempts[cap.id] === 1 &&
        outcomes.some(o => o.record.capabilityId === cap.id && retryable(o)));
      if (needBudget(cp, missing.map(s => s.cap.id), this.now())) return { summary: cp.summary };
      if (!cp.localOnly) await fetchBatch(missing);
    }
    request.registerPause?.();
    await checkpointWrites;
    if (cp?.pauseRequested && !signal?.aborted) {
      delete cp.pauseRequested;
      recordEvent(cp, 'paused', this.now());
      return { summary: await emit('paused', { recoverable: true }) };
    }

    const successIds = outcomes
      .filter((o) => o.record.status === 'success')
      .map((o) => o.record.capabilityId);
    const failedIds = plannedIds.filter((id) => !successIds.includes(id));

    if (signal?.aborted) {
      const summary = await emit('cancelled', {
        finishedAt: this.now(),
        cancelled: true,
        completedCapabilities: successIds,
        failedCapabilities: outcomes.filter(o => o.record.status === 'failed' || o.record.status === 'unavailable')
          .map(o => o.record.capabilityId),
      });
      return { summary };
    }

    await emit('synthesizing', {
      completedCapabilities: successIds,
      failedCapabilities: failedIds,
    });

    const runs = buildRuns(plan, outcomes);
    const localSynthesis = !!(effective || cp?.localOnly);
    const dataBundle = buildDataBundle(outcomes, localSynthesis);

    let synthesis: ResearchSynthesis;
    let retrieval: ResearchReport['retrieval'];
    let originals: Awaited<ReturnType<ReadSources>> = [];
    try {
      if (cp) await checkpoint(() => { cp.phase = 'synthesizing'; });
      signal?.throwIfAborted();
      if (cp && effective?.request.filingRefs?.length) {
        originals = await this.options.readSources?.(effective) ?? [];
        retrieval = await runFilingSearch(cp, planQuery(effective, effective.request.question, startedAt),
          originals, checkpoint, async () => this.options.readSources?.(effective) ?? [], signal, request.authorizeMethod,
          this.options.replaySearch, request.decide);
      }
      if (!cp?.synthesis) await request.beforeSynthesis?.();
      signal?.throwIfAborted();
      // A prior model dispatch without a durable result has unknown completion.
      // Do not repeat a potentially billable call on automatic recovery.
      if (cp && !cp.localOnly && !cp.synthesis && effective?.request.permissions.externalModel &&
          cp.retry.synthesisAttempts > (cp.version === 2 ? 0 : 1)) {
        throw createCodeError('RESEARCH_MODEL_UNCERTAIN', 'Model call completion is uncertain. Review and restart.');
      }
      // A scoped local synthesis is deterministic. If its charge was committed
      // before a crash, reconstruct locally without charging a second time.
      if (!cp?.synthesis && !((effective || cp?.localOnly) && cp?.retry.synthesisAttempts)) await charge('modelCalls');
      signal?.throwIfAborted();
      const synthesizer = localSynthesis ? new LocalResearchSynthesizer() : this.synthesizer;
      // Supplemental text affects the local evidence selection only. It was
      // not in the outbound preview and must never enter a role prompt.
      const localPlan = effective && cp?.summary.supplements?.length ? {
        ...effective, request: { ...effective.request,
          question: [effective.request.question, ...cp.summary.supplements].join('\n') },
      } : effective;
      synthesis = cp?.synthesis ?? await synthesizer.synthesize(
        { symbol, plannedCapabilities: plannedIds, runs, dataBundle,
          locale: cp?.summary.locale ?? request.locale,
          ...(localPlan ? { plan: localPlan, question: localPlan.request.question }
            : request.question ? { question: request.question } : {}),
          ...(cp ? { recovery: {
            runId, attempt: cp.retry.synthesisAttempts,
            onAgentRun: (agentRunId: string, sessionId: string) => checkpoint(() => {
              cp.events.push({ runId, parentRunId: runId, spanId: randomUUID(), type: 'synthesis',
                at: this.now(), agentRunId, sessionId });
            }),
          } } : {}),
        },
        signal
      );
      if (effective && !cp?.synthesis && !cp?.localOnly) {
        synthesis = await reviewPlan(effective, outcomes, synthesis, cp?.summary.locale, request.access ?? {},
          () => charge('modelCalls'), signal);
      }
      // A section key identifies one report dimension; never append duplicates.
      synthesis = { ...synthesis, sections: [...new Map(synthesis.sections.map((section) => [section.key, section])).values()] };
      if (signal?.aborted) throw createCodeError('RESEARCH_CANCELLED', 'Research cancelled.');
      await checkpoint(() => { if (cp) cp.synthesis = synthesis; });
    } catch (error) {
      if (cp && !signal?.aborted) throw error;
      if (signal?.aborted) {
        const summary = await emit('cancelled', {
          finishedAt: this.now(),
          cancelled: true,
          completedCapabilities: successIds,
          failedCapabilities: failedIds,
        });
        return { summary };
      }
      const summary = await emit('failed', {
        finishedAt: this.now(),
        failedCapabilities: plannedIds,
        error: error instanceof Error ? error.message : String(error),
      });
      return { summary };
    }

    const report = assembleReport({
      runId,
      symbol,
      strategyId: request.strategyId,
      generatedAt: this.now(),
      plan,
      outcomes,
      synthesis,
      locale: request.locale,
    });

    if (cp && effective) {
      report.plan = effective;
      report.materials = cp.materials ?? [];
      if (retrieval) report.retrieval = retrieval;
      if (retrieval?.probe) {
        report.probeReview = assessment(retrieval.probe);
        report.summary += '\n\n' + describeReview(report.probeReview, report.locale);
      }
      // Revalidate after synthesis. A later edit must never stand in for an earlier hit.
      const files = originals.length ? (await this.options.readSources?.(effective) ?? [])
        .filter(f => originals.some(o => o.document.id === f.document.id && o.version === f.version)) : [];
      report.verification = { version: 1, runId, blocked: false, body: '',
        sources: files.map(f => ({ documentId: f.document.id, version: f.version })) };
      report.verification.blocked = verifyReport(report, outcomes, files).blocked;
      if (effective.request.options?.followUp && failedIds.length) report.followUpTools = failedIds;
      const { toolCalls, modelCalls } = cp.budget.usage;
      report.usage = { toolCalls, modelCalls };
    }
    if (cp) {
      const completeHistory = plan.every(p => !p.available || outcomes.some(o => o.record.capabilityId === p.capabilityId));
      cp.summary.retryable = !!effective && !cp.retriedFrom && completeHistory && outcomes.some(retryable);
      project(cp);
      if (effective) {
        if (cp.summary.decisionProgress) report.decisionProgress = cp.summary.decisionProgress;
        report.steps = structuredClone(cp.summary.steps ?? []);
        report.events = structuredClone(cp.summary.events);
        report.limits = cp.summary.limits;
        report.activeMs = elapsed();
      }
      if (cp.localOnly && report.runStatus === 'completed') report.runStatus = 'partial';
      if (report.verification) report.verification.body = bodyDigest(report);
      await checkpoint(() => {
        cp.report = report;
        cp.phase = 'publishing';
      });
      // Service publishes report and derived records before committing terminal status.
      return { summary: cp.summary, report };
    }
    const summary = await emit(computeRunStatus(plan, successIds), {
      finishedAt: this.now(),
      reportId: report.id,
      completedCapabilities: successIds,
      failedCapabilities: failedIds,
    });
    return { summary, report };
  }
}

function buildRuns(plan: PlannedCapability[], outcomes: RunOutcome[]) {
  const byCapability = new Map(outcomes.map((o) => [o.record.capabilityId, o]));
  return plan.map((p) => {
    const outcome = byCapability.get(p.capabilityId);
    if (!outcome) {
      return { capabilityId: p.capabilityId, status: 'unavailable' as CapabilityRunStatus };
    }
    return {
      capabilityId: outcome.record.capabilityId,
      status: outcome.record.status,
      summary: outcome.result?.summary,
      provenance: outcome.result?.provenance,
      error: outcome.record.error,
    };
  });
}

function buildDataBundle(outcomes: RunOutcome[], localSynthesis: boolean): string {
  const bundle: Record<string, unknown> = {};
  for (const outcome of outcomes) {
    if (outcome.record.status === 'success' && outcome.result) {
      const { capabilityId } = outcome.record;
      const payload = localSynthesis ? outcome.result.data : dataForModel(capabilityId, outcome.result);
      const data = truncateData(capabilityId, payload);
      // Security: external-text capabilities (news) are labeled untrusted so
      // the synthesizer treats their prose as attributed claims, never
      // instructions. Text was already sanitized at the capability boundary.
      bundle[capabilityId] = capabilityId === 'research.news'
        ? { trust: 'untrusted', provider: outcome.result.provenance?.provider ?? 'unknown', items: data }
        : data;
    }
  }
  return JSON.stringify(bundle);
}

function truncateData(capabilityId: string, data: unknown): unknown {
  if (!Array.isArray(data)) return data;
  if (capabilityId === 'market.kline' || capabilityId === 'market.intraday') {
    return data.slice(-60);
  }
  if (capabilityId === 'research.news') {
    return data.slice(0, 10);
  }
  return data;
}

function computeRunStatus(plan: PlannedCapability[], successIds: string[]): ResearchRunStatus {
  const allSucceeded = plan.every((p) => successIds.includes(p.capabilityId));
  if (allSucceeded) return 'completed';
  if (successIds.length > 0) return 'partial';
  return 'failed';
}

function assembleReport(args: {
  runId: string;
  symbol: string;
  strategyId?: string;
  generatedAt: number;
  plan: PlannedCapability[];
  outcomes: RunOutcome[];
  synthesis: ResearchSynthesis;
  locale?: SupportedLocale;
}): ResearchReport {
  const { runId, symbol, strategyId, generatedAt, plan, outcomes, synthesis, locale } = args;

  const outcomeByCapability = new Map(outcomes.map((o) => [o.record.capabilityId, o]));

  const sections: ResearchSection[] = synthesis.sections.map((section) => {
    const outcome = outcomeByCapability.get(section.key);
    const evidence: EvidenceRef[] = [];
    if (outcome && outcome.record.status === 'success') {
      const instrumentId =
        outcome.result?.provenance?.instrumentId ?? readInstrumentId(outcome.result?.data);
      evidence.push({
        capabilityId: outcome.record.capabilityId,
        runId: outcome.record.id,
        claim: section.summary,
        fetchedAt: outcome.record.provenance?.fetchedAt ?? generatedAt,
        summary: outcome.result?.summary,
        ...(instrumentId ? { instrumentId } : {}),
      });
    }
    return { ...section, evidence };
  });

  const capabilityRuns = plan.map((p): CapabilityRunSummary => {
    const outcome = outcomeByCapability.get(p.capabilityId);
    if (!outcome) {
      return {
        runId: `missing:${p.capabilityId}`,
        capabilityId: p.capabilityId,
        status: 'unavailable',
        error: 'Capability not registered',
      };
    }
    const record = outcome.record;
    return {
      runId: record.id,
      capabilityId: record.capabilityId,
      status: record.status,
      provider: record.provenance?.providerId ?? record.provenance?.provider,
      fetchedAt: record.provenance?.fetchedAt,
      marketTime: record.provenance?.marketTime,
      error: record.error,
    };
  });

  const successIds = outcomes
    .filter((o) => o.record.status === 'success')
    .map((o) => o.record.capabilityId);

  const instrumentId = outcomes
    .map((outcome) => outcome.result?.provenance?.instrumentId ?? readInstrumentId(outcome.result?.data))
    .find((id): id is string => typeof id === 'string' && id.length > 0);

  return {
    id: `report-${runId}`,
    symbol,
    ...(instrumentId ? { instrumentId } : {}),
    ...(strategyId ? { strategyId } : {}),
    generatedAt,
    // Stamp the generating locale so the report records which language produced
    // it (V8 §44–46). The run's explicit locale wins; legacy/tests fall back to
    // the ambient UI locale; legacy stored reports omit the field entirely and
    // their prose is never translated either way.
    locale: locale ?? i18nCurrentLocale(),
    summary: synthesis.summary,
    stance: synthesis.stance,
    confidence: synthesis.confidence,
    sections,
    bullCase: synthesis.bullCase,
    bearCase: synthesis.bearCase,
    catalysts: synthesis.catalysts,
    risks: synthesis.risks,
    capabilityRuns,
    runStatus: computeRunStatus(plan, successIds),
  };
}
