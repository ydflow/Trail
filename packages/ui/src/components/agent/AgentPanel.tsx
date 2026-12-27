import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DocumentSearch } from '../filings/DocumentSearch';
import { ArrowUp, BookOpenText, ChevronRight, Maximize2, PanelRightClose, Sparkle, Square, SquarePen } from 'lucide-react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import type { ApiError, TrailTrace, PortfolioSnapshot, Quote, ToolCall, ToolCallRecord } from '@finagent/core';
import {
  activeMessagesAtom,
  activeSessionAtom,
  agentPanelExpandedAtom,
  agentSessionsDrawerAtom,
  sessionDraftAtomFamily,
  sessionInteractionLockedAtom,
  sessionScrollAtomFamily,
  activeSessionIdAtom,
  agentPanelVisibleAtom,
  cancelRunAtom,
  createSessionAtom, openAssistantAtom,
  lastRunSummaryAtom,
  pendingRunContextAtom,
  loadMessagesAtom,
  navSectionAtom,
  runViewAtom,
  settingsTabAtom,
  failedHistoryAtom, loadedSessionIdsAtom, researchDetailAtom, followUpsAtomFamily,
  type LastRunSummary,
  type NavSection,
} from '../../atoms';
import { useFinagentClient } from '../../client';
import { openStockSearchAtom } from '../../atoms/commandPaletteAtoms';
import { MessageList } from '../chat/MessageList';
import { AnswerContent } from '../chat/AnswerContent';
import { collectCitationSources } from '../../lib/citations';
import { ModelSelector } from './ModelSelector';
import { ThinkingSelector } from './ThinkingSelector';
import { ToolActivity } from './ToolActivity';
import { assistantContextAtom, sameContext } from '../../atoms/assistantAtoms';
import { sendFailureAtom, sendQuestionAtom } from '../../atoms/assistantSend';
import { FocusHeader } from './FocusHeader';
import { FocusComposer } from './FocusComposer';
import { ContextChip } from './ContextChip';
import { ResearchMemoryPanel } from './ResearchMemoryPanel';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { TraceInspector } from '../trace/TraceInspector';
import { loadSessionTraceSources, projectSessionTrace } from '../../lib/traceData';
import { clipText } from '../../lib/clipText';
import { QuoteCard } from './structured/QuoteCard';
import { PortfolioRiskCard } from './structured/PortfolioRiskCard';
import { AgentAmbientField, type AgentMotionState } from '../motion/AgentAmbientField';
import { AssistantIdentity, TrailLogo } from '../brand/TrailIdentity';


// ---------------------------------------------------------------------------
// Defensive parsing of structured tool results (get_quote / get_portfolio).
// Results may be a plain object, a { data } wrapper, or a JSON string.
// ---------------------------------------------------------------------------

