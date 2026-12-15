import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, CalendarDays, ClipboardCheck, LockKeyhole,
} from 'lucide-react';
import type { EffectiveResearchPlan, ResearchReport, ResearchSource } from '@finagent/core';
import { semanticCapabilityLabelKey } from '../../lib/agentPresentation';
import { strategyNameKey } from './StrategyPicker';

export const sourceLabels: Record<ResearchSource, string> = {
  market: 'research.planMarket', company: 'research.planCompany', research: 'research.planResearch',
};

export function RequestContext({ plan, name, children }: { plan: EffectiveResearchPlan; name?: string; children?: React.ReactNode }) {
  const { t } = useTranslation();
  const { request } = plan;
  return <div className="td-request-context" data-testid="request-context">
    <h2>{request.question}</h2>
    <div className="td-actions">
      {name} {request.symbol}
      <span><CalendarDays size={15} />{request.cutoff?.replace('T', ' ') ?? t('research.planNow')} · {request.timeZone}</span>
      <span><LockKeyhole size={15} />{request.allowedSources.map(source => t(sourceLabels[source])).join(' · ')}</span>
      {children}
    </div>
  </div>;
}

export function PlanIdentity({ plan }: { plan: EffectiveResearchPlan }) {
  const { t } = useTranslation();
  return <details className="td-plan-identity" data-testid="plan-identity">
    <summary>{t('research.planVersion')} · {plan.strategyVersion.slice(7, 19)}</summary>
    <p>{t('research.planHash')} · {plan.id}</p>
    <p>{t('research.planVersion')} · {plan.strategyVersion}</p>
    <p>{t('research.planSnapshot')} · {plan.snapshotId}</p>
    <p>{plan.model.model} · {plan.model.config}</p>
    {plan.cutoffMs != null && <p>UTC · {new Date(plan.cutoffMs).toISOString()}</p>}
  </details>;
}

export function ExecutionRecord({ report, onBack }: { report: ResearchReport; onBack: () => void }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const plan = report.plan!;
  const results = report.capabilityRuns;
  const item = results[index];
  const material = report.materials?.find(source => source.runId === item?.runId);
  const ref = report.sections.flatMap(section => section.evidence).find(source => source.runId === item?.runId);
  const reason = item?.error && /^(?:AS_OF_[A-Z_]+|RESEARCH_DEMO_EXCLUDED)$/.test(item.error)
    ? t('research.' + item.error, t('research.executionGap'))
    : t('research.executionGap');
  return <div className="td-plan" data-testid="execution-record">
    <section>
      <div className="td-row"><b>{t(strategyNameKey(plan.request.strategyId))} · {t('research.planReadOnly')}</b>
        <button className="td-outline" data-testid="execution-back" onClick={onBack}>
          <ArrowLeft size={16} />{t('research.returnReport')}
        </button>
      </div>
      <RequestContext plan={plan} />
      <div className="td-consumption">
        {[
          [t('research.executionTools'), report.usage?.toolCalls, plan.request.budget.toolCalls],
          [t('research.executionMaterials'), report.materials?.length, results.length],
          [t('research.planSynthesis'), report.usage?.modelCalls, plan.request.budget.modelCalls],
        ].map(([name, value, max]) => <div key={name}>
          <div className="td-row">{name}<b>{value ?? '—'} / {max}</b></div>
          <progress value={Number(value ?? 0)} max={Number(max)} />
        </div>)}
      </div>
      <h3>{t('research.executionResult')}</h3>
      <div className="td-access">
        {results.map((result, i) => <button className="td-row" key={result.runId} aria-pressed={i === index}
          onClick={() => setIndex(i)}>
          <strong>{t(semanticCapabilityLabelKey(result.capabilityId))}</strong><span>{result.capabilityId}</span>
          <span data-allowed={result.status === 'success'}>{t(result.status === 'success' ? 'research.collected' : 'research.gap')}</span>
        </button>)}
      </div>
      <PlanIdentity plan={plan} />
    </section>
    <aside>
      <h3><ClipboardCheck size={19} />{t('research.executionDetail')}</h3>
      {item && <>
        <strong>{t(semanticCapabilityLabelKey(item.capabilityId))}</strong>
        <p>{ref?.summary ?? reason}</p>
        <article className="td-card">
          <b>{t('research.executionCall')}</b><p>{item.runId}</p>
          {material && <><b>{t('research.executionSource')}</b><p>{material.digest}</p></>}
          {item.provider && <p>{item.provider}</p>}
          <b>{t('research.reportId')}</b><p>{report.id}</p>
        </article>
      </>}
    </aside>
  </div>;
}
