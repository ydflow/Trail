/**
 * Renderer-side trace data assembly (V9.1 §2–6).
 *
 * The projection itself lives in @finagent/core (pure). This module fetches
 * AUTHORITATIVE persisted sources over existing IPC and hands them to the
 * projection. It never uses current renderer atoms to reconstruct historical
 * context; live-run context is only passed explicitly when the run is
 * actually executing (source 'live').
 */
import type {
  EvaluationCase,
  EvaluationResultRecord,
  EvaluationRun,
  TrailTrace,
  Message,
  Run,
  ToolCall,
  TraceReference,
  WorkspaceContext,
} from '@finagent/core';
import { projectTrace } from '@finagent/core';
import type { FinagentClient } from '../client';

export interface SessionTraceSource {
  run: Run;
  /** Transcript entries attributed to `run` (the store returns the whole session). */
  messages: Message[];
  /** Live tool state + actual runtime context for a CURRENTLY running run. */
  liveToolCalls?: ToolCall[];
  liveContext?: Partial<WorkspaceContext>;
  traceRef?: TraceReference;
}

/** Build a TrailTrace for a session run from persisted run + transcript. */
export function projectSessionTrace(source: SessionTraceSource): TrailTrace {
  const liveContextText: Record<string, string> = {};
  if (source.liveContext) {
    const parts: string[] = [];
    if (source.liveContext.activeSymbol) parts.push(source.liveContext.activeSymbol);
    if (source.liveContext.activeView) parts.push(source.liveContext.activeView);
    if (parts.length > 0) liveContextText.workspace = parts.join(' · ');
  }
  return projectTrace({
    run: source.run,
    messages: source.messages,
    liveToolCalls: source.liveToolCalls,
    liveContext: Object.keys(liveContextText).length > 0 ? liveContextText : undefined,
    traceRef: source.traceRef,
  });
}

export interface EvaluationTraceSource {
  evaluationRun: EvaluationRun;
  evaluationResult?: EvaluationResultRecord;
  evaluationCase?: EvaluationCase;
  /** Persisted correlation lookup when traceRef was not stamped on the run. */
  traceLink?: TraceReference;
}

/** Build a TrailTrace for an evaluation run (case input is authoritative). */
export function projectEvaluationTrace(source: EvaluationTraceSource): TrailTrace {
  return projectTrace({
    evaluationRun: source.evaluationRun,
    evaluationResult: source.evaluationResult,
    evaluationCase: source.evaluationCase,
    traceRef: source.traceLink ?? source.evaluationRun.traceRef,
  });
}

/**
 * Attribute session transcript entries to one run (ydflow/Trail#472).
 *
 * `Run` and `Message` share no id, so the only persisted link is time: the
 * user message is appended at `run.startedAt` and the assistant message is
 * stamped at `run.completedAt` (run-manager). Ownership is decided by that
 * time window alone — never by answer text. A message that also lies inside
 * another finished run's window is ambiguous and is dropped rather than
 * guessed; a run whose window contains no records keeps the missing state.
 * Only a finished run can own recorded assistant messages (they are written
 * once, at completion), so a run still `running` never contests its neighbours.
 */
function messagesForRun(run: Run, runs: Run[], messages: Message[]): Message[] {
  const windowOf = (entry: Run): [number, number] => [
    entry.startedAt,
    entry.completedAt ?? Number.POSITIVE_INFINITY,
  ];
  const within = (timestamp: number, [from, to]: [number, number]) => timestamp >= from && timestamp <= to;
  // Only a live run can own an open-ended window.
  if (run.status !== 'running' && !Number.isFinite(run.completedAt)) return [];
  const target = windowOf(run);
  // A run without a usable start timestamp has no reliable window at all.
  if (!Number.isFinite(target[0]) || target[0] <= 0) return [];
  const otherWindows = runs
    .filter((entry) => entry.id !== run.id && entry.completedAt !== undefined)
    .map(windowOf);
  return messages.filter(
    (message) =>
      within(message.timestamp, target) &&
      !otherWindows.some((window) => within(message.timestamp, window))
  );
}

/**
 * Load persisted session sources for one run (existing kernel IPC). Also
 * resolves the persisted TraceCorrelation link (V9.1 §41): a normal Agent run
 * whose trace was correlated gets its TraceReference back so the inspector can
 * expose "Open in LangSmith" — reusing the existing store lookup, no new
 * correlation algorithm.
 */
export async function loadSessionTraceSources(
  client: FinagentClient,
  sessionId: string,
  runId: string
): Promise<SessionTraceSource | null> {
  const [runsResult, messagesResult] = await Promise.all([
    client.kernel.listRuns(sessionId),
    client.kernel.getMessages(sessionId),
  ]);
  const runs = (runsResult as { ok: boolean; data?: Run[] } | undefined)?.ok
    ? (runsResult as { data: Run[] }).data
    : [];
  const messages = (messagesResult as { ok: boolean; data?: Message[] } | undefined)?.ok
    ? (messagesResult as { data: Message[] }).data
    : [];
  const run = runs.find((entry) => entry.id === runId) ?? null;
  if (!run) return null;
  let traceRef: TraceReference | undefined;
  const linkResult = await client.evaluation?.getTraceLink({ runId });
  if (linkResult?.ok && linkResult.data?.traceRef) {
    traceRef = linkResult.data.traceRef;
  }
  return { run, messages: messagesForRun(run, runs, messages), traceRef };
}