function unwrapStructuredResult(value: unknown): unknown {
  if (value && typeof value === 'object' && 'data' in value) {
    return (value as { data: unknown }).data;
  }
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

function isQuote(value: unknown): value is Quote {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.lastPrice === 'number' && (typeof v.symbol === 'string' || typeof v.change === 'number');
}

function isPortfolio(value: unknown): value is PortfolioSnapshot {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return Array.isArray(v.holdings);
}

function extractQuote(toolCalls: ToolCall[]): Quote | null {
  const call = toolCalls.find((tc) => tc.toolName === 'get_quote' && tc.status === 'success');
  if (!call) return null;
  const data = unwrapStructuredResult(call.result);
  if (!isQuote(data)) return null;
  const symbol =
    (typeof data.symbol === 'string' && data.symbol) ||
    (typeof call.args?.symbol === 'string' ? call.args.symbol : '');
  return { ...data, symbol: symbol || '—' };
}

function extractPortfolio(toolCalls: ToolCall[]): PortfolioSnapshot | null {
  const call = toolCalls.find((tc) => tc.toolName === 'get_portfolio' && tc.status === 'success');
  if (!call) return null;
  const data = unwrapStructuredResult(call.result);
  return isPortfolio(data) ? data : null;
}

// ---------------------------------------------------------------------------
// AgentPanel — the right-hand copilot.
// ---------------------------------------------------------------------------

export const AgentPanel: React.FC<{ desktopIntro?: React.ReactNode; evidence?: React.ReactNode }> = ({ desktopIntro, evidence }) => {
  const desktop = !!desktopIntro;
  const section = useAtomValue(navSectionAtom);
  const settings = desktop && section === 'settings';
  const [lookup, setLookup] = useState(false);
  const { t } = useTranslation();
  const client = useFinagentClient();
  const [messages] = useAtom(activeMessagesAtom);
  const [activeSessionId] = useAtom(activeSessionIdAtom);
  const send = useSetAtom(sendQuestionAtom);
  const view = useAtomValue(runViewAtom);
  const runView = view?.sessionId === activeSessionId ? view : null;
  const setAgentPanelVisible = useSetAtom(agentPanelVisibleAtom);
  const createSession = useSetAtom(createSessionAtom);
  const openAssistant = useSetAtom(openAssistantAtom);
  const cancelRun = useSetAtom(cancelRunAtom);
  const lastRun = useAtomValue(lastRunSummaryAtom);
  const pending = useAtomValue(pendingRunContextAtom);
  const failure = useAtomValue(sendFailureAtom);
  const workspaceContext = useAtomValue(assistantContextAtom);
  const setQueue = useSetAtom(followUpsAtomFamily(activeSessionId ?? ''));
  const loaded = useAtomValue(loadedSessionIdsAtom);
  const failed = useAtomValue(failedHistoryAtom);
  const detail = useAtomValue(researchDetailAtom);
  const [answered, setAnswered] = useState<typeof detail>(null);
  const setCommandPaletteOpen = useSetAtom(openStockSearchAtom);

  const sessionLocked = useAtomValue(sessionInteractionLockedAtom);
  const [expanded, setExpanded] = useAtom(agentPanelExpandedAtom);
  const setDrawer = useSetAtom(agentSessionsDrawerAtom);
  const activeSession = useAtomValue(activeSessionAtom);
  const [input, setInput] = useAtom(sessionDraftAtomFamily(activeSessionId ?? ''));
  const [reading, setReading] = useAtom(sessionScrollAtomFamily(activeSessionId ?? ''));
  const [createError, setCreateError] = useState<string | null>(null);
  const sendError = createError || (failure?.sessionId === activeSessionId ? failure?.message : null);
  const waiting = !!activeSessionId && expanded && !!activeSession?.messageCount && !messages.length && !loaded.has(activeSessionId);
  const sending = !!pending && pending.sessionId === activeSessionId;
  const [stopState, setStopState] = useState<{ runId: string; status: 'pending' | 'failed' } | null>(null);
  const [traceDialog, setTraceDialog] = useState<{ runId: string; trace: TrailTrace | null } | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const bodyContentRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);

  const isRunning = runView !== null && runView.infraError === undefined;
  const settingsTab = useAtomValue(settingsTabAtom);
  const guideTab = settings && !expanded && !isRunning && messages.length === 0 ? settingsTab : undefined;
  const showEvidence = !!evidence && !isRunning && answered !== detail;

  // The run_completed event payload does not carry financial evidence (the
  // envelopes are built when the run settles). Once a run finishes, refresh the
  // message list from the store so the persisted evidence-backed message — with
  // resolvable citations — replaces the synthesized live one.
  const loadMessages = useSetAtom(loadMessagesAtom);
  const wasRunningRef = useRef(false);
  useEffect(() => {
    if (!isRunning && wasRunningRef.current && activeSessionId) {
      void loadMessages(client, activeSessionId, messages.length);
    }
    wasRunningRef.current = isRunning;
  }, [isRunning, activeSessionId, client, loadMessages]);
  const agentMotionState: AgentMotionState = runView?.infraError
    ? 'error'
    : runView?.toolCalls.some((toolCall) => toolCall.status === 'running')
      ? 'tool'
      : runView?.answer
        ? 'synthesizing'
        : isRunning
          ? 'thinking'
          : 'idle';

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    // Local settings help is read from the top. Never persist its scroll
    // offset or follow newly expanded answers like a streamed conversation.
    if (guideTab) {
      body.scrollTop = 0;
      return;
    }
    shouldAutoScrollRef.current = reading.follow;
    body.scrollTop = reading.follow ? body.scrollHeight : reading.top;
    const content = bodyContentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (shouldAutoScrollRef.current) body.scrollTop = body.scrollHeight;
    });
    observer.observe(content);
    observer.observe(body);
    return () => observer.disconnect();
  }, [activeSessionId, guideTab, waiting]);

  const handleBodyScroll = () => {
    if (guideTab) return;
    const body = bodyRef.current;
    if (!body) return;
    const distanceFromBottom = body.scrollHeight - body.scrollTop - body.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom <= 24;
    setReading({ top: body.scrollTop, follow: shouldAutoScrollRef.current });
  };

  const startRun = (sessionId: string, text: string) =>
    send({ client, sessionId, text, context: workspaceContext });

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !activeSessionId || isRunning || sessionLocked) return;

    if (showEvidence) setAnswered(detail);
    const original = input;
    setInput('');
    shouldAutoScrollRef.current = true;
    if (!await startRun(activeSessionId, text)) setInput(current => current || original);
  };

  /** V9.1 §8/§12: open the Trace Inspector for the last finished run. */
  const handleOpenTrace = React.useCallback(async () => {
    if (!lastRun || !activeSessionId) return;
    setTraceDialog({ runId: lastRun.runId, trace: null });
    setTraceLoading(true);
    try {
      const source = await loadSessionTraceSources(client, activeSessionId, lastRun.runId);
      if (!source) {
        setTraceDialog({ runId: lastRun.runId, trace: null });
        return;
      }
      // For a LIVE run the panel's captured context is the actual runtime
      // context (source 'live'); for a finished run it stays honest: the
      // projection only emits fields from persisted sources.
      const isLive = lastRun.status === 'running';
      const trace = projectSessionTrace({
        ...source,
        liveToolCalls: isLive ? runView?.toolCalls : undefined,
        liveContext: isLive ? lastRun.workspaceContext : undefined,
      });
      setTraceDialog({ runId: lastRun.runId, trace });
    } finally {
      setTraceLoading(false);
    }
  }, [lastRun, activeSessionId, client, runView]);

  // Successful runs share the answer's action row. Failures and stops still
  // have a visible status even if the run produced no assistant message.
  const showInlineTrace = expanded && !sending && lastRun?.sessionId === activeSessionId
    && lastRun?.status === 'completed' && messages.at(-1)?.role === 'assistant';
  const inlineTrace = React.useMemo(() => showInlineTrace ? (
    <RunFooter inline lastRun={lastRun} activeSessionId={activeSessionId} onOpenTrace={handleOpenTrace} />
  ) : undefined, [showInlineTrace, lastRun, activeSessionId, handleOpenTrace]);

  const handleOpenLangSmith = (url: string): void => {
    void client.openExternal?.(url);
  };

  // A transcript refresh can reorder messages. Retry only the failed turn and
  // never restore a detached research reference or substitute another version.
  const retryMessage = lastRun?.status === 'failed' && lastRun.sessionId === activeSessionId && !sending &&
    (!runView || runView.runId === lastRun.runId) &&
    lastRun.workspaceContext && sameContext(lastRun.workspaceContext, workspaceContext)
    ? messages.find(message => message.role === 'user' && message.id === (lastRun.userMessageId ?? runView?.userMessageId))
    : undefined;

  const handleStop = async () => {
    if (!runView) return;
    const runId = runView.runId;
    setQueue(queue => ({ ...queue, after: null }));
    setStopState({ runId, status: 'pending' });
    const result = await cancelRun(client).catch(() => null);
    if (!result?.ok) {
      setStopState((current) => current?.runId === runId ? { runId, status: 'failed' } : current);
    }
  };
  const stopping = isRunning && stopState?.status === 'pending' && stopState.runId === runView?.runId;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey && !isRunning) {
      e.preventDefault();
      void handleSend();
    }
  };

  const toolCalls = runView?.toolCalls ?? [];
  const quote = extractQuote(toolCalls);
  const portfolio = extractPortfolio(toolCalls);
  const newConversation = expanded && !waiting && !sending && messages.length === 0 && !isRunning && !runView?.infraError;
  const preview = messages.find(message => message.role === 'user')?.content || pending?.text;
  const sessionTitle = activeSession && activeSession.title !== 'New Session' ? activeSession.title
    : clipText(preview?.replace(/\s+/g, ' ') ?? '', 60) || t('navigation.untitledSession');
  const memoryPanel = client.memory && (
    workspaceContext.activeSymbol
      ? <ResearchMemoryPanel key={workspaceContext.activeSymbol} memory={client.memory} symbol={workspaceContext.activeSymbol} />
      : <button type="button" className="rounded px-2 py-1 text-[11px] text-foreground/65 hover:text-accent" onClick={() => setCommandPaletteOpen()}>{t('agent.memory.selectSecurity')}</button>
  );

  const [creating, setCreating] = useState(false);
  async function newSession() {
    setCreating(true);
    setCreateError(null);
    try {
      if (!await createSession(client)) setCreateError(t('navigation.createSessionFailed'));
    } catch {
      setCreateError(t('navigation.createSessionFailed'));
    } finally {
      setCreating(false);
    }
  }

  const composer = (
    <div className="trail-agent-composer border-t mac-section-divider bg-surface px-3 py-3">
        <div className="relative trail-assistant-composer-box">
          {desktop && <ContextChip />}
          <textarea
            data-testid="agent-input"
            value={input}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isRunning ? t('agent.panel.inputRunningPlaceholder') : t('agent.panel.inputPlaceholder')}
            disabled={!activeSessionId || (sessionLocked && !isRunning)}
            rows={2}
            className="mac-input trail-agent-textarea w-full resize-none px-3 py-2.5 pr-11 text-[13px] leading-relaxed text-foreground placeholder:text-foreground/38 focus:border-[rgba(var(--accent-rgb),0.34)] focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:opacity-50"
          />
          {desktop && <details className="td-agent-options">
            <summary>{t('navigation.agentOptions')}</summary>
            <div><ModelSelector disabled={isRunning || sessionLocked} />
              <ThinkingSelector disabled={isRunning || sessionLocked} />{memoryPanel}</div>
          </details>}
          {isRunning ? (
            <button type="button" onClick={() => void handleStop()} disabled={stopping}
              className="mac-primary-button trail-agent-send absolute bottom-2 right-2 flex items-center justify-center rounded-full transition-smooth disabled:opacity-45"
              aria-label={t('agent.panel.stop')} title={t('agent.panel.stop')}>
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!input.trim() || !activeSessionId || sessionLocked}
              className="mac-primary-button trail-agent-send absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full transition-smooth active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45"
              aria-label={t('agent.panel.sendMessage')}
            >
              <ArrowUp className="h-4 w-4" strokeWidth={1.8} />
            </button>
          )}
        </div>
        <div className="trail-agent-input-hint">{t(stopping ? 'agent.panel.stopping' : isRunning ? 'agent.panel.draftHint' : 'agent.panel.inputHint')}</div>
        {sendError && <div className="mt-1.5 text-[11px] text-destructive">{sendError}</div>}
        {isRunning && stopState?.status === 'failed' && stopState.runId === runView?.runId &&
          <div role="alert" className="mt-1.5 text-[11px] text-destructive">{t('agent.panel.stopFailed')}</div>}
      </div>
  );

  if (desktop && lookup && client.filings?.search) return <DocumentSearch
    key={workspaceContext.activeSymbol} symbol={workspaceContext.activeSymbol ?? ''} close={() => setLookup(false)} />;

  return (
    <aside
      data-testid="agent-panel"
      className={`trail-agent-panel mac-sidebar flex h-full w-full flex-col border-l mac-section-divider${newConversation ? ' trail-assistant-new' : ''}`}
    >
      {/* Header: model + thinking selectors and collapse affordance */}
      {expanded ? <FocusHeader title={sessionTitle} /> : <div className="trail-agent-header">
        <div className="trail-agent-brand">
          {desktop ? <Sparkle className="td-gem" size={22} /> : <TrailLogo />}
          <div className="min-w-0 flex-1">
            <div className="trail-agent-title">{t(desktop ? 'navigation.agentPanel' : 'agent.panel.title')}</div>
            {!desktop && <div className="trail-agent-wordmark">TRAIL</div>}
          </div>
          <div className="trail-assistant-layout-actions">
            {desktop && client.filings?.search && <button type="button" className="trail-assistant-layout-button"
              data-testid="agent-lookup" title={t('lookup.title')} aria-label={t('lookup.title')}
              onClick={() => setLookup(true)}><BookOpenText size={16} /></button>}
            {desktop && <button type="button" className="trail-assistant-layout-button" disabled={creating || sessionLocked}
              title={t('navigation.newSession')} aria-label={t('navigation.newSession')} onClick={() => void newSession()}>
              <SquarePen size={16} />
            </button>}
            <Tooltip><TooltipTrigger asChild>
              <button type="button" className="trail-assistant-layout-button" data-testid="assistant-expand" aria-pressed={expanded}
                onClick={() => void openAssistant(client).catch(() => setCreateError(t('navigation.createSessionFailed')))} aria-label={t('navigation.expandAssistant')}>
                <Maximize2 size={16} /><span>{t('navigation.expandAssistant')}</span>
              </button>
            </TooltipTrigger><TooltipContent>{t('navigation.expandAssistantHint')}</TooltipContent></Tooltip>
            <Tooltip><TooltipTrigger asChild>
              <button type="button" className="trail-assistant-layout-button" data-testid="assistant-collapse" onClick={() => { setExpanded(false); setDrawer(false); setAgentPanelVisible(false); }} aria-label={t('navigation.collapseAssistant')}>
                <PanelRightClose size={16} /><span>{t('navigation.collapseAssistant')}</span>
              </button>
            </TooltipTrigger><TooltipContent>{t('navigation.collapseAssistantHint')}</TooltipContent></Tooltip>
          </div>
        </div>

        {!desktop && <div className="trail-agent-controls">
          <ModelSelector disabled={isRunning} />
          <ThinkingSelector disabled={isRunning} />
        </div>}
      </div>}

      {/* Workspace context chip */}
      {!expanded && !desktop && <div className="trail-agent-context flex flex-wrap items-center gap-2 border-b mac-section-divider px-3 py-2">
        <ContextChip />
        {memoryPanel}
      </div>}


      {showEvidence && evidence}
      <div style={showEvidence ? { display: 'none' } : undefined}
        ref={bodyRef}
        onScroll={handleBodyScroll}
        onClickCapture={(event) => {
          if (event.target instanceof Element && event.target.closest('[data-answer-toggle]')) {
            shouldAutoScrollRef.current = false;
          }
        }}
        className="trail-agent-body min-h-0 flex-1 overflow-y-auto scrollbar-hover"
      >
        <div ref={bodyContentRef} className="trail-agent-body-content flex min-h-full flex-col gap-3 p-3">
          {waiting && activeSessionId && <div className="focus-loading" role="status">
            {failed.has(activeSessionId) ? <>{t('navigation.focus.loadFailed')}
              <button type="button" onClick={() => void loadMessages(client, activeSessionId)}>{t('common.retry')}</button>
            </> : t('navigation.focus.loading')}
          </div>}
          {expanded && <MessageList focused messages={messages} isLoading={isRunning} sessionId={activeSessionId ?? ''} lastAnswerAction={inlineTrace} />}
          {expanded && sending && <div className="focus-pending" role="status"><p>{pending.text}</p>{t('navigation.focus.pending')}</div>}
          {runView?.infraError && !sending && (
            <RuntimeInfraBanner
              error={runView.infraError}
              onRetry={retryMessage ? () => void startRun(runView.sessionId, retryMessage.content) : undefined}
              busy={sessionLocked}
            />
          )}
          {expanded && isRunning ? (
            <div className="focus-progress" role="status" data-testid="agent-activity-surface">
              {toolCalls.length > 0 ? <ToolActivity compact toolCalls={toolCalls} /> : !runView.answer && <>
                <span className="focus-working" aria-hidden="true" />{t('agent.panel.thinking')}
              </>}
            </div>
          ) : isRunning ? (
            <div className="trail-agent-activity-surface rounded-[10px] border border-border bg-surface-muted px-3 py-2" data-testid="agent-activity-surface">
              <AgentAmbientField state={agentMotionState} />
              <div className="relative flex items-center gap-2 text-[11px] text-foreground/64">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                <span className="font-medium">{runView?.toolCalls.some((toolCall) => toolCall.status === 'running') ? t('agent.tool.running') : t('agent.panel.agentRunning')}</span>
              </div>
              <div className="relative mt-2">
                <ToolActivity toolCalls={toolCalls} />
              </div>
            </div>
          ) : (
            <ToolActivity toolCalls={toolCalls} />
          )}
          {quote && <QuoteCard quote={quote} />}
          {portfolio && <PortfolioRiskCard portfolio={portfolio} />}
          {!expanded && messages.length === 0 && !isRunning && (
            <div className="trail-chat-welcome">
              {desktopIntro ?? <>
                <TrailLogo />
                <span className="trail-brand-rule" aria-hidden="true" />
                <h2>{t('agent.empty.heading')}</h2>
                <p>{t('agent.empty.subtitle')}</p>
              </>}
              {activeSessionId ? (
                !settings && !input.trim() && <SuggestionChips onPick={setInput} />
              ) : (
                <button type="button" className={desktop ? "td-outline trail-chat-create" : "mac-primary-button trail-chat-create"} disabled={creating || sessionLocked} onClick={() => void newSession()}>
                  {t('agent.empty.createSession')}
                </button>
              )}
            </div>
          )}
          {!expanded && <MessageList messages={messages} isLoading={isRunning} sessionId={activeSessionId ?? ''} />}
          {isRunning && (!expanded || !!runView?.answer) && <StreamingBlock focused={expanded} toolCalls={toolCalls} answer={runView?.answer ?? ''} />}
          {expanded && retryMessage && !runView?.infraError && activeSessionId && <button className="focus-retry"
            type="button" disabled={sessionLocked} onClick={() => void startRun(activeSessionId, retryMessage.content)}>{t('agent.runtime.retry')}</button>}
          {!showInlineTrace && <RunFooter
            lastRun={sending ? null : lastRun}
            activeSessionId={activeSessionId}
            onOpenTrace={handleOpenTrace}
          />}
        </div>
      </div>

      {/* Input / send / stop — send lives inline in the composer (Stitch design) */}
      {isRunning && !reading.follow && <button type="button" className="trail-jump-latest" onClick={() => {
        const body = bodyRef.current;
        if (!body) return;
        shouldAutoScrollRef.current = true;
        body.scrollTop = body.scrollHeight;
        setReading({ top: body.scrollTop, follow: true });
      }}>{t('agent.panel.jumpLatest')}</button>}
      {!expanded ? composer : !activeSessionId ? <div className="focus-no-session">
        <Sparkle className="td-gem" size={32} />
        <p>{t('navigation.focus.noSession')}</p>
        <button type="button" disabled={creating} onClick={() => void newSession()}>{t('navigation.focus.create')}</button>
        {createError && <p role="alert">{createError}</p>}
      </div> : !waiting && <FocusComposer key={activeSessionId} sessionId={activeSessionId} start={newConversation}
        running={isRunning} stopping={stopping} stopFailed={isRunning && stopState?.status === 'failed' && stopState.runId === runView?.runId}
        onStop={() => void handleStop()} onSend={() => void handleSend()} />}
      {/* Trace Inspector (progressive disclosure — only from the footer) */}
      {traceDialog && (
        <TraceInspector
          trace={traceDialog.trace}
          onClose={() => setTraceDialog(null)}
          onOpenLangSmith={handleOpenLangSmith}
        />
      )}
    </aside>
  );
};

