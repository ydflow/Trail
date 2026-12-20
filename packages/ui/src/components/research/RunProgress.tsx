import React, { createContext, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSetAtom } from 'jotai';
import { decisionLabel } from '@finagent/core';
import { useTranslation } from 'react-i18next';
import {
  ArrowUp, CalendarDays, ChartNoAxesCombined, Check, ChevronRight, Clock3, Files, History,
  Landmark, ListChecks, ListCollapse, MessageSquare, Newspaper, PanelRightClose, Pause, Play,
  RotateCcw, ShieldAlert, Sparkle, X,
} from 'lucide-react';
import type { ResearchRunCommand, ResearchRunStep, ResearchRunSummary } from '@finagent/core';
import { agentPanelVisibleAtom } from '../../atoms';
import { ContextChip } from '../agent/ContextChip';
import { semanticCapabilityLabelKey } from '../../lib/agentPresentation';
import { strategyNameKey } from './StrategyPicker';
import { sourceLabels } from './ResearchRequest';
import { peakConcurrency, safeCode } from './runLog';
import { useActiveTime } from './useActiveTime';
import { causes } from './RunTrace';

// Keep the form in the same React subtree when it moves between the side
// panel and a narrow workspace. Drafts never become chat messages.
export const RunSlots = createContext<{
  toolbar?: HTMLElement | null;
  aside?: HTMLElement | null;
  name?: string;
  showConversation?: () => void;
}>({});

interface Props {
  run: ResearchRunSummary;
  busy: boolean;
  error: string | null;
  control?: (command: ResearchRunCommand) => Promise<boolean>;
  onTrace: (stepId?: string) => void;
  onResume?: () => void;
  onDiscard?: () => void;
  onRestart: () => void;
  onCancel: () => void;
}

export function canSupplement(run: ResearchRunSummary) {
  return !!run.plan && (run.supplements?.length ?? 0) < 5 &&
    (run.status === 'queued' || run.status === 'fetching' || run.status === 'paused');
}

function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

type Row = { step?: ResearchRunStep; capabilityId: string; status: ResearchRunStep['status'] | 'pending' };

export function progressRows(run: ResearchRunSummary): Row[] {
  // The old summary lists capability IDs, not attempts. Never manufacture
  // a step ID or infer that an unstarted tool is currently running.
  const rows: Row[] = (run.steps ?? []).map(step => ({
    step, capabilityId: step.capabilityId,
    status: step.status !== 'running' ? step.status : run.status === 'cancelled' ? 'cancelled'
      : run.status === 'interrupted' || run.status === 'failed' ? 'unknown' : step.status,
  }));
  const seen = new Map<string, number>();
  for (const row of rows) seen.set(row.capabilityId, (seen.get(row.capabilityId) ?? 0) + 1);
  for (const capabilityId of run.plannedCapabilities) {
    const count = seen.get(capabilityId) ?? 0;
    if (count > 0) {
      seen.set(capabilityId, count - 1);
      continue;
    }
    const status = run.completedCapabilities.includes(capabilityId) ? 'success'
      : run.failedCapabilities.includes(capabilityId) ? 'failed'
      : run.status === 'cancelled' ? 'cancelled' : 'pending';
    rows.push({ capabilityId, status });
  }
  return rows;
}

function Toolbar({ run, busy, control, onTrace, onResume, onCancel, onRestart }: Props) {
  const { t } = useTranslation();
  const { status } = run;
  const elapsed = useActiveTime(run);
  const paused = status === 'paused';
  const retry = run.retryable && (status === 'partial' || status === 'failed');
  return <div className="td-run-toolbar">
    <button type="button" data-testid="run-trace" onClick={() => onTrace()}>
      <History size={16} />{t('research.executionTitle')}
    </button>
    {elapsed != null && <span title={t('run.elapsed')}><Clock3 size={15} />{clock(elapsed)}</span>}
    {control && (status === 'queued' || status === 'fetching') &&
      <button className="td-outline" data-testid="run-pause" disabled={busy} onClick={() => void control({ action: 'pause' })}>
        <Pause size={14} />{t('run.pause')}
      </button>}
    {onResume && (paused || status === 'interrupted') && run.recoverable !== false &&
      <button className="td-primary" data-testid="run-resume" disabled={busy} onClick={onResume}>
        <Play size={14} />{t('run.resume')}
      </button>}
    {control && retry &&
      <button className="td-outline" data-testid="run-retry" disabled={busy} onClick={() => void control({ action: 'retry' })}>
        <RotateCcw size={15} />{t('run.retry')}
      </button>}
    {status === 'cancelled' ? <button className="td-primary" data-testid="retry-research" disabled={busy} onClick={onRestart}
      title={t('research.retryRun')} aria-label={t('research.retryRun')}>
      <RotateCcw size={15} />{t('run.restart')}
    </button> : !['completed', 'failed', 'partial', 'interrupted'].includes(status) &&
      <button className="td-icon" data-testid="cancel-research" aria-label={t('research.cancelRun')}
        title={t('research.cancelRun')} disabled={busy} onClick={onCancel}><X size={18} /></button>}
  </div>;
}

