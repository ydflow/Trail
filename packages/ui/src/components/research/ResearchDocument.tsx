import React, { useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, ArrowUpRight, Bookmark, BookOpenCheck, CalendarDays, CircleAlert, Clock3,
  FileText, GitCompare, ListChecks, LockKeyhole, Sparkle, X,
} from 'lucide-react';
import type { ResearchReport, ResearchReportVersion, ResearchRunSummary } from '@finagent/core';
import { ProbeReview } from './ProbeReview';
import { sourceLabels } from './ResearchRequest';
import { DocumentSearch } from '../filings/DocumentSearch';
import { FilingPanel, FilingReferences } from '../filings/FilingReferences';
import { openTrackingAtom, openReviewAtom, agentPanelVisibleAtom, desktopPageAtom, researchDetailAtom, selectDesktopSymbolAtom } from '../../atoms';
import { semanticCapabilityLabelKey } from '../../lib/agentPresentation';
import { MarkdownContent } from '../chat/MarkdownContent';
import { reportBookmarksAtom } from './reportBookmarks';
import { ExportMenu } from './ExportMenu';
import { CheckSummary, NumberReview, isStatementSource, spotTime, StatementSnapshot, useChecks, useReportChecks } from './NumberReview';
import { TushareClose } from '../workspace/TushareData';
import { ResearchReportView } from './ResearchReportView';
import { strategyNameKey } from './StrategyPicker';