/**
 * Completed/failed run footer with the secondary Trace affordance (V9.1 §12).
 * The semantic activity above remains the primary experience.
 */
const RunFooter: React.FC<{
  inline?: boolean;
  lastRun: LastRunSummary | null;
  activeSessionId: string | null;
  onOpenTrace: () => void;
}> = ({ lastRun, activeSessionId, onOpenTrace, inline }) => {
  const { t } = useTranslation();
  if (!lastRun || lastRun.status === 'running' || lastRun.sessionId !== activeSessionId) return null;
  const durationSec =
    lastRun.completedAt != null && lastRun.completedAt >= lastRun.startedAt
      ? Math.max(0, Math.round((lastRun.completedAt - lastRun.startedAt) / 100) / 10)
      : undefined;
  const failed = lastRun.status === 'failed';
  const summary = lastRun.status === 'cancelled' ? t('navigation.focus.stopped') : failed
    ? t('trace.footer.failed', { tools: lastRun.toolCount })
    : t('trace.footer.completed', { seconds: durationSec ?? 0, steps: lastRun.toolCount });
  if (inline) return <span data-testid="run-footer" className="focus-trace">
    <button type="button" data-testid="run-footer-trace" onClick={onOpenTrace}
      title={summary + ' · ' + t('trace.footer.trace')}>
      {durationSec === undefined ? t('trace.footer.trace') : t('agent.chat.duration', { seconds: durationSec })}
      <ChevronRight aria-hidden="true" />
    </button>
  </span>;
  return (
    <div
      data-testid="run-footer"
      className={`flex items-center justify-between gap-2 rounded-[10px] border px-3 py-2 ${
        failed ? 'border-destructive/24 bg-destructive/5' : 'border-border bg-surface-muted'
      }`}
    >
      <span className={`text-[11px] ${failed ? 'text-negative' : 'text-foreground/60'}`}>{summary}</span>
      <button
        type="button"
        onClick={onOpenTrace}
        data-testid="run-footer-trace"
        className="flex items-center gap-1 rounded-[7px] border border-border px-2 py-1 text-[11px] font-medium text-foreground/64 transition-smooth hover:border-border-strong hover:text-foreground"
      >
        {t('trace.footer.trace')}
        <ChevronRight className="h-3 w-3" strokeWidth={1.8} />
      </button>
    </div>
  );
};
/**
 * Contextual starter prompts (V9 §25). The empty-state suggestions follow the
 * current section instead of the same three prompts everywhere.
 */