function Approval({ run, control, busy }: Props) {
  const { t } = useTranslation();
  const { approval, plan } = run;
  if (run.status !== 'waiting_approval') return null;
  const kind = approval?.kind;
  const request = plan?.request;
  return <section className="td-run-approval" data-testid="run-approval" data-kind={kind}>
    <h2><ShieldAlert size={18} />{t('research.runStatus.waiting_approval')}</h2>
    {kind && <p>{t('run.approval.' + (approval.model ? 'model' : kind), { count: approval.extraToolCalls ?? 0 })}</p>}
    {kind === 'permissions' && request && <p>
      {request.permissions.personalNotes && t('run.privateNotes')}
      {request.options?.decisionRoute && <>{decisionLabel(request.options.decisionRoute)} · {t('lookup.dmSend')}</>}
      {request.permissions.externalModel && ' ' + t('run.external', { model: plan?.externalModel?.model ?? '—' })}
    </p>}
    {approval?.stepIds?.length ? <p>{approval.stepIds.map(id => {
      const step = run.steps?.find(item => item.id === id);
      return step ? t(semanticCapabilityLabelKey(step.capabilityId)) + ' · ' + t('run.round', { count: step.round }) : t('run.step.unknown');
    }).join(' / ')}</p> : null}
    <p>{t('run.retain', { count: run.completedCapabilities.length })}</p>
    {control && kind && <div className="td-actions">
      <button className="td-outline" disabled={busy} data-testid="run-decline"
        onClick={() => void control({ action: 'decline' })}>{t('run.decline')}</button>
      <button className="td-primary" disabled={busy || approval.model} data-testid="run-approve"
        onClick={() => void control({ action: 'approve' })}>{t('run.approve')}</button>
    </div>}
  </section>;
}

function ProgressSide({ run, busy, control, onTrace }: Props) {
  const { t } = useTranslation();
  const { aside, showConversation } = useContext(RunSlots);
  const setVisible = useSetAtom(agentPanelVisibleAtom);
  const [text, setText] = useState('');
  const notes = run.supplements ?? [];
  const editable = canSupplement(run) && !!control;
  const messages = notes.map((note, i) => <p className="td-run-note" key={i}>{note}</p>);
  const composer = editable && <form className="td-run-form" onSubmit={async e => {
    e.preventDefault();
    if (text.trim() && await control({ action: 'supplement', text: text.trim() })) setText('');
  }}>
    {aside && <ContextChip />}
    <textarea data-testid="run-supplement" maxLength={500} rows={2} disabled={busy} value={text}
      placeholder={t('run.placeholder')} aria-label={t('run.placeholder')} onChange={e => setText(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }
      }} />
    <div className="td-row">
      <span>{t(run.status === 'paused' ? 'run.savedLocal' : 'run.pauseHint')}</span>
      <button type="submit" className="td-primary" data-testid="run-add" disabled={!text.trim() || busy}
        title={t('run.add')} aria-label={t('run.add')}><ArrowUp size={18} /></button>
    </div>
  </form>;
  if (!aside || !editable) return notes.length || editable
    ? <aside className="td-run-inline"><h2>{t('run.add')}</h2>{messages}{composer}</aside> : null;
  const active = run.steps?.filter(step => step.status === 'running') ?? [];
  return createPortal(<aside className="td-run-side">
    <header>
      <Sparkle className="td-gem" size={22} /><h2>{t('navigation.agentPanel')}</h2>
      <button className="td-icon" onClick={showConversation} aria-label={t('run.chat')} title={t('run.chat')}>
        <MessageSquare size={17} />
      </button>
      <button className="td-icon" data-testid="assistant-collapse" aria-label={t('navigation.collapseAssistant')}
        onClick={() => setVisible(false)}><PanelRightClose size={17} /></button>
    </header>
    <div className="td-run-messages">
      {messages}
      <h3><Sparkle className="td-gem" size={17} />{t('run.task')}</h3>
      <p>{t(run.status === 'paused' ? 'run.paused' : run.status === 'queued' ? 'run.queued' : 'run.running')}</p>
      <div className="td-run-live">
        <strong><ListChecks size={17} />{t('run.saved', { count: run.completedCapabilities.length })}</strong>
        {active.map(step => <button key={step.id} onClick={() => onTrace(step.id)}>
          {t(semanticCapabilityLabelKey(step.capabilityId))}<ChevronRight size={15} />
        </button>)}
        <button onClick={() => onTrace()}>{t('run.checkpoint')}<ChevronRight size={15} /></button>
      </div>
    </div>
    {composer}
  </aside>, aside);
}

