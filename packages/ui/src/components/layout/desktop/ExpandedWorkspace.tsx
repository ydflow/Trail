import React, { useEffect, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  Blocks, BookOpenText, ChartNoAxesCombined, ChevronRight, CircleCheck, Database,
  FileText, FlaskConical, Globe2, LayoutGrid, ListChecks, RefreshCw, ShieldCheck, Sparkle,
} from 'lucide-react';
import type { EvaluationExperiment, ResearchReport } from '@finagent/core';
import { activeSymbolAtom, desktopPageAtom, selectedReportAtom, selectDesktopSymbolAtom } from '../../../atoms';
import { useFinagentClient } from '../../../client';
import type { DesktopIndex } from './useDesktopData';

interface ExpandedProps {
  page: 'graph' | 'lab' | 'methods';
  index: DesktopIndex;
}

export function ExpandedWorkspace({ page, index }: ExpandedProps) {
  const { t } = useTranslation();
  const navigate = useSetAtom(desktopPageAtom);
  const active = useAtomValue(activeSymbolAtom);
  const pinned = useAtomValue(selectedReportAtom);
  const report = pinned
    ? (index.graphReport?.id === pinned.reportId && index.graphReport.symbol === active ? index.graphReport : undefined)
    : index.reports?.find(item => !active || active === item.symbol);
  if (page === 'graph') return <ReportWorkspace key={report?.id} report={report} index={index} />;
  if (page === 'lab') return <LabWorkspace />;
  return <div className="td-expanded" data-testid="desktop-methods">
    <h2><BookOpenText size={26} />{t('navigation.methods')}<span className="td-badge">{t('navigation.unavailable')}</span></h2>
    <p>{t('navigation.methodsMissing')}</p>
    <div className="td-actions">
      <button className="td-primary" onClick={() => navigate('evaluation')}><ChartNoAxesCombined size={16} />{t('navigation.openEvaluation')}</button>
      <button className="td-outline" onClick={() => navigate('skills')}>{t('navigation.viewSkills')}<ChevronRight size={16} /></button>
    </div>
  </div>;
}

