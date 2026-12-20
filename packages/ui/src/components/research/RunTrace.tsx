import React, { useEffect, useState } from 'react';
import type { ResearchReport, ResearchRunStep, ResearchRunSummary } from '@finagent/core';
import { decisionLabel } from '@finagent/core';
import { useTranslation } from 'react-i18next';
import {
  ChevronRight, Clock, Download, FileText, GitCompare, ListFilter, PanelRightClose, PanelRightOpen, ShieldCheck, Waypoints,
} from 'lucide-react';
import { semanticCapabilityLabelKey } from '../../lib/agentPresentation';
import { Dialog } from '../primitives/Dialog';
import { useActiveTime } from './useActiveTime';
import { downloadFile } from './downloadFile';
import { PlanIdentity, RequestContext } from './ResearchRequest';
import {
  type Filter, type TraceSource, eventLabels, filteredSteps, filters, peakConcurrency, projectTrace,
  publicLog, recoveryEvents, safeCode, stepStatus,
} from './runLog';

type Trace = ReturnType<typeof projectTrace>;
const elapsed = (ms: number) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
const clock = (time: number) => new Date(time).toTimeString().slice(0, 8);
const seconds = (ms: number) => Number((ms / 1000).toFixed(3));
const stateKey = (step: ResearchRunStep) => 'runTrace.' + stepStatus(step);
export const causes: Record<string, string> = {
  SOURCE_TIMEOUT: 'runTrace.timeout', RETRIEVAL_FAILED: 'runTrace.errorSource', SOURCE_UNAVAILABLE: 'runTrace.errorSource',
  PERMISSIONS: 'runTrace.eventPermissions', IDENTITY_CHANGED: 'research.RESEARCH_PLAN_CHANGED',
  MODEL_UNAVAILABLE: 'research.RESEARCH_MODEL_UNAVAILABLE', UNCERTAIN: 'runTrace.unknownError',
  BUDGET: 'runTrace.eventBudget', CANCELLED: 'runTrace.cancelled',
};

function Metrics({ trace }: { trace: Trace }) {
  const { t } = useTranslation();
  const active = useActiveTime(trace.summary);
  const format = (value: number | undefined, time: boolean) => {
    if (value == null) return '—';
    if (!time) return value;
    return value < 1000 ? value + ' ms' : elapsed(value);
  };
  return <div className="tt-meters">
    {(['wallClockMs', 'toolCalls', 'modelCalls'] as const).map((key, index) => {
      const current = key === 'wallClockMs' ? active ?? trace.usage[key] : trace.usage[key];
      const total = trace.limits[key];
      return <div key={key}>
        <div className="td-row"><span>{t('runTrace.' + ['active', 'tools', 'models'][index])}</span>
          <span><strong>{format(current, index === 0)}</strong> / {format(total, index === 0)}</span>
        </div>
        <div className="tt-track">{current != null && !!total &&
          <span style={{ width: Math.min(100, 100 * current / total) + '%' }} />}</div>
      </div>;
    })}
  </div>;
}