function StepList({ rows, onTrace }: { rows: Row[]; onTrace: Props['onTrace'] }) {
  const { t, i18n } = useTranslation();
  if (!rows.length) return null;
  return <div className="td-run-workers">
    {rows.map(({ capabilityId, status, step }, i) => {
      const source = capabilityId.split('.')[0];
      const code = safeCode(step?.error);
      const sourceKey = sourceLabels[source as keyof typeof sourceLabels];
      const start = step && new Date(step.startedAt).toLocaleTimeString(i18n.language, { hour12: false });
      const tone = capabilityId === 'company.financials' || source === 'market' ? 'blue'
        : capabilityId === 'company.valuation' || source === 'research' ? 'violet' : 'gold';
      const Icon = tone === 'gold' ? Landmark : tone === 'blue' ? ChartNoAxesCombined : Newspaper;
      const contents = <>
        <span className="td-run-icon" data-tone={tone}><Icon size={19} /></span>
        <span className="td-run-step">
          <span><strong>{t(semanticCapabilityLabelKey(capabilityId))}</strong>
            <b className="td-badge" data-status={status}>{t('run.step.' + status)}</b></span>
          <span title={capabilityId}>{sourceKey ? t(sourceKey) : capabilityId}{step && <>
            {' · '}{t('run.round', { count: step.round })}{' · '}{t('runTrace.started')} {start}
          </>}</span>
          {step?.error && <small>{code ? t(causes[code] ?? 'research.' + code, code) : t('runTrace.withheld')}</small>}
          {step?.finishedAt != null && !step.error && <small title={step.runId}>
            <Files size={13} />{t('plan.' + step.branch, step.branch)}
            {' · '}{t('runTrace.seconds', { seconds: Math.max(0, step.finishedAt - step.startedAt) / 1000 })}
          </small>}
        </span>
      </>;
      return step ? <button type="button" key={step.id} data-step-id={step.id} data-capability-id={capabilityId}
        data-status={status} data-round={step.round} data-branch={step.branch} title={capabilityId} onClick={() => onTrace(step.id)}>
        {contents}<ChevronRight size={16} />
      </button> : <div key={capabilityId + i}>{contents}</div>;
    })}
  </div>;
}