// Only display associations persisted on a report section. No impact edges are inferred.
function ReportWorkspace({ report, index }: { report?: ResearchReport; index: DesktopIndex }) {
  const { t, i18n } = useTranslation();
  const navigate = useSetAtom(desktopPageAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const [selected, setSelected] = useState(0);
  const section = report?.sections[selected];
  return <div className="td-expanded" data-testid="desktop-graph">
    <h2><Sparkle className="td-gem" size={28} />{t('navigation.graph')}<span className="td-badge">{t('navigation.unavailable')}</span></h2>
    <p className="td-info-line">
      {report && <><strong>{report.symbol}</strong><time>{new Date(report.generatedAt).toLocaleDateString(i18n.language)}</time></>}
      {t('navigation.graphMissing')}
    </p>
    <div className="td-graph-grid">
      <section className="td-graph-column">
        <h3><span>01</span>{t('navigation.graphSources')}</h3>
        {report?.sections.length ? report.sections.map((item, i) =>
          <button key={item.key} className="td-card" aria-pressed={i === selected} onClick={() => setSelected(i)}>
            <div className="td-row"><FileText size={17} /><strong className="td-flex">{item.title}</strong><ChevronRight size={16} /></div>
            <small>{t('research.evidenceSourceCount', { count: item.evidence.length })}</small>
          </button>) : <div className="td-card">
          <p>{t(index.loading ? 'navigation.pending' : !index.reports || index.incomplete ? 'navigation.loadFailed'
            : report ? 'research.workspace.noEvidence' : 'navigation.emptyArchive')}</p>
          <button className="td-link" onClick={() => navigate('archive')}>{t('navigation.archive')}<ChevronRight size={16} /></button>
        </div>}
      </section>
      <section className="td-graph-column" aria-live="polite">
        <h3><span>02</span>{t('navigation.graphDecision')}</h3>
        {section && <article className="td-card td-judgment">
          <div className="td-row"><strong>{section.title}</strong><span className="td-badge">{t('research.verdict.' + section.verdict)}</span></div>
          <p>{section.summary}</p>
          {section.evidence.map(ref => <div key={ref.runId + ref.claim}>
            <small className="td-source">{ref.capabilityId}</small>
            <p>{ref.claim}</p>
          </div>)}
        </article>}
        <article className="td-card">
          <strong>{t('research.version')}</strong>
          {report ? <>
            <small>{t('research.stance.' + report.stance)} · {t('research.runStatus.' + report.runStatus)}</small>
            <p>{report.summary}</p>
            <button className="td-link" onClick={() => select(report.symbol, 'research', report.id)}>{t('navigation.openResearch')}<ChevronRight size={16} /></button>
          </> : <p>{t(index.loading ? 'navigation.pending' : index.reports && !index.incomplete ? 'navigation.emptyArchive' : 'navigation.loadFailed')}</p>}
        </article>
      </section>
      <section className="td-graph-column">
        <h3><span>03</span>{t('navigation.graphActions')}</h3>
        <div className="td-card">
          <strong className="td-source"><ListChecks size={17} />{t('navigation.reviews')}</strong>
          <button className="td-link" onClick={() => navigate('thesis')}>{t('navigation.quickThesis')}<ChevronRight size={16} /></button>
        </div>
        <div className="td-card td-graph-action">
          <strong className="td-source"><ChartNoAxesCombined size={17} />{t('navigation.continueResearch')}</strong>
          <button className="td-link" onClick={() => navigate('compare')}>{t('navigation.quickCompare')}<ChevronRight size={16} /></button>
          <button className="td-link" onClick={() => navigate('entry')}>{t('navigation.entry')}<ChevronRight size={16} /></button>
        </div>
      </section>
    </div>
  </div>;
}

// This is the saved Evaluation Center inventory, not an evolution run.
function LabWorkspace() {
  const { t, i18n } = useTranslation();
  const { evaluation } = useFinagentClient();
  const navigate = useSetAtom(desktopPageAtom);
  const [revision, refresh] = useState(0);
  const [records, setRecords] = useState<EvaluationExperiment[] | null | undefined>(undefined);
  useEffect(() => {
    let disposed = false;
    async function load() {
      const result = await evaluation?.listExperiments().catch(() => null);
      if (!disposed) setRecords(result?.ok ? result.data : null);
    }
    void load();
    return () => { disposed = true; };
  }, [evaluation, revision]);

  const stats = [
    [FlaskConical, 'evaluation.experiments', records?.length],
    [Database, 'navigation.labFixture', records?.filter(item => item.mode === 'fixture').length],
    [Globe2, 'navigation.labLive', records?.filter(item => item.mode === 'live').length],
    [CircleCheck, 'evaluation.statusCompleted', records?.filter(item => item.status === 'completed').length],
  ] as const;
  return <div className="td-expanded" data-testid="desktop-lab">
    <header className="td-lab-header">
      <div>
        <h2><FlaskConical size={26} />{t('navigation.labHistory')}</h2>
        <p>{t('navigation.labScope')}</p>
      </div>
      <button className="td-primary" onClick={() => navigate('evaluation')}><ChartNoAxesCombined size={16} />{t('navigation.openEvaluation')}</button>
    </header>
    <dl className="td-card td-lab-summary">
      {stats.map(([Icon, key, count]) =>
        <div key={key}><dt><Icon size={16} />{t(key)}</dt><dd>{count ?? '—'}</dd></div>)}
    </dl>
    <div className="td-lab-records">
      <section className="td-card">
        <div className="td-row">
          <h3>{t('evaluation.latestExperiment')}</h3>
          <button className="td-icon" aria-label={t('evaluation.refresh')} disabled={records === undefined}
            onClick={() => { setRecords(undefined); refresh(value => value + 1); }}><RefreshCw size={16} /></button>
        </div>
        {records?.length ? <ul>{records.slice(0, 5).map(item => <li key={item.id} className="td-row">
          <strong>{item.name}</strong>
          <span>{new Date(item.startedAt).toLocaleDateString(i18n.language)}</span>
        </li>)}</ul> : <div role="status" className="td-empty">{t(records === undefined
          ? 'evaluation.loadingExperiments' : records ? 'evaluation.noExperimentsRecorded' : 'evaluation.loadExperimentsFailed')}</div>}
      </section>
      <section className="td-card">
        <div className="td-row"><h3>{t('navigation.lab')}</h3><span className="td-badge">{t('navigation.unavailable')}</span></div>
        <p>{t('navigation.labMissing')}</p>
        <ul className="td-lab-areas">
          <li><Blocks size={17} />{t('navigation.labSearch')}</li>
          <li><LayoutGrid size={17} />{t('navigation.labTuning')}</li>
          <li><ShieldCheck size={17} />{t('navigation.labHoldout')}</li>
        </ul>
      </section>
    </div>
  </div>;
}
