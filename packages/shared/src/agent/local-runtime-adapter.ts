import { randomUUID } from 'node:crypto';
import type {
  AgentEvent,
  AgentEventPayload,
  AgentRunInput,
  AgentRuntime,
  ApiResult,
  RuntimeSession,
  ToolCall,
  ToolCallRecord,
  ToolDefinition,
} from '@finagent/core';
import { LocalFinanceAgentBackend, type LocalFinanceAgentBackendOptions } from './local-finance-agent-backend.ts';
import { extractSymbol, routeFinanceIntent } from './intent-router.ts';

export interface LocalRuntimeAdapterOptions extends LocalFinanceAgentBackendOptions {
  backend?: LocalFinanceAgentBackend;
  now?: () => number;
}

/**
 * Local/test runtime: wraps the deterministic LocalFinanceAgentBackend in the
 * AgentRuntime contract so the full session → run → event → UI loop works
 * without a Pi process (and in tests).
 *
 * Tool calls are replayed as start/end events from the backend's own records;
 * the answer is delivered as a single message delta.
 */
export class LocalRuntimeAdapter implements AgentRuntime {
  private readonly backend: LocalFinanceAgentBackend;
  private readonly now: () => number;
  private readonly abortedRunIds = new Set<string>();
  private sequence = 0;

  constructor(options: LocalRuntimeAdapterOptions = {}) {
    this.backend = options.backend ?? new LocalFinanceAgentBackend(options);
    this.now = options.now ?? Date.now;
  }

  async getTools(): Promise<ApiResult<ToolDefinition[]>> {
    return this.backend.getTools();
  }

  async ensureSession(session: {
    id: string;
    title?: string;
    sessionPath?: string;
    recentSymbols?: string[];
  }): Promise<RuntimeSession> {
    if (session.recentSymbols && session.recentSymbols.length > 0) {
      this.backend.restoreSession(session.id, session.recentSymbols);
    }
    return { sessionId: session.id, status: 'active' };
  }

  async *run(input: AgentRunInput): AsyncIterable<AgentEvent> {
    this.sequence = 0;
    const location = selectedResearchLocation(input);
    const result = location ? undefined : await this.backend.send({
      sessionId: input.sessionId,
      content: input.content,
      ...(input.workspaceContext
        ? { context: input.workspaceContext as unknown as Record<string, unknown> }
        : {}),
    });

    if (this.abortedRunIds.delete(input.runId)) {
      yield this.emit(input, 'run_failed', {
        error: { code: 'RUN_CANCELLED', message: 'Run cancelled by user.' },
      });
      return;
    }

    if (result && !result.ok) {
      yield this.emit(input, 'run_failed', { error: result.error });
      return;
    }

    const toolCalls: ToolCall[] = [];
    for (const record of result?.data.toolCalls ?? []) {
      const toolCall = toToolCall(record);
      toolCalls.push(toolCall);
      yield this.emit(input, 'tool_started', { toolCall });
      yield this.emit(input, 'tool_completed', { toolCall });
    }

    const answer = location ?? result?.data.answer ?? '';
    yield this.emit(input, 'message_started');
    yield this.emit(input, 'message_delta', { delta: answer, answer });
    yield this.emit(input, 'message_completed', { answer });
    yield this.emit(input, 'run_completed', { answer, toolCalls });
  }

  async cancel(input: { sessionId: string; runId: string }): Promise<void> {
    this.abortedRunIds.add(input.runId);
  }

  async disposeSession(): Promise<void> {
    // Local sessions are in-memory; nothing to release.
  }

  async dispose(): Promise<void> {
    // Nothing to release.
  }

  private emit(input: AgentRunInput, type: AgentEvent['type'], payload?: AgentEventPayload): AgentEvent {
    this.sequence += 1;
    // Call sites pair `type` with the matching payload shape.
    return {
      id: randomUUID(),
      sessionId: input.sessionId,
      runId: input.runId,
      type,
      timestamp: this.now(),
      sequence: this.sequence,
      payload,
    } as AgentEvent;
  }
}

// Historical evidence questions must not route to a live market tool just
// because the question contains a word like “price”.
function selectedResearchLocation({ workspaceContext, content, locale, sessionId }: AgentRunInput): string | undefined {
  const { activeSymbol, research } = workspaceContext ?? {};
  if (!activeSymbol || !research) return;
  const explicit = extractSymbol(content);
  if (explicit && explicit !== activeSymbol.toUpperCase()) return;
  const referencesSelection = /(报告|研究|任务|版本|复核|证据|引用|\b(report|research|task|version|evidence|citation)\b)/i.test(content);
  if (!referencesSelection) {
    // A pinned report also scopes implicit market follow-ups such as "what was the price then?".
    if (!research.reportId) return;
    const routed = routeFinanceIntent(content, { id: sessionId, recentSymbols: [activeSymbol], toolCalls: [] });
    if (!routed.symbol) return;
    const live = /现在|当前|实时|此刻|最新|今日|今天|\b(now|current|currently|live|latest|real[- ]?time|today)\b/i.test(content);
    const historical = /当时|那时|那天|此前|历史|之前|\b(then|previous|historical|at the time)\b/i.test(content);
    if (live && !historical) return;
  }
  const english = locale === 'en-US';
  const lines = [activeSymbol];
  if (research.runId) lines.push((english ? 'Run ' : '任务 ') + research.runId);
  if (research.reportId) {
    const pair = research.previousReportId ? research.previousReportId + ' → ' : '';
    lines.push((english ? 'Report ' : '报告 ') + pair + research.reportId);
  }
  if (research.evidenceRunId && research.evidenceIndex !== undefined) {
    lines.push((english ? 'Evidence ' : '证据 ') + (research.evidenceIndex + 1) + ' · ' + research.evidenceRunId);
  }
  lines.push(english
    ? 'The local assistant can identify this selection. Open the report to review its contents.'
    : '本地助手只能定位当前对象。请打开对应报告查看正文和证据。');
  return lines.join('\n\n');
}

function toToolCall(record: ToolCallRecord): ToolCall {
  return {
    id: record.id,
    toolName: record.toolName,
    args: record.args,
    startedAt: record.startedAt,
    completedAt: record.completedAt,
    status: record.status,
    result: record.result,
    error: record.error,
  };
}
