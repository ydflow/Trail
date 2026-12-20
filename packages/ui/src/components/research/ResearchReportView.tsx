import { RequestContext } from './ResearchRequest';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { ResearchReport, ResearchSection } from '@finagent/core';
import { EvidenceList } from './EvidenceList';
import { ExportMenu } from './ExportMenu';
import { MarkdownContent } from '../chat/MarkdownContent';

const STANCE_TONE: Record<ResearchReport['stance'], string> = {
  bullish: 'text-positive',
  bearish: 'text-negative',
  neutral: 'text-text-muted',
};

const VERDICT_TONE: Record<ResearchSection['verdict'], string> = {
  positive: 'text-positive',
  negative: 'text-negative',
  neutral: 'text-text-muted',
  unavailable: 'text-warning',
};

/** Full Deep Research report: stance, sections, cases, catalysts, risks, evidence. */
export const ResearchReportView: React.FC<{
  report: ResearchReport;
  embedded?: boolean;
  comparison?: React.ReactNode;
  nextAction?: React.ReactNode;
}> = ({ report, nextAction, comparison, embedded }) => {
  const { t } = useTranslation();
  const confidence = Math.round(report.confidence * 100);

  return (
    <div className="trail-pilot-report" data-testid={embedded ? undefined : 'research-report'} data-report-id={report.id}>
      {report.plan && !embedded && <RequestContext plan={report.plan} />}
      <div className="trail-pilot-verdict">
        <div className="trail-pilot-verdict-top">
          <div>
            <div className="trail-pilot-verdict-label">
              {t('research.reportFor', { symbol: report.symbol })}
            </div>
            <h3 className={`mt-1 text-[17px] font-bold ${STANCE_TONE[report.stance]}`}>
              {report.plan ? t('research.planSynthesis') : t(`research.stance.${report.stance}`)}
            </h3>
          </div>
          <div className="flex items-start gap-3">
            {!report.plan && <div className="text-right">
              <div className="trail-pilot-verdict-label">
                {t('research.confidence')}
              </div>
              <div className="trail-pilot-confidence">
                {confidence}%
              </div>
            </div>}
            {report.verification?.blocked ? <b role="alert">{t('checks.locked')}</b> : <ExportMenu report={report} />}
          </div>
        </div>
        <MarkdownContent content={report.summary} className="trail-pilot-summary" />
        <div className="trail-pilot-report-meta">
          {report.runStatus === 'failed' ? t('research.runStatus.failed') : report.runStatus === 'partial'
            ? t('research.partialRun')
            : t('research.allCompleted')}{' '}
          · {t('research.capabilityCalls', { count: report.capabilityRuns.length })} ·{' '}
          {new Date(report.generatedAt).toLocaleString()}
        </div>
        {nextAction}
      </div>

      {comparison}

      <div id="research-signals" className="trail-pilot-report-sections">
        {report.sections.map((section) => (
          <SectionCard key={section.key} section={section} />
        ))}
      </div>

      <CaseColumn title={t('research.bullCase')} points={report.bullCase} />
      <CaseColumn title={t('research.bearCase')} points={report.bearCase} />
      <CaseColumn title={t('research.catalysts')} points={report.catalysts} />
      <CaseColumn title={t('research.risks')} points={report.risks} />

      <section id="research-evidence-detail" className="trail-pilot-evidence">
        <h4 className="trail-pilot-evidence-heading">
          {t('research.evidence')}
        </h4>
        <p className="trail-pilot-evidence-note">
          {t('research.evidenceNote')}
        </p>
        <div className="mt-3 flex flex-col gap-2">
          {report.sections.map((section) => (
            <EvidenceList key={section.key} section={section} />
          ))}
        </div>
      </section>
    </div>
  );
};

const SectionCard: React.FC<{ section: ResearchSection }> = ({ section }) => {
  const { t } = useTranslation();
  return (
    <article className="trail-pilot-report-section">
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-semibold text-foreground">{section.title}</span>
        <span className={`text-[11px] font-semibold ${VERDICT_TONE[section.verdict]}`}>
          {t(`research.verdict.${section.verdict}`)}
        </span>
      </div>
      <MarkdownContent content={section.summary} className="trail-pilot-report-section-summary" />
      {section.evidence.length > 0 && (
        <div className="mt-1.5 text-[10.5px] text-text-muted">
          {t(
            section.evidence.length === 1
              ? 'research.evidenceSourceCount'
              : 'research.evidenceSourceCountOther',
            { count: section.evidence.length }
          )}
        </div>
      )}
    </article>
  );
};

const CaseColumn: React.FC<{ title: string; points: string[] }> = ({ title, points }) => {
  if (points.length === 0) return null;
  return (
    <section className="trail-pilot-case">
      <h4>
        {title}
      </h4>
      <ul className="mt-2 flex flex-col gap-1.5">
        {points.map((point, index) => (
          <li key={index} className="text-[12.5px] leading-relaxed text-foreground/80">
            <span className="mr-1.5 text-text-muted">•</span>
            <MarkdownContent content={point} className="inline text-[12.5px] text-foreground/80" />
          </li>
        ))}
      </ul>
    </section>
  );
};