function Timeline({ trace, choose }: { trace: Trace; choose: (id: string) => void }) {
  const { t } = useTranslation();
  const { steps, start, end } = trace;
  if (trace.legacy) return <p>{t('runTrace.legacy')}</p>;
  if (!steps.length) return <p>{t('runTrace.empty')}</p>;
  const span = Math.max(1, end - start);
  const groups = [...new Set(steps.map(step => step.capabilityId))];
  const peak = peakConcurrency(steps, end);
  return <>
    <div className="td-row tt-title"><h3>{t('runTrace.title')}</h3>
      <span>{peak ? t('runTrace.parallel', { count: peak }) : t('runTrace.count', { count: steps.length })}</span>
    </div>
    <div className="tt-timeline">
      <div className="tt-axis">{[0, 1, 2, 3, 4].map(i =>
        <span key={i}>{span < 10_000 ? Math.round(span * i / 4) + ' ms' : elapsed(span * i / 4)}</span>)}</div>
      {groups.map(group => {
        const batch = steps.filter(s => s.capabilityId === group);
        const branch = batch[0].branch;
        const unknown = batch.some(step => step.status === 'unknown');
        const duration = batch.reduce((total, step) => total + Math.max(0, (step.finishedAt ?? end) - step.startedAt), 0);
        return <React.Fragment key={group}>
          <strong data-branch={branch}>{t(semanticCapabilityLabelKey(group))}</strong>
          <div className="tt-lanes" data-branch={branch}>
            {batch.map(step => {
              const left = Math.min(99.5, Math.max(0, (step.startedAt - start) / span * 100));
              const width = Math.max(0, ((step.finishedAt ?? end) - step.startedAt) / span * 100);
              const title = t(semanticCapabilityLabelKey(step.capabilityId)) + ' · ' +
                t('runTrace.round', { count: step.round }) + ' · ' + t(stateKey(step));
              return <div key={step.id}>
                <button style={{ left: left + '%', width: width + '%' }} data-result={stepStatus(step)}
                  title={title} aria-label={title} onClick={() => choose(step.id)} />
              </div>;
            })}
          </div>
          <span>{unknown ? t('runTrace.unverified') : t('runTrace.seconds', { seconds: seconds(duration) })}</span>
        </React.Fragment>;
      })}
    </div>
  </>;
}

function StepDetails({ step, trace }: { step?: ResearchRunStep; trace: Trace }) {
  const { t } = useTranslation();
  if (!step) return <p>{t('runTrace.empty')}</p>;
  const { report, plan } = trace;
  const material = report?.materials?.find(item => item.runId === step.runId);
  const reference = report?.sections.flatMap(section => section.evidence).find(item => item.runId === step.runId);
  const code = safeCode(step.error);
  const reason = code ? t(causes[code] ?? 'research.' + code, t('runTrace.withheld'))
    : t(step.error ? 'runTrace.withheld' : step.status === 'running' ? 'runTrace.inFlight' : 'research.executionGap');
  const newer = trace.steps.some(s => s.capabilityId === step.capabilityId && s.round > step.round);
  return <>
    <div className="td-actions">
      <span className="tt-status" data-result={stepStatus(step)}>{t(stateKey(step))}</span>
      {!trace.legacy && <small>{clock(step.startedAt)}</small>}
      {code && <small>{code}</small>}
    </div>
    <h3>{t(semanticCapabilityLabelKey(step.capabilityId))}</h3>
    {step.status === 'success'
      ? <p>{reference?.summary ?? t('research.collected')}</p>
      : <p>{reason}</p>}
    <article className="td-card">
      <b><FileText size={16} />{step.capabilityId}</b>
      <dl>
        <dt>{t('navigation.ticker')}</dt><dd>{plan?.request.symbol ?? trace.summary?.symbol ?? report?.symbol}</dd>
        <dt>{t('research.planTime')}</dt><dd>{plan?.request.cutoff?.replace('T', ' ') ?? t('research.planNow')}</dd>
        {!trace.legacy && <>
          <dt>{t('runTrace.branch')}</dt><dd>{t('plan.' + step.branch, step.branch)}</dd>
          <dt>{t('runTrace.started')}</dt><dd>{clock(step.startedAt)}</dd>
          <dt>{t(step.status === 'unknown' ? 'runTrace.detected' : 'runTrace.finished')}</dt><dd>{step.finishedAt ? clock(step.finishedAt) : '—'}</dd>
        </>}
      </dl>
    </article>
    {newer && <p>{t('runTrace.newer')}</p>}
    {!trace.legacy && <><b>{t('runTrace.step')} · {t('runTrace.round', { count: step.round })}</b>
      <p>{step.id}</p></>}
    {step.runId && <><b>{t('research.executionCall')}</b><p>{step.runId}</p></>}
    {material && <><b>{t('research.executionSource')}</b><p>{material.digest}</p></>}
    {report && <><b>{t('research.reportId')}</b><p>{report.id}</p></>}
  </>;
}

