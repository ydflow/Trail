import React, { useEffect, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  Blocks, BookOpenText, ChartNoAxesCombined, ChevronRight, CircleCheck, Database,
  FlaskConical, Globe2, LayoutGrid, RefreshCw, ShieldCheck,
} from 'lucide-react';
import { ReportWorkspace } from './ReportWorkspace';
import type { EvaluationExperiment } from '@finagent/core';
import { activeSymbolAtom, desktopPageAtom, selectedReportAtom } from '../../../atoms';
import { useFinagentClient } from '../../../client';
import type { DesktopIndex } from './useDesktopData';

interface ExpandedProps {
  page: 'graph' | 'lab' | 'methods';
  index: DesktopIndex;
  toolbar?: HTMLDivElement | null;
}

export function ExpandedWorkspace({ page, index, toolbar }: ExpandedProps) {
  const { t } = useTranslation();
  const navigate = useSetAtom(desktopPageAtom);
  const active = useAtomValue(activeSymbolAtom);
  const pinned = useAtomValue(selectedReportAtom);
  const report = pinned
    ? (index.graphReport?.id === pinned.reportId && index.graphReport.symbol === active ? index.graphReport : undefined)
    : index.reports?.find(item => !active || active === item.symbol);
  if (page === 'graph') return <ReportWorkspace key={report?.id} report={report} index={index} toolbar={toolbar} />;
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
