import React, { useEffect, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  ChartNoAxesCombined, CircleCheck, Database,
  FlaskConical, Globe2, RefreshCw,
} from 'lucide-react';
import { Lab } from '../../evolution/Lab';
import { ReportWorkspace } from './ReportWorkspace';
import type { EvaluationExperiment } from '@finagent/core';
import { activeSymbolAtom, desktopPageAtom, selectedReportAtom } from '../../../atoms';
import { useFinagentClient } from '../../../client';
import type { DesktopIndex } from './useDesktopData';

interface ExpandedProps {
  page: 'graph' | 'lab';
  index: DesktopIndex;
  toolbar?: HTMLDivElement | null;
}

export function ExpandedWorkspace({ page, index, toolbar }: ExpandedProps) {
  const active = useAtomValue(activeSymbolAtom);
  const pinned = useAtomValue(selectedReportAtom);
  const report = pinned
    ? (index.graphReport?.id === pinned.reportId && index.graphReport.symbol === active ? index.graphReport : undefined)
    : index.reports?.find(item => !active || active === item.symbol);
  if (page === 'graph') return <ReportWorkspace key={report?.id} report={report} index={index} toolbar={toolbar} />;
  return <Lab toolbar={toolbar} history={<LabHistory/>}/>;
}

// This is the saved Evaluation Center inventory, not an evolution run.
function LabHistory() {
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
  return <div className="el-history" data-testid="lab-inventory">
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
    </div>
  </div>;
}
