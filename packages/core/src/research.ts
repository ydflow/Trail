import type { CapabilityProvenance, CapabilityRunStatus } from './capability.ts';
import type { SupportedLocale } from './locale.ts';
import type { StrategyId } from './strategy.ts';

/**
 * Research domain — Deep Research runs, evidence-backed reports, and the
 * synthesizer contract that turns capability facts into an analysis.
 */

export type ResearchStance = 'bullish' | 'bearish' | 'neutral';

export type ResearchRunStatus =
  | 'queued'
  | 'paused'
  | 'waiting_approval'
  | 'interrupted'
  | 'recovering'
  | 'fetching'
  | 'synthesizing'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';

export type ResearchVerdict = 'positive' | 'negative' | 'neutral' | 'unavailable';

/**
 * A claim in the report linked to the exact capability run that produced the
 * underlying fact. LLM prose is never the source of truth — evidence is.
 */
export interface EvidenceRef {
  capabilityId: string;
  /** CapabilityRunRecord.id of the run this evidence comes from. */
  runId: string;
  /** The claim this evidence supports, e.g. "NVDA valuation is expensive". */
  claim: string;
  fetchedAt: number;
  /** Short factual summary of the data point (from CapabilityResult.summary). */
  summary?: string;
  /** Canonical instrument id linking this evidence to one listing. */
  instrumentId?: string;
}

/** Condensed outcome of one capability run, embedded in the report. */
export interface CapabilityRunSummary {
  runId: string;
  capabilityId: string;
  status: CapabilityRunStatus;
  /** Answering adapter from the run's provenance. Absent on legacy reports. */
  provider?: string;
  fetchedAt?: number;
  marketTime?: number;
  error?: string;
}

export interface ResearchSection {
  /** Stable key, e.g. `valuation`, `fundamentals`, `technical`, `news`, `momentum`. */
  key: string;
  title: string;
  verdict: ResearchVerdict;
  /** Synthesized analysis text for this dimension. */
  summary: string;
  evidence: EvidenceRef[];
}

export type ResearchSource = 'market' | 'company' | 'research';
export type ResearchRole = ResearchSource | 'report';

export interface ResearchPlanOptions {
  /** Absence restores the preset. An edited plan may only narrow its scope. */
  tools?: string[];
  followUp?: boolean;
  probe?: boolean;
  decision?: import('./retrieval.ts').FilingDecision;
  /** Absent for local scoring. Requires its own per-plan grant, independently of role models. */
  decisionRoute?: import('./decision-models.ts').DecisionRoute;
  maxMinutes?: number;
  roles?: Partial<Record<ResearchRole, 'local' | 'configured'>>;
}

/** User intent. A missing cutoff requests current data, not a historical reconstruction. */
export interface ResearchRequestV1 {
  filingRefs?: import('./filings.ts').FilingReference[];
  version: 1;
  symbol: string;
  question: string;
  /** Local wall time YYYY-MM-DDTHH:mm, interpreted in timeZone by the main process. */
  cutoff?: string;
  timeZone: string;
  mode: 'quick' | 'standard' | 'debate';
  allowedSources: ResearchSource[];
  strategyId: StrategyId;
  model: 'local';
  options?: ResearchPlanOptions;
  permissions: { personalNotes: boolean; portfolio: false; externalModel: boolean };
  budget: { toolCalls: number; modelCalls: number };
}

/** Main-process resolution. The renderer can return the digest, never an executable plan. */
export interface EffectiveResearchPlan {
  /** Opaque pin only. The executable rule is re-authorized by the host on use. */
  methodPin?: string;
  version: 1;
  request: ResearchRequestV1;
  cutoffMs?: number;
  strategyVersion: string;
  model: ResearchExecutionIdentity;
  /** Identifies source configuration and time constraints. Results are pinned separately. */
  snapshotId: string;
  capabilityIds: string[];
  /** Candidates for editing, including those disabled by the user. */
  availableTools?: string[];
  notesAvailable?: boolean;
  /** Local picker metadata. This is not a selected model or an authorization. */
  availableModel?: Pick<ResearchExecutionIdentity, 'provider' | 'model'>;
  externalModel?: Pick<ResearchExecutionIdentity, 'provider' | 'model'>;
  id: string;
}

export type ResearchStartInput =
  | { symbol: string; strategyId?: string }
  | { request: ResearchRequestV1; planId: string };

export type ResearchRunCommand =
  | { action: 'pause' | 'approve' | 'decline' | 'retry' }
  | { action: 'supplement'; text: string };

export interface ResearchRunStep {
  id: string;
  capabilityId: string;
  branch: string;
  round: number;
  status: CapabilityRunStatus | 'running' | 'unknown';
  startedAt: number;
  finishedAt?: number;
  runId?: string;
  /** Closed diagnostic codes only, never adapter prose. */
  error?: string;
}