function TraceView({ source, onBack, initialStepId }: {
  source: TraceSource; onBack: () => void; initialStepId?: string;
}) {
  const { t } = useTranslation();
  const [selected, select] = useState(initialStepId);
  const [filter, setFilter] = useState<Filter>('all');
  const [followUp, toggleFollowUp] = useState(false);
  const [log, showLog] = useState(false);
  const [hidden, hide] = useState(false);
  const [exportError, failed] = useState(false);
  const [now, tick] = useState(Date.now);
  const trace = projectTrace(source, now);
  const { plan, report, summary, steps, events } = trace;
  const running = summary && ['fetching', 'synthesizing', 'recovering'].includes(summary.status);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => tick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  const visible = filteredSteps(steps, filter, followUp);
  const reused = report && !trace.legacy ? report.capabilityRuns.filter(run => run.status === 'success' &&
    !steps.some(step => step.runId === run.runId)) : [];
  const current = visible.find(step => step.id === selected) ?? visible[0];
  function choose(id: string, reset = false) {
    select(id);
    hide(false);
    if (reset) { setFilter('all'); toggleFollowUp(false); }
  }
  const history = events.filter(e => recoveryEvents.has(e.type));
  const records = [
    ...visible.map(step => ({ at: step.finishedAt ?? step.startedAt, step })),
    ...events.filter(event => !followUp && !['dispatch', 'step'].includes(event.type) &&
      (filter === 'all' || (filter === 'recovery' && recoveryEvents.has(event.type)) ||
       (filter === 'blocked' && ['declined', 'approval_requested'].includes(event.type))))
      .map(event => ({ at: event.at, event })),
  ].sort((a, b) => a.at - b.at);
  const eventTitle = (type: string) => t('runTrace.event' + (Object.hasOwn(eventLabels, type) ? eventLabels[type] : 'Other'));
  const json = () => JSON.stringify(publicLog(trace), null, 2);
  function save() {
    try {
      failed(!downloadFile('trail-execution.json', json(), 'application/json;charset=utf-8'));
    } catch { failed(true); }
  }
  return <div className="td-plan td-trace" data-testid="execution-record" data-hidden={hidden}>
    <section>
      <header className="tt-bar">
        <span>{t('navigation.tasks')}</span><ChevronRight size={15} /><b>{t('research.executionTitle')}</b>
        <span className="td-flex" />
        <button aria-pressed={followUp} data-testid="trace-scope" disabled={!steps.some(s => s.round > 1)}
          onClick={() => toggleFollowUp(!followUp)}><GitCompare size={15} />{t('runTrace.scope')}</button>
        <button data-testid="trace-export" onClick={save}><Download size={15} />{t('runTrace.export')}</button>
        <button className="td-outline" data-testid="execution-back" onClick={onBack}>
          <FileText size={15} />{t(report ? 'research.returnReport' : 'runTrace.working')}</button>
        {hidden && <button aria-label={t('runTrace.details')} onClick={() => hide(false)}><PanelRightOpen size={17} /></button>}
      </header>
      {exportError && <p role="alert">{t('runTrace.error')}</p>}
      {plan ? <RequestContext plan={plan}>
        <span className="tt-status" data-result={trace.status}>{t('research.runStatus.' + trace.status)}</span>
        <span><Clock size={14} />{trace.legacy ? '—' : clock(trace.start) + ' – ' + clock(trace.end)}</span>
      </RequestContext> : <h2>{source.symbol} · {t('research.runStatus.' + trace.status)}</h2>}
      <Metrics trace={trace} />
      {report?.retrieval?.decisions && <details className="tt-reused" data-testid="trace-decisions">
        <summary>{t('lookup.method')} · {t('lookup.measure', { ...report.decisionProgress })}</summary>
        {report.retrieval.decisions.steps.map(step => <p key={step.lane + step.round}>
          {step.lane === 'initial' ? t('lookup.round', { count: step.round }) : t('lookup.probe') + ' ' + step.lane}
          {' · '}{step.state === 'interrupted' ? '—' : step.elapsedMs + ' ms'} · {
            step.state === 'judged' && report.plan?.request.options?.decisionRoute ? decisionLabel(report.plan.request.options.decisionRoute) :
            t('lookup.' + (step.state === 'judged' ? 'local' : step.state === 'pending' ? 'localWait' : step.state))}
        </p>)}
      </details>}
      {reused.length > 0 && <details className="tt-reused">
        <summary>{t('runTrace.reused', { count: reused.length })}</summary>
        {reused.map(item => <p key={item.runId}>{t(semanticCapabilityLabelKey(item.capabilityId))} · {item.runId}
          <br />{report?.materials?.find(m => m.runId === item.runId)?.digest}</p>)}
      </details>}
      <Timeline trace={trace} choose={id => choose(id, true)} />
      <div className="td-row tt-title">
        <h3>{t('runTrace.events')}</h3>
        <span className="td-flex" />
        <label><ListFilter size={15} />{t('runTrace.filter')}
          <select data-testid="trace-filter" value={filter} onChange={e => setFilter(e.target.value as Filter)}>
            {filters.map(value => <option key={value} value={value}>{t('runTrace.' + value)}</option>)}
          </select></label>
        <button className="td-link" data-testid="trace-log" onClick={() => showLog(true)}>{t('runTrace.log')}<ChevronRight size={14} /></button>
      </div>
      <div className="tt-events">
        {!records.length && <p>{t('runTrace.empty')}</p>}
        {records.map((record, i) => {
          if ('event' in record) {
            const { event } = record;
            const code = safeCode(event.code);
            return <div key={'event-' + i}>
              <time>{clock(event.at)}</time><strong>{eventTitle(event.type)}</strong>
              <span>{code && t(causes[code] ?? 'research.' + code, code)}</span>
              <small>{t('runTrace.recorded')}</small>
            </div>;
          }
          const { step } = record;
          return <button key={step.id} data-testid={'trace-step-' + step.id}
            data-status={step.status} data-round={step.round} data-branch={step.branch}
            aria-pressed={current?.id === step.id && !hidden} onClick={() => choose(step.id)}>
            <time>{trace.legacy ? '—' : clock(record.at)}</time>
            <strong>{t(semanticCapabilityLabelKey(step.capabilityId))}</strong>
            <span>{step.capabilityId}{!trace.legacy && ' · ' + t('runTrace.round', { count: step.round })}</span>
            <small className="tt-status" data-result={stepStatus(step)}>{t(stateKey(step))}</small>
            <ChevronRight size={14} />
          </button>;
        })}
      </div>
      {plan && <PlanIdentity plan={plan} />}
    </section>
    {!hidden && <aside>
      <header className="tt-bar"><ShieldCheck size={17} /><b>{t('runTrace.details')}</b><span className="td-flex" />
        <button aria-label={t('common.closeDialog')} onClick={() => hide(true)}><PanelRightClose size={17} /></button>
      </header>
      <StepDetails step={current} trace={trace} />
      {!!history.length && <details className="tt-history" open>
        <summary><Waypoints size={16} />{t('runTrace.restored')} · {history.length}</summary>
        {history.map((event, i) => <div className="td-row" key={i}>
          <time>{clock(event.at)}</time>{eventTitle(event.type)}
        </div>)}
      </details>}
    </aside>}
    {log && <Dialog open title={t('runTrace.log')} onClose={() => showLog(false)}>
      <p>{t('runTrace.safe')}</p>
      <pre data-testid="trace-log-content" className="tt-json">{json()}</pre>
      <button data-testid="trace-log-close" className="td-primary" onClick={() => showLog(false)}>{t('common.closeDialog')}</button>
    </Dialog>}
  </div>;
}

export function RunTrace({ summary, ...props }: {
  summary: ResearchRunSummary; onBack: () => void; initialStepId?: string;
}) {
  return <TraceView key={summary.id} source={summary} {...props} />;
}

export function ExecutionRecord({ report, onBack }: { report: ResearchReport; onBack: () => void }) {
  return <TraceView key={report.id} source={report} onBack={onBack} />;
}
