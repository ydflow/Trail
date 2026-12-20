import React, { useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Bell, ChartNoAxesColumn, Check, FileSearch, GitFork, NotebookPen, Rows3, Waypoints } from 'lucide-react';
import { activeSymbolAtom, desktopPageAtom, selectedReportAtom, selectDesktopSymbolAtom, workspaceRefreshAtom } from '../../../atoms';
import { startResearchAtom } from './NewResearch';
import { Gem } from './SampleDesk';
import { SampleLink, WorkspaceStatus } from './WorkspaceStart';
import type { DesktopIndex } from './useDesktopData';

// These are research questions, not derived data. Only the question enters the draft.
const topics = {
  cash: ['income', 'flow'],
  profit: ['income', 'income'],
  inventory: ['balance', 'income'],
} as const;

export function GraphStart({ index, failed, retry }: { index: DesktopIndex; failed: boolean; retry: () => void }) {
  const { t, i18n } = useTranslation();
  const active = useAtomValue(activeSymbolAtom);
  const pinned = useAtomValue(selectedReportAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const go = useSetAtom(desktopPageAtom);
  const reload = useSetAtom(workspaceRefreshAtom);
  const [draft, start] = useAtom(startResearchAtom);
  const [topic, choose] = useState<keyof typeof topics>('cash');
  const tr = (key: string) => t('workspaceStart.' + key);
  const question = tr(topic + 'Question');
  const available = index.reports?.filter(r => r.id !== pinned?.reportId);
  const missing = !!pinned && (index.graphReport?.id !== pinned.reportId || pinned.symbol !== active);
  const broken = !index.reports || index.incomplete || failed || missing;
  if (index.loading) return <WorkspaceStatus/>;
  if (broken) return <WorkspaceStatus error={failed ? t('judgment.different') : tr(missing ? 'graphGone' : 'graphFailed')}
    detail={tr('graphAgain')} retry={failed ? retry : () => reload(n => n + 1)}>
    <button className="td-outline" onClick={() => go('archive')}>{t('navigation.archive')}</button>
  </WorkspaceStatus>;

  return <section className="gs" data-testid="graph-start">
    <div className="gs-heading">
      <div>
        <h2><Gem/>{tr('firstGraph')}</h2>
        <p>{active ? t('workspaceStart.graphSymbol', { symbol: active }) : tr('graphIntro')}</p>
      </div>
      <div className="td-actions">
        {!!index.runs?.length && <button className="td-link" onClick={() => go('tasks')}>{tr('graphRuns')}</button>}
        <SampleLink/>
      </div>
    </div>
    {!!available?.length && <div className="gs-recent" data-testid="graph-recent">
      <strong>{tr('graphRecent')}</strong>
      {available.slice(0, 3).map(report => <button key={report.id} className="td-outline" title={report.summary}
        onClick={() => select(report.symbol, 'graph', report.id)}>
        <Waypoints size={15}/>{report.symbol} <time>{new Date(report.generatedAt).toLocaleDateString(i18n.language)}</time>
      </button>)}
      <button className="td-link" onClick={() => go('archive')}>{t('navigation.archive')}<ArrowUpRight size={14}/></button>
    </div>}
    <div className="gs-board">
      <div className="gs-switch" role="group" aria-label={tr('graphSelect')}>
        {(Object.keys(topics) as (keyof typeof topics)[]).map(key => <button key={key} aria-pressed={key === topic}
          data-testid={'graph-topic-' + key} onClick={() => choose(key)}>{topic === key && <Check size={15}/>}{tr(key)}</button>)}
      </div>
      <div className="gs-map" aria-live="polite">
        <div className="gs-col">
          <h3><span>01</span>{tr('graphSources')}</h3>
          {topics[topic].map((source,i) => <div className="gs-node" key={i}>
            <i>{i ? <Rows3/> : <ChartNoAxesColumn/>}</i>
            <div><small>{tr(source)}</small><strong>{tr(topic + (i ? 'B' : 'A'))}</strong></div>
          </div>)}
        </div>
        <Connector/>
        <div className="gs-col gs-middle">
          <h3><span>02</span>{tr('graphHypothesis')}</h3>
          <div className="gs-node gs-question">
            <small><GitFork size={16}/>{tr('graphNode')}</small>
            <strong>{tr(topic + 'Title')}</strong><p>{tr(topic + 'Link')}</p>
          </div>
        </div>
        <Connector flipped/>
        <div className="gs-col">
          <h3><span>03</span>{tr('graphNext')}</h3>
          <div className="gs-node"><i><FileSearch/></i><div><small>{tr('graphSupplement')}</small><strong>{tr(topic + 'Check')}</strong></div></div>
          <div className="gs-node"><i><Bell/></i><div><small>{tr('graphObserve')}</small><strong>{tr(topic + 'Track')}</strong></div></div>
        </div>
      </div>
      <p className="gs-caption">{tr('graphCaption')}</p>
    </div>
    <div className="gs-compose">
      <div><NotebookPen size={20}/><p>{draft ? tr('draftSafe') : question}</p>
        <button className="td-primary" data-testid="graph-start-research" onClick={() => start(question)}>
          {tr(draft ? 'resume' : 'useQuestion')}<ArrowUpRight size={16}/>
        </button>
      </div>
      {!draft && <small>{tr('previewOnly')}</small>}
    </div>
  </section>;
}

function Connector({ flipped = false }: { flipped?: boolean }) {
  return <svg aria-hidden className={'gs-curve' + (flipped ? ' gs-reverse' : '')} viewBox="0 0 120 200" preserveAspectRatio="none" fill="none">
    <path d="M0 45C68 45 56 86 120 86"/>
    <path d="M0 155C68 155 56 114 120 114"/>
  </svg>;
}