export interface ResearchRunEvent {
  type: string;
  at: number;
  stepId?: string;
  code?: string;
}

export interface ResearchRunTrace {
  decisionProgress?: { lane?: import('./retrieval.ts').DecisionStep['lane']; rounds: number; calls: number; active: boolean };
  steps?: ResearchRunStep[];
  events?: ResearchRunEvent[];
  limits?: { toolCalls?: number; modelCalls?: number; wallClockMs?: number };
}

export interface ResearchReport extends ResearchRunTrace {
  verification?: import('./verification.ts').VerificationRecord;
  probeReview?: import('./retrieval.ts').ProbeReview;
  retrieval?: import('./retrieval.ts').RetrievalTrace;
  activeMs?: number;
  plan?: EffectiveResearchPlan;
  /** Missing tools eligible for a single, budgeted follow-up. */
  followUpTools?: string[];
  /** Digests cover the materials admitted to synthesis after filtering. */
  materials?: Array<{ runId: string; digest: string }>;
  usage?: { toolCalls: number; modelCalls: number };
  id: string;
  symbol: string;
  /** Canonical instrument id when the run was bound to a catalog listing. */
  instrumentId?: string;
  generatedAt: number;
  /** V5: research strategy that produced this report (spec §100). */
  strategyId?: string;
  /**
   * Locale that produced this report, stamped at generation time (V8 spec
   * §44–46). Absent on legacy reports = as-generated; the report's prose is
   * never translated, this only records which language it was written in.
   */
  locale?: SupportedLocale;
  summary: string;
  stance: ResearchStance;
  /** 0..1. */
  confidence: number;
  sections: ResearchSection[];
  bullCase: string[];
  bearCase: string[];
  catalysts: string[];
  risks: string[];
  capabilityRuns: CapabilityRunSummary[];
  /**
   * `completed` when every planned capability succeeded; `partial` when some
   * failed or were unavailable — the report still stands, gaps are explicit.
   */
  runStatus: ResearchRunStatus;
}

/** The version still exists in history if its report body becomes unreadable. */
export type ResearchReportVersion = Pick<ResearchReport, 'id' | 'symbol' | 'generatedAt'>;

/** Lightweight progress record for the Research UI. */
export interface ResearchRunSummary extends ResearchRunTrace {
  plan?: EffectiveResearchPlan;
  revision?: number;
  usage?: { toolCalls: number; modelCalls: number; wallClockMs: number };
  approval?: {
    kind: 'budget' | 'permissions' | 'uncertain';
    extraToolCalls?: number;
    stepIds?: string[];
    /** A model charge cannot safely be repeated. Only decline or cancel. */
    model?: true;
  };
  supplements?: string[];
  retryable?: boolean;
  id: string;
  symbol: string;
  status: ResearchRunStatus;
  startedAt: number;
  finishedAt?: number;
  reportId?: string;
  plannedCapabilities: string[];
  completedCapabilities: string[];
  failedCapabilities: string[];
  cancelled?: boolean;
  strategyId?: StrategyId;
  locale?: SupportedLocale;
  recoveryCount?: number;
  recoverable?: boolean;
  error?: string;
}

/** Non-secret identity pinned at the start of a research workflow. */
export interface ResearchExecutionIdentity {
  provider: string;
  model: string;
  config: string;
}

/**
 * Facts handed to the synthesizer: the condensed data bundle (structured data,
 * not prose) plus the per-capability run outcomes.
 */
export interface ResearchSynthesisInput {
  locale?: SupportedLocale;
  plan?: EffectiveResearchPlan;
  question?: string;
  /** Links new synthesis spans to the original durable research run. */
  recovery?: {
    runId: string;
    attempt: number;
    onAgentRun: (runId: string, sessionId: string) => Promise<void>;
  };
  symbol: string;
  plannedCapabilities: string[];
  runs: Array<{
    capabilityId: string;
    status: CapabilityRunStatus;
    summary?: string;
    provenance?: CapabilityProvenance;
    error?: string;
  }>;
  /** Formatted structured-data bundle built from CapabilityResult.data values. */
  dataBundle: string;
}

export interface ResearchSynthesis {
  summary: string;
  stance: ResearchStance;
  confidence: number;
  sections: Array<{
    key: string;
    title: string;
    verdict: ResearchVerdict;
    summary: string;
  }>;
  bullCase: string[];
  bearCase: string[];
  catalysts: string[];
  risks: string[];
}

/**
 * Turns capability facts into the analysis parts of a ResearchReport.
 * Default implementation drives the agent kernel; a deterministic local
 * implementation backs tests and the LocalRuntime path.
 */
export interface ResearchSynthesizer {
  synthesize(input: ResearchSynthesisInput, signal?: AbortSignal): Promise<ResearchSynthesis>;
}
