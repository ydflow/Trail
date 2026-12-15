import React, { useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, ArrowUpRight, BookOpenCheck, Check, Circle, CircleAlert, CircleCheck, Clock3,
  FileText, GitCompare, ListChecks, LoaderCircle, Sparkle, X,
} from 'lucide-react';
import type { ResearchReport, ResearchReportVersion, ResearchRunSummary } from '@finagent/core';
import { RequestContext } from './ResearchRequest';
import { agentPanelVisibleAtom, desktopPageAtom, researchDetailAtom } from '../../atoms';
import { semanticCapabilityLabelKey } from '../../lib/agentPresentation';
import { MarkdownContent } from '../chat/MarkdownContent';
import { ExportMenu } from './ExportMenu';
import { ResearchReportView } from './ResearchReportView';
import { strategyNameKey } from './StrategyPicker';

export function ResearchProgress({ run, error, busy, onCancel, onRetry }: {
  run: ResearchRunSummary; error: string | null; busy: boolean;
  onCancel: () => Promise<void>; onRetry: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [stopping, setStopping] = useState(false);
  const cancelled = run.status === 'cancelled';
  const capabilities = run.plannedCapabilities;
  const settled = new Set([...run.completedCapabilities, ...run.failedCapabilities]);
  const done = capabilities.filter(id => settled.has(id)).length;
  const synthesizing = run.status === 'synthesizing';
  return <article className="td-document" data-testid="research-progress" data-run-id={run.id}>
    <div className="td-title">
      <h1>{run.symbol} · {t('research.deepResearch')}</h1>
      {cancelled ? <button className="td-primary" data-testid="retry-research" disabled={busy} onClick={onRetry}>
        {t('research.retryRun')}
      </button> : <button className="td-outline" disabled={busy || stopping} data-testid="cancel-research"
        onClick={async () => { setStopping(true); try { await onCancel(); } finally { setStopping(false); } }}>
        <X size={15} />{t('research.cancelRun')}
      </button>}
    </div>
    <div className="td-document-meta">
      <b className="td-badge" role="status">{t('research.runStatus.' + run.status)}</b>
      <span><Clock3 size={15} />{new Date(run.startedAt).toLocaleString(i18n.language)}</span>
      <span>{t(strategyNameKey(run.strategyId))}</span>
    </div>
    {run.plan && <RequestContext plan={run.plan} />}
    {error && <p role="alert">{error}</p>}
    <div className="td-doc-tabs"><strong>{t('research.stages.label')}</strong></div>
    <ol className="td-run-steps">
      <li><Check size={17} /><h2>{t('research.stagePlan')}</h2><p>{t(strategyNameKey(run.strategyId))}</p></li>
      <li className={!synthesizing && !cancelled ? 'is-current' : ''}>
        <ListChecks size={17} />
        <div className="td-row"><h2>{t('research.stageFetch')}</h2>
          {capabilities.length > 0 && <span>{t('research.capabilitiesCount', { done, planned: capabilities.length })}</span>}
        </div>
        {capabilities.length > 0 && <>
          <div className="td-meter" role="progressbar" aria-label={t('research.dataProgress')}
            aria-valuenow={done} aria-valuemin={0} aria-valuemax={capabilities.length}>
            <div style={{ width: 100 * done / capabilities.length + '%' }} />
          </div>
          <div className="td-source-rows">
            {capabilities.map(id => {
              const success = run.completedCapabilities.includes(id);
              const failed = run.failedCapabilities.includes(id);
              const Icon = success ? CircleCheck : failed ? CircleAlert : cancelled ? Circle : LoaderCircle;
              return <div key={id} className="td-source-row">
                <span className="td-tile"><Icon size={18} className={!cancelled && !settled.has(id) ? 'motion-safe:animate-spin' : ''} /></span>
                <div><strong>{t(semanticCapabilityLabelKey(id))}</strong><small>{id}</small></div>
                <b className="td-badge" data-status={success ? 'completed' : failed ? 'failed' : undefined}>
                  {t(success ? 'research.collected' : failed ? 'research.gap' : cancelled ? 'research.runStatus.cancelled' : 'research.waiting')}
                </b>
              </div>;
            })}
          </div>
        </>}
      </li>
      <li className={synthesizing ? 'is-current' : ''}><FileText size={17} />
        <h2>{t('research.stageFinish')}</h2><p>{t(cancelled ? 'research.cancelledHint' : 'research.reportPending')}</p>
      </li>
    </ol>
    <small className="td-run-id">{t('research.runId')} · {run.id}</small>
  </article>;
}

export function ResearchDocument({ report, previous, run, picker, comparison, save, onConfigure }: {
  report: ResearchReport; previous?: ResearchReportVersion; run?: ResearchRunSummary;
  picker: React.ReactNode; comparison: React.ReactNode; save: React.ReactNode; onConfigure: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useSetAtom(desktopPageAtom);
  const [detail, setDetail] = useAtom(researchDetailAtom);
  const [full, setFull] = useState(false);
  const [inline, setInline] = useState(false);
  React.useEffect(() => {
    const query = window.matchMedia('(max-width: 1119px)');
    const resize = () => setInline(query.matches);
    resize();
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  const showPanel = useSetAtom(agentPanelVisibleAtom);
  const focus = detail?.reportId === report.id ? detail : null;
  const reviewing = !!previous && previous.id === focus?.previousReportId;
  const rows = report.sections.flatMap(section => section.evidence.map(ref => ({ ref, section })));
  const evidenceIndex = focus?.evidenceIndex;
  const open = (index: number) => {
    showPanel(true);
    setDetail({ reportId: report.id, evidenceIndex: index });
    if (inline) requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('.td-inline-evidence [data-testid="evidence-panel"]')?.focus();
    });
  };
  const back = () => { setFull(false); setDetail(null); };
  return <article className="td-document" data-testid="research-report" data-report-id={report.id}>
    <div className="td-title">
      <h1>{report.symbol} · {t(reviewing ? 'navigation.reviews' : 'navigation.reports')}</h1>
      {picker}
      {!full && !reviewing && <ExportMenu report={report} />}
    </div>
    <div className="td-document-meta">
      <span>{t(strategyNameKey(report.strategyId ?? run?.strategyId))}</span>
      <span><Clock3 size={15} />{new Date(report.generatedAt).toLocaleString(i18n.language)}</span>
      <span><FileText size={15} />{t('research.evidenceSourceCount', { count: rows.length })}</span>
      <b data-status={report.runStatus} className="td-badge">{t('research.runStatus.' + report.runStatus)}</b>
    </div>
    {report.plan && <RequestContext plan={report.plan}>
      <button className="td-link" data-testid="open-execution" onClick={() => navigate('execution')}>
        <ListChecks size={16} />{t('research.executionTitle')}
      </button>
    </RequestContext>}
    {reviewing ? <>
      <div className="td-doc-tabs">
        <strong>{t('research.compareVersions')}</strong>
        <button className="td-link" data-testid="report-back" onClick={back}><ArrowLeft size={16} />{t('research.returnReport')}</button>
      </div>
      {comparison}
      <p className="td-muted">{t('research.readOnly')}</p>
    </> : <>
      <div className="td-doc-tabs">
        <button aria-pressed={!full} onClick={back}>{t('research.conclusion')}</button>
        <button aria-pressed={full} onClick={() => { setFull(true); setDetail(null); }}>{t('research.fullReport')}</button>
        {previous && <button data-testid="open-comparison" onClick={() => setDetail({ reportId: report.id, previousReportId: previous.id })}>
          <GitCompare size={16} />{t('research.compareVersions')}
        </button>}
        {!full && rows.length > 0 && <button className="td-link" onClick={() => open(evidenceIndex ?? 0)}>
          <BookOpenCheck size={16} />{t('research.sourceCheck')}
        </button>}
      </div>
      {full ? <ResearchReportView report={report} embedded /> : <>
        <section className="td-verdict">
          <h2><Sparkle className="td-gem" size={21} />{report.plan ? t('research.planSynthesis') : <>
            {t('research.stance.' + report.stance)}
            <span>{t('research.confidence')} {Math.round(report.confidence * 100)}%</span></>}</h2>
          <MarkdownContent content={report.summary} />
        </section>
        <h2>{t('research.basis')}</h2>
        <div className="td-claims" data-testid="report-evidence">
          {rows.map(({ ref, section }, index) => <button key={index} aria-pressed={index === evidenceIndex} onClick={() => open(index)}>
            <span>{index + 1}</span><strong>{t(semanticCapabilityLabelKey(ref.capabilityId))}</strong>
            <span>{ref.claim || section.summary}</span><ArrowUpRight size={16} />
          </button>)}
          {rows.length === 0 && <p>{t('research.workspace.noEvidence')}</p>}
        </div>
        {inline && evidenceIndex != null && <div className="td-inline-evidence"><EvidencePanel report={report} index={evidenceIndex} /></div>}
        <details className="td-activity">
          <summary>{t('research.record')} · {t('research.capabilityCalls', { count: report.capabilityRuns.length })}</summary>
          {run && <p>{t('research.runId')} · {run.id}</p>}
          <p>{t('research.reportId')} · {report.id}</p>
          {report.capabilityRuns.map(item => <p key={item.runId}>
            {t(semanticCapabilityLabelKey(item.capabilityId))} · {t(item.status === 'success' ? 'research.collected' : 'research.gap')} · {item.runId}
          </p>)}
        </details>
      </>}
      {save}
      <button className="td-link" onClick={onConfigure}>{t('research.configure')}<ArrowUpRight size={15} /></button>
    </>}
  </article>;
}

export function EvidencePanel({ report, index }: { report: ResearchReport; index: number }) {
  const { t, i18n } = useTranslation();
  const setDetail = useSetAtom(researchDetailAtom);
  const ref = report.sections.flatMap(section => section.evidence)[index];
  if (!ref) return null;
  const source = report.capabilityRuns.find(item => item.runId === ref.runId && item.capabilityId === ref.capabilityId);
  return <section className="td-evidence" data-testid="evidence-panel" tabIndex={-1}>
    <div className="td-row">
      <h2><BookOpenCheck size={19} />{t('research.sourceCheck')}</h2>
      <button className="td-icon" aria-label={t('common.close')} onClick={() => setDetail(null)}><X size={17} /></button>
    </div>
    <div className="td-evidence-source">
      <FileText size={23} />
      <div><strong>{t(semanticCapabilityLabelKey(ref.capabilityId))}</strong>
        <small>{report.symbol} · {source?.provider || t('research.unknownSource')}</small></div>
    </div>
    <article>
      <h3>{t('research.reference', { number: index + 1 })}</h3>
      <p>{ref.claim}</p>
      {ref.summary && <><h3>{t('research.result')}</h3><p>{ref.summary}</p></>}
    </article>
    <dl>
      <dt>{t('research.fetched')}</dt>
      <dd>{Number.isFinite(ref.fetchedAt) ? new Date(ref.fetchedAt).toLocaleString(i18n.language) : t('research.noTime')}</dd>
      <dt>{t('research.workspace.source')}</dt><dd>{ref.capabilityId}</dd>
      <dt>{t('research.capRun')}</dt><dd>{ref.runId}</dd>
      <dt>{t('research.reportId')}</dt><dd>{report.id}</dd>
    </dl>
    {!source && <p role="alert">{t('research.unmatched')}</p>}
    <p className="td-source-gap"><CircleAlert size={16} />{t('research.missingText')}</p>
  </section>;
}
