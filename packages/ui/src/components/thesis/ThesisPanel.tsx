import React, { useEffect, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import type { InvestmentThesis, ResearchReport, ThesisStance } from '@finagent/core';
import { activeSymbolAtom, navSectionAtom, selectedReportAtom } from '../../atoms';
import { loadResearchReport as loadReportById } from '../../atoms/researchAtoms';
import {
  getImpactsForSymbol,
  getThesesForSymbol,
  thesisImpactsAtom,
  thesesAtom,
} from '../../atoms/thesisAtoms';
import {
  loadImpacts,
  loadResearchReport as loadLatestReport,
  loadTheses,
  reEvaluateThesis,
  saveThesisFromReport,
} from '../../client/thesis';
import { Button } from '../primitives/Button';
import { NextAction } from '../primitives/NextAction';
import { ThesisEditor } from './ThesisEditor';
import { ThesisImpactList } from './ThesisImpactList';

const STANCE_BADGE: Record<ThesisStance, { color: string }> = {
  bullish: { color: '#22c55e' },
  bearish: { color: '#ef4444' },
  neutral: { color: '#9ca3af' },
};

interface ThesisCardProps {
  thesis: InvestmentThesis;
  onReEvaluate?: () => void;
  onEdit: () => void;
}

const ThesisCard: React.FC<ThesisCardProps> = ({ thesis, onReEvaluate, onEdit }) => {
  const { t } = useTranslation();
  const navigate = useSetAtom(navSectionAtom);
  const select = useSetAtom(selectedReportAtom);
  const { symbol, sourceReportId } = thesis;
  const badge = STANCE_BADGE[thesis.stance];
  return (
    <div
      className="trail-thesis-card rounded-[12px] border border-[#dfe5ed] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.035)]"
      data-testid="thesis-card"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center rounded-[5px] border border-[#dfe5ed] bg-[#f7f9fc] px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.08em]"
          style={{ color: badge.color }}
        >
          {t(`thesis.stance.${thesis.stance}`)}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={onEdit}
            className="text-[11px] text-[#68778c] hover:bg-[#f4f7fc] hover:text-foreground"
          >
            {t('common.edit')}
          </Button>
          {onReEvaluate && <Button
            variant="outline"
            size="sm"
            onClick={onReEvaluate}
            className="border-[#d8e0eb] text-[11px] text-foreground/75 hover:border-[#a9bce1] hover:bg-[#f4f7fc]"
          >
            {t('thesis.reEvaluate')}
          </Button>}
        </div>
      </div>

      <p className="mt-3 text-[13px] leading-6 text-foreground">{thesis.summary}</p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <PointList title={t('thesis.bull')} points={thesis.bullCase} tone="#22c55e" />
        <PointList title={t('thesis.bear')} points={thesis.bearCase} tone="#ef4444" />
        <PointList title={t('thesis.catalysts')} points={thesis.catalysts} tone="#3b82f6" />
        <PointList title={t('thesis.risks')} points={thesis.risks} tone="#f59e0b" />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0f4] pt-2.5 text-[10px] tabular-nums text-[#8792a3]">
        {t('thesis.lastReviewed', { date: new Date(thesis.lastReviewedAt).toLocaleDateString() })}
        {sourceReportId && (
          <Button variant="link" size="sm" data-testid="thesis-open-report" title={sourceReportId}
            onClick={() => {
              navigate('research');
              select({ symbol, reportId: sourceReportId });
            }}>
            {t('navigation.openResearch')}
          </Button>
        )}
      </div>
    </div>
  );
};

const PointList: React.FC<{ title: string; points: string[]; tone: string }> = ({ title, points, tone }) => (
  <div className="border-l-2 pl-2.5" style={{ borderLeftColor: tone }}>
    <div className="text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: tone }}>
      {title}
    </div>
    {points.length === 0 ? (
      <div className="mt-0.5 text-[12px] text-foreground/38">—</div>
    ) : (
      <ul className="mt-1 list-inside list-disc space-y-0.5">
        {points.map((point, index) => (
          <li key={index} className="text-[12px] leading-5 text-foreground/70">
            {point}
          </li>
        ))}
      </ul>
    )}
  </div>
);

/** Thesis cards for the active symbol + "Save as Thesis" when a report exists. */
export const ThesisPanel: React.FC<{ empty?: React.ReactNode }> = ({ empty }) => {
  const symbol = useAtomValue(activeSymbolAtom);
  const selected = useAtomValue(selectedReportAtom);
  const reportId = selected?.symbol === symbol ? selected.reportId : undefined;
  return <ThesisWorkspace key={JSON.stringify([symbol, reportId])} symbol={symbol} reportId={reportId} empty={empty} />;
};

function ThesisWorkspace({ symbol, reportId, empty }: { symbol: string | null; reportId?: string; empty?: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const setNavSection = useSetAtom(navSectionAtom);
  const [theses, setTheses] = useAtom(thesesAtom);
  const [impacts, setImpacts] = useAtom(thesisImpactsAtom);
  const [report, setReport] = useState<ResearchReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lastImpact, setLastImpact] = useState<string | null>(null);
  const [evaluationFailed, setEvaluationFailed] = useState(false);
  const [savedReportId, setSavedReportId] = useState<string | null>(null);

  useEffect(() => {
    if (!symbol) return;
    let active = true;
    void Promise.all([
      loadTheses(symbol),
      loadImpacts(symbol),
      reportId === undefined ? loadLatestReport(symbol) : loadReportById(reportId),
    ]).then(([loadedTheses, loadedImpacts, loadedReport]) => {
      if (!active) return;
      setTheses(loadedTheses);
      setImpacts((current) => ({ ...current, [symbol]: loadedImpacts }));
      if (loadedReport?.symbol === symbol && (reportId === undefined || loadedReport.id === reportId)) {
        setReport(loadedReport);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [symbol, reportId, setTheses, setImpacts, attempt]);

  if (empty && (!symbol || (!loading && !report && !reportId &&
    !getThesesForSymbol(theses, symbol).length && !getImpactsForSymbol(impacts, symbol).length))) {
    return <div data-testid="thesis-panel" className="ws-thesis">{empty}</div>;
  }
  if (!symbol) {
    return (
      <div data-testid="thesis-panel" className="trail-thesis-view flex h-full items-center justify-center bg-[#f6f8fb] p-4">
        <div className="trail-thesis-empty mx-auto w-full max-w-sm rounded-[12px] border border-[#dfe5ed] bg-white p-5 text-center shadow-[0_1px_2px_rgba(15,23,42,0.035)]">
          <div className="text-[15px] font-semibold text-foreground">{t('thesis.empty.title')}</div>
          <p className="mt-1 text-[12px] text-foreground/54">{t('thesis.empty.subtitle')}</p>
          <Button
            size="sm"
            className="mt-3 bg-[#0052ff] text-white hover:bg-[#0045d8]"
            onClick={() => setNavSection('research')}
          >
            {t('thesis.empty.goResearch')}
          </Button>
        </div>
      </div>
    );
  }
  // The existing symbol-only evaluator always targets the most recently updated thesis.
  const symbolTheses = getThesesForSymbol(theses, symbol).sort((a, b) => b.updatedAt - a.updatedAt);
  const symbolImpacts = getImpactsForSymbol(impacts, symbol);

  const handleSaveFromReport = async () => {
    if (!report || saving) return;
    setSaving(true);
    setSaveFailed(false);
    const created = await saveThesisFromReport(report);
    setSaving(false);
    if (created && created.symbol === symbol && (!created.sourceReportId || created.sourceReportId === report.id)) {
      setTheses((current) => [created, ...current.filter((t) => t.id !== created.id)]);
      setSavedReportId(report.id);
    } else {
      setSaveFailed(true);
    }
  };

  const handleReEvaluate = async (thesis: InvestmentThesis) => {
    setLastImpact(null);
    setEvaluationFailed(false);
    const impact = await reEvaluateThesis(symbol);
    if (!impact || impact.symbol !== symbol || impact.thesisId !== thesis.id ||
        impact.thesis.id !== thesis.id || impact.thesis.symbol !== symbol) {
      setEvaluationFailed(true);
      return;
    }
    setImpacts((current) => ({
      ...current,
      [symbol]: [impact, ...(current[symbol] ?? [])],
    }));
    setTheses((current) => current.map((t) => (t.id === thesis.id ? impact.thesis : t)));
    setLastImpact(impact.id);
  };

  return (
    <div className="trail-thesis-view flex h-full flex-col overflow-y-auto bg-[#f6f8fb] p-4" data-testid="thesis-panel">
      <div className="trail-thesis-header mb-4 flex items-end justify-between gap-4 border-b border-[#dfe5ed] pb-4">
        <div>
          <p className="trail-eyebrow">{t('thesis.thesis')}</p>
          <h2 className="trail-thesis-title">{symbol}</h2>
          {report && <p className="trail-thesis-subtitle" title={report.id}>
            {t('research.reportFor', { symbol })} · {new Date(report.generatedAt).toLocaleString(i18n.language)}
          </p>}
          {!loading && !report && (reportId !== undefined
            ? <p role="alert" className="text-sm text-destructive">
              {t('research.selectedUnavailable')}
              <Button variant="link" size="sm" onClick={() => {
                setLoading(true);
                setAttempt(value => value + 1);
              }}>{t('common.retry')}</Button>
            </p>
            : <p className="trail-thesis-subtitle">{t('thesis.noReportFor', { symbol })}</p>)}
          {saveFailed && <p role="alert" className="text-sm text-destructive">{t('research.saveThesisFailed')}</p>}
        </div>
        {report && (
          <Button
            size="sm"
            onClick={handleSaveFromReport}
            disabled={saving}
            className="bg-[#0052ff] text-white hover:bg-[#0045d8]"
          >
            {t(saving ? 'thesis.editor.saving' : 'thesis.saveAsThesis')}
          </Button>
        )}
      </div>

      {loading && symbolTheses.length === 0 ? (
        <div className="h-24 animate-pulse rounded-[10px] border border-[#dfe5ed] bg-white" />
      ) : symbolTheses.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-[#dfe5ed] bg-white py-8 text-center text-[13px] text-foreground/44">
          {t('thesis.noneSaved')}
        </div>
      ) : (
        <div className="space-y-3">
          {symbolTheses.map((thesis) =>
            editingId === thesis.id ? (
              <ThesisEditor
                key={thesis.id}
                thesis={thesis}
                onCancel={() => setEditingId(null)}
                onSaved={(saved) => {
                  setTheses((current) => current.map((t) => (t.id === saved.id ? saved : t)));
                  setEditingId(null);
                }}
              />
            ) : (
              <ThesisCard
                key={thesis.id}
                thesis={thesis}
                onReEvaluate={!loading && thesis === symbolTheses[0] ? () => handleReEvaluate(thesis) : undefined}
                onEdit={() => setEditingId(thesis.id)}
              />
            )
          )}
        </div>
      )}

      {evaluationFailed && <p role="alert" className="mt-3 text-sm text-destructive">
        {t('thesis.reEvaluate')} · {t('common.failed')}
      </p>}

      {lastImpact && (
        <div className="mt-3 rounded-[9px] border border-[#cfe0ff] bg-[#eef4ff] px-3 py-2.5 text-[12px] leading-5 text-foreground/75">
          {t('thesis.reEvaluateComplete')}
        </div>
      )}

      {report && report.id === savedReportId && (
        <div className="mt-3">
          <NextAction
            testId="thesis-next-action"
            primaryLabel={t('thesis.monitor')}
            onPrimary={() => setNavSection('alerts')}
            hint={t('thesis.monitoredHint')}
          />
        </div>
      )}

      <div className="trail-thesis-history mt-5 border-t border-[#dfe5ed] pt-4">
        <h3 className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#7f8b9d]">
          {t('thesis.reEvaluationHistory')}
        </h3>
        <ThesisImpactList impacts={symbolImpacts} />
      </div>
    </div>
  );
}
