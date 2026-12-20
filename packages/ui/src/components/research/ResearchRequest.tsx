import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays, LockKeyhole,
} from 'lucide-react';
import type { EffectiveResearchPlan, ResearchSource } from '@finagent/core';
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