const SUGGESTION_GROUP: Partial<Record<NavSection, string>> = {
  research: 'agent.suggestions.research',
  portfolio: 'agent.suggestions.portfolio',
  discover: 'agent.suggestions.discover',
  compare: 'agent.suggestions.compare',
  thesis: 'agent.suggestions.thesis',
  watchlist: 'agent.suggestions.watchlist',
  sessions: 'agent.suggestions.watchlist',
};

const SuggestionChips: React.FC<{ onPick: (text: string) => void }> = ({ onPick }) => {
  const { t } = useTranslation();
  const [navSection] = useAtom(navSectionAtom);
  const groupKey = SUGGESTION_GROUP[navSection] ?? 'agent.suggestions.default';
  const prompts = (t(groupKey, { returnObjects: true }) as string[]) ?? [];
  if (prompts.length === 0) return null;
  return (
    <div className="trail-agent-suggestions" data-testid="agent-suggestions" aria-label={t('agent.suggestions.title')}>
      <div className="flex flex-col gap-2.5">
        {prompts.slice(0, 3).map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => onPick(prompt)}
            className="max-w-full truncate rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-foreground/62 transition-smooth hover:border-border-strong hover:text-foreground"
          >
            <span>{prompt}</span><ChevronRight className="h-4 w-4 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
};

/** Live streaming answer block while a run is executing. */
const StreamingBlock: React.FC<{ answer: string; focused: boolean; toolCalls: ToolCall[] }> = ({ answer, focused, toolCalls }) => {
  const { t } = useTranslation();
  const sourceIndex = React.useMemo(() => collectCitationSources({
    toolCalls: toolCalls.filter((call): call is ToolCallRecord => call.status === 'success'),
  }), [toolCalls]);
  return (
    <div data-testid="run-panel" className="trail-streaming-answer min-w-0">
      {focused ? <span role="status" className="sr-only">{t('navigation.focus.generating')}</span> : <AssistantIdentity streaming />}
      <div className="trail-answer-body">
      {answer.length > 0 ? (
        <AnswerContent content={answer} sourceIndex={sourceIndex} focused={focused} streaming />
      ) : (
        <div className="text-[13px] italic text-foreground/40">{t('agent.panel.thinking')}</div>
      )}
      </div>
    </div>
  );
};

/** Map a runtime infra code to a user-facing reason key (V8.1 §38). */
function runtimeReasonKey(code: string | undefined): string {
  switch (code) {
    case 'PI_LLM_ENV_MISSING':
      return 'agent.runtime.reasonEnvMissing';
    case 'PI_UNKNOWN_PROVIDER':
      return 'agent.runtime.reasonUnknownProvider';
    case 'PI_RUNTIME_NOT_FOUND':
      return 'agent.runtime.reasonCommand';
    default:
      return 'agent.runtime.reasonUnknown';
  }
}

/**
 * V8.1 §38–39 — persistent route for *infrastructure* failures. Rendered
 * instead of an assistant-style chat message: distinct styling, an actionable
 * reason, Retry, and a Diagnostics shortcut. A successful retry clears it via
 * the run_started event (runAtoms clears infraError).
 */
const RuntimeInfraBanner: React.FC<{ error: ApiError; onRetry?: () => void; busy: boolean }> = ({
  error,
  onRetry,
  busy,
}) => {
  const { t } = useTranslation();
  const setNavSection = useSetAtom(navSectionAtom);
  const expand = useSetAtom(agentPanelExpandedAtom);
  const setSettingsTab = useSetAtom(settingsTabAtom);
  const setup = error.code === 'PI_UNKNOWN_PROVIDER' || error.code === 'PI_LLM_ENV_MISSING';
  const openSettings = (): void => {
    setSettingsTab(setup ? 'llm' : 'diagnostics');
    setNavSection('settings');
    expand(false);
  };

  return (
    <div
      data-testid="runtime-infra-banner"
      role="alert"
      className="rounded-[10px] border border-destructive/26 bg-destructive/6 px-3.5 py-3 text-[13px]"
    >
      <div className="mb-1 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
        <span className="font-semibold text-foreground">{t('agent.runtime.unavailable')}</span>
      </div>
      {!setup && <p className="text-foreground/76">{t('agent.runtime.failedToStart')}</p>}
      <p className="mt-1 text-foreground/56">{t(runtimeReasonKey(error.code))}</p>
      {error.action && (
        <p className="mt-1 text-[12px] text-foreground/46">{error.action}</p>
      )}
      <details className="mt-2 text-xs select-text break-words text-foreground/70">
        <summary>{t('navigation.focus.viewDetails')}</summary>{error.message}
      </details>
      {!onRetry && <p className="mt-2 text-foreground/76">{t('agent.runtime.retryContextChanged')}</p>}
      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          disabled={!onRetry || busy}
          className="mac-primary-button h-8 rounded-[9px] px-3 text-[12px] font-semibold transition-smooth active:scale-[0.985] disabled:opacity-50"
        >
          {t('agent.runtime.retry')}
        </button>
        <button
          type="button"
          onClick={openSettings}
          className="h-8 rounded-[9px] border mac-section-divider px-3 text-[12px] font-medium text-foreground/72 transition-smooth hover:bg-foreground/6"
        >
          {t(setup ? 'agent.runtime.openModels' : 'agent.runtime.openDiagnostics')}
        </button>
      </div>
    </div>
  );
};