export function ResearchProgress(props: Props) {
  const { run, busy, error, onRestart, onDiscard, onTrace } = props;
  const { t } = useTranslation();
  const { toolbar, name } = useContext(RunSlots);
  const [collapsed, setCollapsed] = useState(false);
  const [onlySteps, setOnlySteps] = useState(false);
  const { status, usage, limits, plan } = run;
  const request = plan?.request;
  const rows = progressRows(run);
  const settled = rows.filter(row => !['pending', 'running', 'unknown', 'cancelled'].includes(row.status));
  const peak = peakConcurrency(run.steps ?? [], run.events?.at(-1)?.at ?? run.startedAt);
  const shown = collapsed ? rows.filter(row => row.status !== 'success') : rows;
  const first = shown.filter(row => (row.step?.round ?? 1) <= 1);
  const later = shown.filter(row => (row.step?.round ?? 1) > 1);
  const running = status === 'fetching' ? rows.filter(row => row.status === 'running').length : 0;
  const cancelled = status === 'cancelled';
  const interrupted = status === 'interrupted' || status === 'failed';
  const pause = status === 'paused' || status === 'waiting_approval';
  const pendingPause = status === 'fetching' && run.events?.filter(event =>
    event.type === 'pause_requested' || event.type === 'recovery').at(-1)?.type === 'pause_requested';
  const limit = limits?.toolCalls ?? request?.budget.toolCalls;
  const buttons = <Toolbar {...props} />;
  return <article className="td-document td-run" data-testid="research-progress" data-status={status} data-run-id={run.id}>
    {toolbar ? createPortal(buttons, toolbar) : buttons}
    <div data-testid={request ? 'request-context' : undefined}>
      <h1>{request?.question || [name || run.symbol, t('research.deepResearch')].join(' · ')}</h1>
      <div className="td-document-meta">
        <b className="td-badge" data-status={status} role="status">{t(run.decisionProgress?.active && status === 'synthesizing' ? 'lookup.localWait' : 'research.runStatus.' + status)}</b>
        <span>{name && name !== run.symbol ? name : ''} {run.symbol}</span>
        {request && <span><CalendarDays size={15} />{request.cutoff?.replace('T', ' ') ?? t('research.planNow')} · {request.timeZone}</span>}
        <span><Files size={15} />{t('run.saved', { count: run.completedCapabilities.length })}</span>
      </div>
    </div>
    {error && <p role="alert" className="td-run-error">{error}</p>}
    <Approval {...props} />
    {interrupted && <section className="td-run-recovery" data-testid="research-recovery">
      <h2>{t('research.recovery.title', { symbol: run.symbol })}</h2>
      <p>{t('research.recovery.saved', { count: run.completedCapabilities.length })}</p>
      {run.error && <p>{safeCode(run.error) ? t(causes[run.error] ?? 'research.' + run.error, run.error) : t('run.seeTrace')}</p>}
      <div className="td-actions">
        <button className="td-outline" disabled={busy} onClick={onRestart}>{t('research.recovery.restart')}</button>
        {onDiscard && <button className="td-link" disabled={busy} onClick={onDiscard}>{t('research.recovery.discard')}</button>}
      </div>
    </section>}
    <div className="td-doc-tabs">
      <button aria-pressed={!onlySteps} onClick={() => setOnlySteps(false)}>{t('run.progress')}</button>
      <button aria-pressed={onlySteps} onClick={() => setOnlySteps(true)}>{t('run.steps')}
        <small>{t('run.rounds', { count: new Set(run.steps?.map(row => row.round)).size })}</small></button>
      {rows.some(row => row.status === 'success') && <button className="td-link" onClick={() => setCollapsed(!collapsed)}>
        <ListCollapse size={16} />{t(collapsed ? 'run.expand' : 'run.collapse')}
      </button>}
    </div>
    <ol className="td-run-stages" data-testid="run-steps">
      {!onlySteps && !collapsed && <li className="is-done">
        <Check size={14} /><h2>{t('run.plan')}</h2>
        <p>{t(strategyNameKey(run.strategyId ?? request?.strategyId))}
          {request && <> · {t('plan.' + request.mode)} · {request.allowedSources.map(key => t(sourceLabels[key])).join(' / ')}</>}
        </p>
      </li>}
      <li className={status === 'fetching' && !later.length ? 'is-current' : status === 'synthesizing' ? 'is-done' : ''}>
        <div className="td-row">
          <h2>{t('run.evidence')}</h2>
          <span data-testid="run-budget">{usage ? t('run.consumed', { used: usage.toolCalls, limit: limit ?? '—' })
            : t('research.capabilitiesCount', { done: settled.length, planned: rows.length })}</span>
        </div>
        <p>{status === 'queued' ? t('run.queued') : pendingPause ? t('run.pausing') : pause ? t('run.paused') : running
          ? t('run.parallel', { count: running }) : t('research.capabilitiesCount', { done: settled.length, planned: rows.length })}
          {peak > 1 && <> · {t('runTrace.parallel', { count: peak })}</>}
        </p>
        {rows.length > 0 && <div className="td-meter" role="progressbar" aria-label={t('research.dataProgress')}
          aria-valuenow={settled.length} aria-valuemin={0} aria-valuemax={rows.length}>
          <div style={{ width: 100 * settled.length / rows.length + '%' }} />
        </div>}
        <StepList rows={first} onTrace={onTrace} />
      </li>
      {later.length > 0 && <li className={status === 'fetching' ? 'is-current' : ''}>
        <h2>{t('run.followUp')}</h2><StepList rows={later} onTrace={onTrace} />
      </li>}
      {run.decisionProgress && <li className={run.decisionProgress.active ? 'is-current' : 'is-done'} data-testid="decision-progress">
        <h2 data-lane={run.decisionProgress.lane}>
          {run.decisionProgress.lane && run.decisionProgress.lane !== 'initial'
            ? t('lookup.probe') + ' ' + run.decisionProgress.lane
            : t(run.decisionProgress.active ? 'lookup.localWait' : 'lookup.method')}
        </h2>
        <p>{run.plan?.request.options?.decisionRoute && decisionLabel(run.plan.request.options.decisionRoute) + ' · '}
          {t('lookup.measure', { ...run.decisionProgress })}</p>
      </li>}
      {!onlySteps && <li className={status === 'synthesizing' && !run.decisionProgress?.active ? 'is-current' : ''}>
        <h2>{t('research.stageFinish')}</h2>
        <p>{t(cancelled ? 'research.cancelledHint' : interrupted ? 'run.notFinished' : 'research.reportPending')}</p>
      </li>}
    </ol>
    <ProgressSide {...props} />
    <footer className="td-run-id" title={run.id}>{t('research.runId')} · {run.id.slice(-8)}
      {run.revision != null && <> · {t('run.revision', { count: run.revision })}</>}
      {run.recoveryCount != null && <> · {t('run.recovered', { count: run.recoveryCount })}</>}
    </footer>
  </article>;
}
