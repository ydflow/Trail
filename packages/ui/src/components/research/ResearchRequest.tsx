import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft, ArrowRight, CalendarDays, CircleCheck, CircleMinus, ClipboardCheck, Cpu, FileCheck2,
  ListChecks, LockKeyhole, ShieldCheck, SlidersHorizontal, Sparkle,
} from 'lucide-react';
import type { EffectiveResearchPlan, ResearchReport, ResearchSource } from '@finagent/core';
import { semanticCapabilityLabelKey } from '../../lib/agentPresentation';
import { strategyNameKey } from './StrategyPicker';

export const sourceLabels: Record<ResearchSource, string> = {
  market: 'research.planMarket', company: 'research.planCompany', research: 'research.planResearch',
};

export function RequestContext({ plan, children }: { plan: EffectiveResearchPlan; children?: React.ReactNode }) {
  const { t } = useTranslation();
  const { request } = plan;
  return <div className="td-request-context" data-testid="request-context">
    <h2>{request.question}</h2>
    <div className="td-actions">
      {request.symbol}
      <span><CalendarDays size={15} />{request.cutoff?.replace('T', ' ') ?? t('research.planNow')} · {request.timeZone}</span>
      <span><LockKeyhole size={15} />{request.allowedSources.map(source => t(sourceLabels[source])).join(' · ')}</span>
      {children}
    </div>
  </div>;
}

function PlanIdentity({ plan }: { plan: EffectiveResearchPlan }) {
  const { t } = useTranslation();
  return <details className="td-plan-identity">
    <summary>{t('research.planVersion')} · {plan.strategyVersion.slice(7, 19)}</summary>
    <p>{t('research.planHash')} · {plan.id}</p>
    <p>{t('research.planVersion')} · {plan.strategyVersion}</p>
    <p>{t('research.planSnapshot')} · {plan.snapshotId}</p>
    <p>{plan.model.model} · {plan.model.config}</p>
    {plan.cutoffMs != null && <p>UTC · {new Date(plan.cutoffMs).toISOString()}</p>}
  </details>;
}

export function PlanReview({ plan, busy, error, onStart, onBack }: {
  plan: EffectiveResearchPlan; busy: boolean; error: string; onStart: () => void; onBack: () => void;
}) {
  const { t } = useTranslation();
  const [permissions, setPermissions] = useState(false);
  const { request, capabilityIds } = plan;
  const back = () => { if (permissions) setPermissions(false); else onBack(); };
  const buttons = <button className="td-link" disabled={busy} data-testid={permissions ? 'permissions-back' : 'plan-back'}
    onClick={back}><ArrowLeft size={16} />{t(permissions ? 'research.planBack' : 'research.editRequest')}</button>;
  const mode = t(request.mode === 'quick' ? 'research.planQuick' : 'research.planStandard');
  return <div className="td-plan" data-testid={permissions ? 'request-permissions' : 'request-plan'}>
    <section>
      <div className="td-row"><b>{t(permissions ? 'research.planModel' : 'research.planTitle')}</b>{buttons}</div>
      <RequestContext plan={plan} />
      <div className="td-plan-reason">
        <Sparkle className="td-gem" size={24} />
        <div>
          <b>{permissions ? t('research.planSynthesis') : t(strategyNameKey(request.strategyId)) + ' · ' + mode}</b>
          <p>{t(permissions ? 'research.planAccess' : 'research.planReason')}</p>
        </div>
      </div>
      {permissions ? <>
        <h3>{t('research.planQuestion')}</h3>
        <div className="td-access">
          {capabilityIds.map(id => <div className="td-row" key={id}>
            <strong>{t(semanticCapabilityLabelKey(id))}</strong>
            <span>{id}</span>
            <span><LockKeyhole size={14} /> {t(sourceLabels[id.split('.')[0] as ResearchSource])}</span>
          </div>)}
          <div className="td-row"><strong>{t('research.planSynthesis')}</strong>
            <span>{plan.model.model}</span><span>{t('research.executionMaterials')}</span></div>
        </div>
      </> : <>
        <h3>{t('research.planPath')}</h3>
        <div className="td-plan-path">
          <b><ListChecks size={18} />{t('research.planReadOnly')}</b>
          <ol>
            {capabilityIds.map((id, i) => <li className="td-card" key={id}>
              <span>{String(i + 1).padStart(2, '0')}</span>
              <strong>{t(semanticCapabilityLabelKey(id))}</strong>
              <p>{id}</p>
            </li>)}
          </ol>
          <b><FileCheck2 size={18} />{t('research.planAction')}</b>
        </div>
      </>}
      <PlanIdentity plan={plan} />
    </section>
    <aside>
      {permissions ? <>
        <h3><ShieldCheck size={19} />{t('research.planRights')}</h3>
        {Object.entries(sourceLabels).map(([source, key]) => {
          const allowed = request.allowedSources.includes(source as ResearchSource);
          return <div className="td-row" key={source}><span>{t(key)}</span>
            <b data-allowed={allowed}>{allowed ? <CircleCheck size={16} /> : <CircleMinus size={16} />}
              {t(allowed ? 'research.planOn' : 'research.planOff')}</b></div>;
        })}
        {['planPrivate', 'planPortfolio', 'planExternal'].map(key => <div className="td-row" key={key}>
          <span>{t('research.' + key)}</span><b><CircleMinus size={16} />{t('research.planOff')}</b></div>)}
        <p>{t(request.cutoff ? 'research.planFilter' : 'research.planReadOnly')}</p>
      </> : <>
        <h3><SlidersHorizontal size={18} />{t('research.planSettings')}</h3>
        <div className="td-row">{t('research.planMode')}<b>{mode}</b></div>
        <div className="td-row">{t('research.planStrategy')}<b>{t(strategyNameKey(request.strategyId))}</b></div>
        <div className="td-row">{t('research.executionTools')}<b>{capabilityIds.length} / {request.budget.toolCalls}</b></div>
        <div className="td-row">{t('research.planTime')}<b>{request.cutoff?.replace('T', ' ') ?? t('research.planNow')}</b></div>
        <div className="td-row">{t('research.planZone')}<b>{request.timeZone}</b></div>
        <p>{t(request.cutoff ? 'research.planFilter' : 'research.planAccess')}</p>
        <button className="td-link" data-testid="plan-permissions" onClick={() => setPermissions(true)} disabled={busy}>
          <Cpu size={17} />{t('research.planModel')}<ArrowRight size={15} />
        </button>
        <div className="td-plan-start">
          {error && <p role="alert">{error}</p>}
          <p>{t('research.planLimits', { count: request.budget.toolCalls })}</p>
          <button className="td-primary" data-testid="plan-start" disabled={busy} onClick={onStart}>
            {t(busy ? 'research.starting' : 'research.startPlan')}<ArrowRight size={17} />
          </button>
        </div>
      </>}
    </aside>
  </div>;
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