function ReportQuestion({ question }: { question: string }) {
  const { t } = useTranslation();
  const title = React.useRef<HTMLHeadingElement>(null);
  const id = React.useId();
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  React.useLayoutEffect(() => {
    const node = title.current!;
    if (expanded) return;
    const measure = () => setClipped(node.scrollHeight > node.clientHeight + 1);
    measure();
    const observer = new window.ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [question, expanded]);
  return <div className="td-report-question">
    <h1 id={id} ref={title} data-expanded={expanded}>{question}</h1>
    {clipped && <button type="button" className="td-link" aria-expanded={expanded} aria-controls={id}
      onClick={() => setExpanded(!expanded)}>{t(expanded ? 'research.collapseQuestion' : 'research.expandQuestion')}</button>}
  </div>;
}

// A local report starts with prose. Leave Markdown headings, links, lists and
// emphasis to the existing renderer rather than cutting through their syntax.
function leadSentence(report: ResearchReport) {
  if (!report.plan) return '';
  const sentences = new Intl.Segmenter(report.locale, { granularity: 'sentence' });
  for (const { segment } of sentences.segment(report.summary)) {
    if (/^(?:[-+]|\d+[.)])?\s/.test(segment) || /[*_`<>#|~\\[\]&@]|https?:|www\./i.test(segment)) return '';
    return segment.trimEnd();
  }
  return '';
}

export function ResearchDocument({ report, previous, run, picker, comparison, save, onConfigure, onRevision }: {
  onRevision: (id: string) => void;
  report: ResearchReport; previous?: ResearchReportVersion; run?: ResearchRunSummary;
  picker: React.ReactNode; comparison: React.ReactNode; save: React.ReactNode; onConfigure: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useSetAtom(desktopPageAtom);
  const track = useSetAtom(openTrackingAtom);
  const review = useSetAtom(openReviewAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const [detail, setDetail] = useAtom(researchDetailAtom);
  const [bookmarks, toggleBookmark] = useAtom(reportBookmarksAtom);
  const [saveError, setSaveError] = useState<string>();
  const bookmarked = bookmarks.has(report.id);
  const bookmarkLabel = t(bookmarked ? 'decisions.unbookmark' : 'decisions.bookmark');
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
  const audit = useChecks(report, onRevision);
  const blocked = report.verification && (report.verification.blocked || audit.checks?.blocked !== false);
  const inspect = (checkId?: string, verification = false) => {
    const first = audit.checks?.claims.find(c => c.status === 'contradicted') ??
      audit.checks?.claims.find(c => c.expected) ?? audit.checks?.claims[0];
    setFull(false);
    showPanel(true);
    setDetail({ reportId: report.id, verification, checkId: checkId ?? first?.id });
  };
  const rows = report.sections.flatMap(section => section.evidence.map(ref => ({ ref, section })));
  const evidenceIndex = focus?.evidenceIndex;
  const refs = report.plan?.request.symbol === report.symbol ? report.plan.request.filingRefs : undefined;
  // The same source can be mounted inline or in the desktop sidebar. Remember
  // the actual opener (including the toolbar shortcut) for this report only.
  const opener = React.useRef<HTMLElement | null>(null);
  const openSource = (source: { filingIndex: number } | { evidenceIndex: number }) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    showPanel(true);
    setDetail({ reportId: report.id, ...source });
  };
  React.useLayoutEffect(() => {
    if (!opener.current) return;
    if (focus?.filingIndex != null || focus?.evidenceIndex != null) {
      const panel = focus.filingIndex != null ? 'filing-viewer' : 'evidence-panel';
      document.querySelector<HTMLElement>(`${inline ? '.td-inline-evidence' : '.td-assistant'} [data-testid="${panel}"]`)?.focus();
    } else {
      if (!detail && document.activeElement === document.body) opener.current.focus();
      opener.current = null;
    }
  }, [focus, detail, inline]);
  const back = () => { setFull(false); setDetail(null); };
  const showProbe = (probe: 'compare' | 'review') => {
    setFull(false); showPanel(true); setDetail({ reportId: report.id, probe });
  };
  if (focus?.probe && report.probeReview && report.retrieval?.probe) return <ProbeReview key={report.id}
    report={report} audit={audit} page={focus.probe} select={showProbe} back={back}
    lookup={() => setDetail({ reportId: report.id, lookup: true })} />;
  if (focus?.lookup && report.retrieval) return <DocumentSearch key={report.id} symbol={report.symbol}
    report={report} claims={audit.checks?.claims} close={back} inspect={id => inspect(id)} />;
  if (focus?.verification && audit.checks) return <NumberReview report={report} picker={picker}
    audit={audit} selected={focus.checkId} back={back} select={id => inspect(id, true)}
    closeSource={focus.checkClosed ? undefined : () => setDetail({ ...focus, checkClosed: true })} />;
  const request = report.plan?.request;
  const lead = leadSentence(report);
  return <article className="td-document td-report" data-testid="research-report" data-report-id={report.id}>
    <header data-testid={request ? 'request-context' : undefined}>
      <div className="td-title">
        {request ? <ReportQuestion key={report.id} question={request.question} /> :
          <h1>{report.symbol} · {t(reviewing ? 'navigation.reviews' : 'navigation.reports')}</h1>}
        {!reviewing && <button className="td-icon" type="button" data-testid="report-bookmark"
          title={bookmarkLabel} aria-label={bookmarkLabel} aria-pressed={bookmarked}
          onClick={() => setSaveError(toggleBookmark(report.id) ? undefined : report.id)}>
          <Bookmark size={18} fill={bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>}
        {!full && !reviewing && !blocked && <ExportMenu report={report} />}
      </div>
      {saveError === report.id && <p role="alert">{t('decisions.bookmarkFailed')}</p>}
      <div className="td-document-meta">
        {request && <strong>{report.symbol}</strong>}
        {picker || <span><Clock3 size={15} />{new Date(report.generatedAt).toLocaleString(i18n.language)}</span>}
        <span>{t(strategyNameKey(report.strategyId ?? run?.strategyId))}</span>
        <span><FileText size={15} />{t('research.evidenceSourceCount', { count: rows.length })}</span>
        <b data-status={report.runStatus} className="td-badge">{t('research.runStatus.' + report.runStatus)}</b>
      </div>
      {request && <div className="td-document-meta">
        <span><CalendarDays size={15} />{request.cutoff?.replace('T', ' ') ?? t('research.planNow')} · {request.timeZone}</span>
        <span><LockKeyhole size={15} />{request.allowedSources.map(source => t(sourceLabels[source])).join(' · ')}</span>
        <button className="td-link" data-testid="open-execution" onClick={() => navigate('execution')}>
          <ListChecks size={16} />{t('research.executionTitle')}
        </button>
      </div>}
    </header>
    {reviewing ? <>
      <div className="td-doc-tabs">
        <strong>{t('research.compareVersions')}</strong>
        <button className="td-link" data-testid="report-review" onClick={() => review({ symbol: report.symbol,
          reportId: report.id, previousId: previous.id })}>{t('navigation.reviews')}</button>
        <button className="td-link" data-testid="report-back" onClick={back}><ArrowLeft size={16} />{t('research.returnReport')}</button>
      </div>
      {comparison}
      <p className="td-muted">{t('research.readOnly')}</p>
    </> : <>
      <div className="td-doc-tabs">
        <button aria-pressed={!full} onClick={back}>{t('research.conclusion')}</button>
        <button data-testid="report-graph" onClick={() => select(report.symbol, 'graph', report.id)}>{t('navigation.graph')}</button>
        <button aria-pressed={full} onClick={() => { setFull(true); setDetail(null); }}>{t('research.fullReport')}</button>
        {report.verification && <button data-testid="open-checks" disabled={!audit.checks}
          onClick={() => inspect(undefined, true)}>{t('checks.title')}
          {audit.checks?.blocked && <b className="tv-bad">{t('checks.blocked')}</b>}</button>}
        {report.retrieval && <button data-testid="report-lookup" onClick={() => {
          showPanel(true); setDetail({ reportId: report.id, lookup: true });
        }}>{t(report.retrieval.decisions ? 'lookup.method' : 'lookup.title')}</button>}
        {!!report.probeReview?.before.length && <button data-testid="report-track"
          onClick={() => track({ symbol: report.symbol, reportId: report.id })}>{t('tracking.title')}</button>}
        {report.probeReview && <button data-testid="open-probe" onClick={() => showProbe('compare')}>{t('lookup.pCompare')}</button>}
        {!!report.probeReview?.before.length && <button data-testid="open-verdict" onClick={() => showProbe('review')}>{t('lookup.pReview')}</button>}
        {previous && <button data-testid="open-comparison" onClick={() => setDetail({ reportId: report.id, previousReportId: previous.id })}>
          <GitCompare size={16} />{t('research.compareVersions')}
        </button>}
        {!full && rows.length > 0 && <button className="td-link" onClick={() => openSource({ evidenceIndex: evidenceIndex ?? 0 })}>
          <BookOpenCheck size={16} />{t('research.sourceCheck')}
        </button>}
      </div>
      {full ? <ResearchReportView report={report} embedded /> : <>
        <section className="td-verdict">
          <h2><Sparkle className="td-gem" size={21} />{report.plan ? lead || t('research.conclusion') : <>
            {t('research.stance.' + report.stance)}
            <span>{t('research.confidence')} {Math.round(report.confidence * 100)}%</span></>}</h2>
          {lead.length < report.summary.length && <MarkdownContent content={report.summary.slice(lead.length)} />}
        </section>
        {report.verification && <CheckSummary report={report} audit={audit} selected={focus?.checkId}
          select={inspect} close={back} />}
        {!!refs?.length && <section className="tf-report-sources">
          <h2><BookOpenCheck size={18} />{t('filings.attached', { count: refs.length })}</h2>
          <p className="tf-hint">{t('filings.boundary')}</p>
          <FilingReferences context="report" symbol={report.symbol} cutoffMs={report.plan?.cutoffMs}
            refs={refs} open={filingIndex => openSource({ filingIndex })} selected={focus?.filingIndex} />
          {inline && focus?.filingIndex != null && <div className="td-inline-evidence">
            <FilingPanel report={report} index={focus.filingIndex} close={() => setDetail(null)} />
          </div>}
        </section>}
        <h2>{t(report.verification ? 'checks.original' : 'research.basis')}</h2>
        <div className="td-claims" data-testid="report-evidence">
          {rows.map(({ ref, section }, index) => <button key={index} aria-pressed={index === evidenceIndex} onClick={() => openSource({ evidenceIndex: index })}>
            <span>{index + 1}</span><strong>{t(semanticCapabilityLabelKey(ref.capabilityId))}</strong>
            <span>{ref.claim || section.summary}</span><ArrowUpRight size={16} />
          </button>)}
          {rows.length === 0 && <p>{t('research.workspace.noEvidence')}</p>}
        </div>
        {inline && evidenceIndex != null && <div className="td-inline-evidence"><EvidencePanel report={report} index={evidenceIndex} /></div>}
        <details className="td-activity">
          <summary>{t('research.record')} · {t('research.capabilityCalls', { count: report.capabilityRuns.length })}</summary>
          {request && <p>{t('research.planSynthesis')} · {new Date(report.generatedAt).toLocaleString(i18n.language)}</p>}
          {run && <p>{t('research.runId')} · {run.id}</p>}
          <p>{t('research.reportId')} · {report.id}</p>
          {report.capabilityRuns.map(item => <p key={item.runId}>
            {t(semanticCapabilityLabelKey(item.capabilityId))} · {t(item.status === 'success' ? 'research.collected' : 'research.gap')} · {item.runId}
          </p>)}
        </details>
      </>}
      {!blocked && save}
      <button className="td-link" onClick={onConfigure}>{t('research.configure')}<ArrowUpRight size={15} /></button>
    </>}
  </article>;
}

export function EvidencePanel({ report, index }: { report: ResearchReport; index: number }) {
  const { t, i18n } = useTranslation();
  const setDetail = useSetAtom(researchDetailAtom);
  const checks = useReportChecks(report);
  const ref = report.sections.flatMap(section => section.evidence)[index];
  if (!ref) return null;
  const source = report.capabilityRuns.find(item => item.runId === ref.runId && item.capabilityId === ref.capabilityId);
  const material = report.materials?.find(item => item.runId === ref.runId);
  // Use the archived operands, never the draft, a live quote, or another
  // capability's inputs to a derived metric (e.g. a P/E calculation).
  const facts = checks && material && source?.status === 'success' ? checks.claims.flatMap(check => {
    if (check.section == null || !report.sections[check.section]?.evidence.includes(ref)) return [];
    const field = check.sources.find(s => s.field === check.field && s.symbol === report.symbol &&
      s.runId === ref.runId && s.version === material.digest && s.provider === source.provider &&
      s.fetchedAt === ref.fetchedAt && s.value && Number.isFinite(Number(s.value)) && s.unit);
    if (!field) return [];
    // The run time cannot describe different fiscal periods within one report.
    const statement = isStatementSource(field);
    const at = statement ? undefined : field.basis === 'spot' ? spotTime(field) : source.marketTime;
    return [{ field, at, statement, status: check.status }];
  }) : [];
  const daily = source?.provider === 'tushare' &&
    ['market.quote', 'market.kline', 'market.capitalFlow', 'company.valuation'].includes(ref.capabilityId);
  return <section className="td-evidence" data-testid="evidence-panel" tabIndex={-1}
    onKeyDown={event => { if (event.key === 'Escape') setDetail(null); }}>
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
      {!!facts.length && <h3>{t('checks.snapshot')}</h3>}
      {facts.map(({ field, at, statement, status }, i) => <div key={i} data-testid="evidence-snapshot">
        {field.basis === 'spot' && at == null && <small>{t('research.noTime')}</small>}
        {at != null && at > 0 && Number.isFinite(new Date(at).getTime()) && at !== facts[i - 1]?.at &&
          (daily ? <TushareClose timestamp={at / 1000} /> :
            <small>{t('agent.blocks.asOf', {
              time: new Date(at).toLocaleString(i18n.language, { timeZone: report.plan?.request.timeZone ?? 'UTC' }),
            })}</small>)}
        {statement ? <StatementSnapshot source={field} /> : <div className="td-row">
          <span>{t('checks.' + (daily && field.field === 'lastPrice' ? 'close' : field.field))}</span>
          <strong>{field.value} {field.unit}</strong>
        </div>}
        {status === 'contradicted' && <small role="alert">{t('checks.mismatch')}</small>}
      </div>)}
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
