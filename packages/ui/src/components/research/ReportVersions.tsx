import React, { useEffect, useState } from 'react';
import { useAtomValue } from 'jotai';
import { desktopEnabledAtom } from '../../atoms/workspaceAtoms';
import { useTranslation } from 'react-i18next';
import type { ResearchDiff, ResearchReportVersion, ResearchRunSummary } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { loadResearchDiff } from '../../atoms/diffAtoms';
import { WhatChangedSection } from './WhatChangedSection';

/** Index order preserves ties and missing files. A legacy bridge only knows published run IDs. */
export function useReportVersions(symbol: string | null, runs: ResearchRunSummary[], revision: number) {
  const { research } = useFinagentClient();
  const [catalog, setCatalog] = useState<ResearchReportVersion[]>([]);
  const published = runs.filter(run => run.symbol === symbol && run.reportId);
  const head = published[0]?.reportId;
  useEffect(() => {
    if (!symbol || !research?.listReportVersions) return;
    let alive = true;
    void research.listReportVersions({ symbol }).then(result => {
      if (alive) setCatalog(result.ok ? result.data.filter(v => v.symbol === symbol) : []);
    }).catch(() => { if (alive) setCatalog([]); });
    return () => { alive = false; };
  }, [research, symbol, head, revision]);
  const versions = catalog.filter(v => v.symbol === symbol);
  const ids = new Set(versions.map(v => v.id));
  for (const run of published) {
    if (!ids.has(run.reportId!)) {
      ids.add(run.reportId!);
      versions.push({ symbol: run.symbol, id: run.reportId!, generatedAt: run.finishedAt ?? run.startedAt });
    }
  }
  return versions.sort((a, b) => b.generatedAt - a.generatedAt);
}

export function VersionPicker({ versions, id, onSelect }: {
  versions: ResearchReportVersion[]; id: string; onSelect: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  return <label className="trail-version-picker">
    <span>{t('research.version')}</span>
    <select aria-label={t('research.version')} data-testid="report-version" value={id}
      onChange={event => onSelect(event.target.value)}>
      {!versions.some(v => v.id === id) && <option value={id}>{id}</option>}
      {versions.map((v, i) => <option key={v.id} value={v.id}>
        v{versions.length - i} · {new Date(v.generatedAt).toLocaleString(i18n.language)}
      </option>)}
    </select>
  </label>;
}

export function ReportComparison({ current, previous, number }: {
  current: ResearchReportVersion; previous: ResearchReportVersion; number: number;
}) {
  const { t, i18n } = useTranslation();
  const desktop = useAtomValue(desktopEnabledAtom);
  const [result, setResult] = useState<ResearchDiff | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    void loadResearchDiff({
      symbol: current.symbol, previousReportId: previous.id, currentReportId: current.id,
    }).then(diff => { if (alive) setResult(diff ?? null); });
    return () => { alive = false; };
  }, [current.symbol, previous.id, current.id, attempt]);

  if (result === undefined) return <p role="status">{t('navigation.pending')}</p>;
  if (!result) return <p role="alert">{t('research.comparisonUnavailable')}{' '}
    <button onClick={() => { setResult(undefined); setAttempt(n => n + 1); }}>{t('common.retry')}</button>
  </p>;
  return <div data-testid="report-comparison" data-previous-id={result.previousReportId}
    data-current-id={result.currentReportId}>
    <div className="trail-version-pair">
      <span title={previous.id}><b>v{number - 1}</b>{new Date(previous.generatedAt).toLocaleString(i18n.language)}</span>
      →
      <span title={current.id}><b>v{number}</b>{new Date(current.generatedAt).toLocaleString(i18n.language)}</span>
    </div>
    <WhatChangedSection review={desktop} diff={result} previousReport={previous} />
  </div>;
}
