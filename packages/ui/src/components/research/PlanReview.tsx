import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSetAtom } from 'jotai';
import {
  ArrowRight, ChartNoAxesCombined, Check, ChevronRight, CircleCheck, CircleMinus, Clock,
  Cpu, Eye, FileCheck2, FileText, GitFork, Hand, LockKeyhole, Newspaper, PencilLine,
  RotateCcw, ShieldCheck, SlidersHorizontal, Sparkle, Store,
} from 'lucide-react';
import type { EffectiveResearchPlan, ResearchRequestV1, ResearchRole, ResearchSource } from '@finagent/core';
import { DecisionPicker, preferredRoute, useDecisionStatus } from '../filings/DecisionPicker';
import { decisionLabel, isMainlandStockSymbol, TUSHARE_CAPABILITIES } from '@finagent/core';
import { desktopPageAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { semanticCapabilityLabelKey } from '../../lib/agentPresentation';
import { Dialog } from '../primitives/Dialog';
import { useMode } from '../layout/desktop/DeskMode';
import { DesktopThemeToggle } from '../layout/desktop/DesktopThemeToggle';
import { PlanIdentity, RequestContext, sourceLabels } from './ResearchRequest';
import { FilingReferences } from '../filings/FilingReferences';
import { requestError } from '../filings/filings';
import { strategyNameKey } from './StrategyPicker';

const sources: ResearchSource[] = ['company', 'research', 'market'];
const roles: ResearchRole[] = [...sources, 'report'];
const icons = { company: ChartNoAxesCombined, research: Newspaper, market: Store, report: FileText };
const modes = ['quick', 'standard', 'debate'] as const;
type Mode = ResearchRequestV1['mode'];
const tabs = ['models', 'tools', 'notes'] as const;

function Role({ role }: { role: ResearchRole }) {
  const { t } = useTranslation();
  const Icon = icons[role];
  return <strong className="tp-role"><span data-role={role}><Icon size={17} /></span>{t('plan.' + role)}</strong>;
}

function PlanPath({ plan }: { plan: EffectiveResearchPlan }) {
  const { t } = useTranslation();
  const branches = sources.filter(role => plan.capabilityIds.some(id => id.startsWith(role + '.')));
  return <div className="td-plan-path">
    <b><GitFork size={16} />{t('plan.first')}</b>
    <div className="tp-branches">
      {branches.map(role => <article key={role} className="td-card">
        <Role role={role} />
        <ol>{plan.capabilityIds.filter(id => id.startsWith(role + '.')).map(id =>
          <li key={id} title={id}>{t(semanticCapabilityLabelKey(id))}</li>)}</ol>
      </article>)}
    </div>
    <b><GitFork size={16} />{plan.request.options?.decision && <>{t('lookup.' + plan.request.options.decision)}<ArrowRight size={15} /></>}
      {plan.request.options?.probe && <>{t('lookup.pSeparate')}<ArrowRight size={15} /></>}
      {t(plan.request.options?.followUp ? 'lookup.pRetry' : 'plan.finish')}
      <ArrowRight size={15} /><FileCheck2 size={16} />{t('plan.receipt')}</b>
  </div>;
}

function Outbound({ plan, close }: { plan: EffectiveResearchPlan; close: () => void }) {
  const { t } = useTranslation();
  const { request, externalModel } = plan;
  return <Dialog open title={t('plan.send')} onClose={close}>
    <div className="tp-outbound" data-testid="permission-dialog">
      <p>{t('plan.dataSend')}</p>
      <b>{request.symbol} · {request.cutoff?.replace('T', ' ') ?? t('research.planNow')} · {request.timeZone}</b>
      <p>{plan.capabilityIds.join(' · ')}</p>
      <hr />
      {externalModel ? <>
        <b>{externalModel.provider} · {externalModel.model}</b>
        <p>{t('plan.outbound')}</p>
        <blockquote>{request.question}</blockquote>
        {roles.filter(role => request.options?.roles?.[role] === 'configured').map(role =>
          <p key={role}><b>{t('plan.' + role)}</b> · {plan.capabilityIds.filter(id =>
            role === 'report' || id.startsWith(role + '.')).join(' · ')}</p>)}
      </> : !request.options?.decisionRoute && <b>{t('plan.noSend')}</b>}
      {request.options?.decisionRoute && <><b>{decisionLabel(request.options.decisionRoute)}</b>
        <p>{request.options.decisionRoute.origin} · {t('lookup.dmSend')}</p></>}
      <p>{t('plan.private')}</p>
      {!!request.filingRefs?.length && <p>{t('filings.boundary')}</p>}
      <button className="td-primary" onClick={close} data-testid="permission-preview-close">{t('common.closeDialog')}</button>
    </div>
  </Dialog>;
}

export function PlanReview({ plan, busy, error, suggestion, name, onStart, onBack, onChange }: {
  plan: EffectiveResearchPlan; busy: boolean; error: string; suggestion: Mode; name?: string;
  onStart: () => void; onBack: () => void; onChange: (next: EffectiveResearchPlan) => void;
}) {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const sample = useMode()?.sample;
  const navigate = useSetAtom(desktopPageAtom);
  const [initial] = useState(plan.request);
  const [permissions, showPermissions] = useState(false);
  const [tab, selectTab] = useState<typeof tabs[number]>('models');
  const [expanded, expand] = useState(true);
  const [editing, edit] = useState(false);
  const [preview, showPreview] = useState(false);
  const [date, changeDate] = useState<string>();
  const [checking, check] = useState(false);
  const [failure, fail] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const locked = busy || checking;
  const { request, capabilityIds: selected, availableTools = selected, availableModel } = plan;
  const { budget, mode, options, permissions: access } = request;
  const decisionStatus = useDecisionStatus(!!request.filingRefs?.length);
  const [tushareOn, setTushareOn] = useState(false);
  const eligible = !sample && isMainlandStockSymbol(request.symbol);
  React.useEffect(() => {
    let current = true;
    if (eligible) void client.tushare?.status().then(result => {
      if (current) setTushareOn(result.ok && result.data.enabled);
    }).catch(() => { if (current) setTushareOn(false); });
    return () => { current = false; };
  }, [client.tushare, eligible]);
  const supported = selected.filter(key => TUSHARE_CAPABILITIES.includes(key));
  const hasRole = (role: ResearchRole) => role === 'report' || selected.some(id => id.startsWith(role + '.'));
  const label = (id: string) => t(semanticCapabilityLabelKey(id));
  function switchPage(value: boolean) {
    showPermissions(value);
    selectTab('models');
    edit(false);
    container.current?.closest('.td-scroll')?.scrollTo(0, 0);
  }
  async function review(next: ResearchRequestV1) {
    if (locked) return;
    check(true);
    fail('');
    try {
      const response = await client.research?.preview?.(next);
      if (response?.ok) onChange(response.data);
      else fail(response ? t(requestError(response.error.code), response.error.message) : t('research.notAvailable'));
    } catch {
      fail(t('research.notAvailable'));
    } finally {
      check(false);
    }
  }
  function update(next: ResearchRequestV1) {
    const models = Object.values(next.options?.roles ?? {}).filter(value => value === 'configured').length;
    const decisions = next.options?.decision === 'multi' ? 3 : next.options?.decision ? 1 : 0;
    void review({ ...next, budget: { ...next.budget, modelCalls: 1 + models + decisions + (next.options?.probe ? 2 : 0) },
      permissions: { ...next.permissions, externalModel: models > 0 } });
  }
  function setRoleModel(role: ResearchRole, configured: boolean) {
    const assignments = { ...options?.roles };
    if (configured) assignments[role] = 'configured';
    else delete assignments[role];
    update({ ...request, options: { ...options, roles: assignments } });
  }
  function toggleTool(id: string) {
    changeTools(availableTools.filter(key => key === id ? !selected.includes(id) : selected.includes(key)));
  }
  function changeTools(tools: string[]) {
    const assignments = { ...options?.roles };
    for (const role of sources) if (!tools.some(key => key.startsWith(role + '.'))) delete assignments[role];
    update({ ...request, options: { ...options, tools, roles: Object.keys(assignments).length ? assignments : undefined } });
  }
  function changeMode(next: Mode) {
    // Changing depth never restores a manually disallowed source.
    const tools = options?.tools;
    const subset = next === 'quick' ? tools?.slice(0, 3) : tools;
    update({ ...request, mode: next, options: { ...options, tools: subset, roles: undefined } });
  }
  const resetAccess = () => update({ ...request, options: { ...options, roles: undefined, decision: undefined, decisionRoute: undefined, probe: undefined },
    permissions: { ...access, personalNotes: false } });
  const message = failure || error;
  function applyDate() {
    const { cutoff: _previous, ...rest } = request;
    const cutoff = date?.trim();
    changeDate(undefined);
    update({ ...rest, ...(cutoff && { cutoff }),
      permissions: { ...access, personalNotes: !cutoff && access.personalNotes } });
  }
  const feedback = message && <div className="tp-alert" role="alert">{message}
    <button className="td-link" disabled={locked} onClick={() => void review(request)}>{t('plan.retry')}</button>
  </div>;
  const note = <label className="td-row tp-toggle">
    <span><strong>{t('plan.notes')}</strong><small>{t(request.cutoff ? 'plan.strict'
      : plan.notesAvailable ? 'plan.notesScope' : 'plan.notesDisabled')}</small></span>
    <input type="checkbox" data-testid="plan-notes" checked={access.personalNotes}
      disabled={locked || !!request.cutoff || !plan.notesAvailable}
      onChange={e => update({ ...request, permissions: { ...access, personalNotes: e.target.checked } })} />
  </label>;
  const tools = <div className="tp-tools">
    <div className="td-row"><b>{t('plan.tools')}</b>{t('plan.used', { count: selected.length })}</div>
    <p>{t('plan.limit')}</p>
    {sources.map(role => {
      const ids = availableTools.filter(id => id.startsWith(role + '.'));
      if (!ids.length) return null;
      return <fieldset key={role} disabled={locked}>
        <legend><Role role={role} /></legend>
        {ids.map(id => {
          const active = selected.includes(id);
          const max = mode === 'quick' ? Math.min(3, budget.toolCalls) : budget.toolCalls;
          return <label key={id}><input type="checkbox" data-testid={'plan-tool-' + id} checked={active}
            disabled={active ? selected.length === 1 : selected.length >= max} onChange={() => toggleTool(id)} />
            <span>{label(id)}<small>{id}</small></span></label>;
        })}
      </fieldset>;
    })}
  </div>;
  const modeControl = <div className="tp-modes">
    {modes.map(key => <button key={key} aria-pressed={key === mode} disabled={locked}
      data-testid={'plan-mode-' + key} onClick={() => { if (mode !== key) changeMode(key); }}>{t('plan.' + key)}</button>)}
  </div>;
  const searchMode = !!request.filingRefs?.length && <div className="tk-picker">
    <label className="td-row">{t('lookup.mode')}
      <select disabled={locked} data-testid="plan-decision" value={options?.decision ?? ''} onChange={e => {
        const decision = e.target.value === 'multi' ? 'multi' : e.target.value === 'single' ? 'single' : undefined;
        const decisionRoute = decision ? (options?.decision ? options.decisionRoute : preferredRoute(decisionStatus)) : undefined;
        update({ ...request, options: { ...options, decision, decisionRoute, probe: decision ? options?.probe : undefined } });
      }}>
        <option value="">{t('lookup.keyword')}</option>
        <option value="single">{t('lookup.single')}</option>
        <option value="multi">{t('lookup.multi')}</option>
      </select>
    </label>
    {options?.decision && <>
      <DecisionPicker status={decisionStatus} route={options.decisionRoute} disabled={locked}
        change={decisionRoute => update({ ...request, options: { ...options, decisionRoute } })} />
      <label className="tx-permit">
        <input type="checkbox" disabled={locked} data-testid="plan-probe" checked={!!options.probe}
          onChange={e => update({ ...request, options: { ...options, probe: e.target.checked } })} />
        {t('lookup.pAllow')}
      </label>
    </>}
  </div>;
  const modelPanel = <>
    <div className="td-plan-reason">
      <GitFork size={21} />
      <div><b>{t('plan.auto')} · {t('plan.' + mode)}</b><p>{t('plan.' + mode + 'Help')}</p></div>
      <span className="td-flex" />
      <select disabled={locked} value={mode} aria-label={t('plan.auto')} onChange={e => changeMode(e.target.value as Mode)}>
        {modes.map(key => <option key={key} value={key}>{t('plan.' + key)}</option>)}
      </select>
    </div>
    <div className="td-row tp-title"><h3>{t('plan.roleTitle')}</h3><small>{t('plan.independent')}</small></div>
    {searchMode}
    <div className="tp-models">
      <div><span>{t('plan.role')}</span><span>{t('plan.model')}</span><span>{t('plan.scope')}</span></div>
      {roles.map(role => <div key={role}>
        <Role role={role} />
        <select data-testid={'role-model-' + role} aria-label={t('plan.' + role)} disabled={locked || !hasRole(role)}
          value={options?.roles?.[role] ?? 'local'} onChange={e => setRoleModel(role, e.target.value === 'configured')}>
          <option value="local">{t('plan.local')}</option>
          <option value="configured" disabled={!availableModel}>{availableModel
            ? availableModel.provider + ' · ' + availableModel.model : t('plan.none')}</option>
        </select>
        <span>{role === 'report' ? t('plan.all') :
          selected.filter(id => id.startsWith(role + '.')).map(label).join('、') || t('plan.none')}</span>
      </div>)}
    </div>
    <p className="tp-footnote"><ShieldCheck size={16} />{t(availableModel || options?.decisionRoute ? 'plan.private' : 'plan.notConfigured')}</p>
  </>;
  const grants: Array<[string, boolean]> = [
    ...sources.map(role => [t(sourceLabels[role]), hasRole(role)] as [string, boolean]),
    [t('research.planPrivate'), access.personalNotes], [t('research.planPortfolio'), false],
    [t('plan.files'), false], [t('plan.external'), access.externalModel || !!options?.decisionRoute],
  ];
  return <div className="td-plan td-review" ref={container} data-plan-id={plan.id}
    data-testid={permissions ? 'request-permissions' : 'request-plan'} aria-busy={locked}>
    <section>
      <header className="tp-bar">
        <button onClick={onBack} disabled={locked} data-testid={permissions ? 'permissions-entry' : 'plan-back'}>
          {t('navigation.entry')}</button><ChevronRight size={14} />
        <b>{t(permissions ? 'research.planModel' : 'research.planTitle')}</b><span className="td-flex" />
        <DesktopThemeToggle testId="plan-theme-toggle" />
        {permissions ? <>
          <button className="td-link" disabled={locked} data-testid="permission-reset" onClick={resetAccess}>
            <RotateCcw size={14} />{t('plan.restore')}</button>
          <button className="td-primary" disabled={locked} data-testid="permissions-back" onClick={() => switchPage(false)}>
            <Check size={15} />{t('research.planBack')}</button>
        </> : <button className="td-link" disabled={locked} onClick={onBack}>
          <PencilLine size={14} />{t('research.editRequest')}</button>}
      </header>
      {permissions ? <>
        <div className="td-request-context">
          <h2>{t('research.planQuestion')}</h2>
          <div className="td-actions">{name} {request.symbol}<span><LockKeyhole size={14} />{t('plan.grant')}</span></div>
        </div>
        <div className="tp-tabs">
          {tabs.map(key => <button key={key} data-testid={'permission-tab-' + key} aria-pressed={tab === key}
            onClick={() => selectTab(key)}>{t('plan.' + (key === 'notes' ? 'memory' : key))}</button>)}
          <span className="td-flex" />
          <button disabled={locked} className="td-link" onClick={() => { onBack(); navigate('settings'); }}>
            <SlidersHorizontal size={15} />{t('plan.manage')}</button>
        </div>
        {feedback}
        {tab === 'models' ? modelPanel : tab === 'tools' ? tools : <div className="tp-tools">{note}<p>{t('plan.notesScope')}</p></div>}
      </> : <>
        <RequestContext plan={plan} name={name} />
        {!!request.filingRefs?.length && <>
          <p className="tf-hint">{t('filings.boundary')}</p>
          <FilingReferences context="plan" refs={request.filingRefs} symbol={request.symbol} cutoffMs={plan.cutoffMs} />
        </>}
        <div className="td-plan-reason">
          <Sparkle size={21} />
          <div><b>{t('plan.recommend', { mode: t('plan.' + suggestion) })}</b>
            {expanded && <><p>{t('plan.' + suggestion + 'Help')}</p>
              <p>{t(/合同负债|contract liabilities/i.test(request.question) ? 'plan.contract' : 'plan.reason')}</p></>}
          </div>
          <button className="td-link" aria-expanded={expanded} onClick={() => expand(!expanded)}>
            {t(expanded ? 'plan.less' : 'plan.more')}</button>
        </div>
        <div className="td-row tp-title flex-wrap"><h3>{t('research.planPath')}</h3>
          {eligible && tushareOn && supported.length > 0 && supported.length < selected.length &&
            <button type="button" className="td-link ml-auto" disabled={locked} data-testid="plan-tushare"
              onClick={() => changeTools(supported)}>{t('plan.tushare', { count: supported.length })}</button>}
          <button className="td-outline" data-testid={editing ? 'plan-save' : 'plan-edit'} disabled={locked}
            onClick={() => edit(!editing)}><PencilLine size={14} />{t(editing ? 'plan.save' : 'plan.edit')}</button></div>
        {editing ? tools : <PlanPath plan={plan} />}
        <PlanIdentity plan={plan} />
      </>}
    </section>
    <aside>
      {permissions ? <>
        <header className="tp-bar"><ShieldCheck size={17} /><b>{t('research.planRights')}</b></header>
        <div className="td-row"><b data-allowed="true">{t(access.personalNotes ? 'plan.withNotes' : 'plan.publicOnly')}</b>
          <button className="td-link" data-testid="permission-preview" onClick={() => showPreview(true)}>
            <Eye size={15} />{t('plan.send')}</button></div>
        {grants.map(([title, enabled]) => <div className="td-row" key={title}>
          <span data-allowed={enabled}>{enabled ? <CircleCheck size={15} /> : <CircleMinus size={15} />}{title}</span>
          <span data-allowed={enabled}>{t(enabled ? 'research.planOn' : 'research.planOff')}</span>
        </div>)}
        <hr /><b><Hand size={17} />{t('plan.confirm')}</b>
        {['extend', 'extra', 'external'].map(key => <div key={key} className="td-row">
          {t('plan.' + key)}<LockKeyhole size={16} /></div>)}
        <p>{t('plan.confirmHint')}</p>
        {preview && <Outbound plan={plan} close={() => showPreview(false)} />}
      </> : <>
        <header className="tp-bar"><SlidersHorizontal size={17} /><b>{t('research.planSettings')}</b><span className="td-flex" />
          <button className="td-link" data-testid="plan-reset" disabled={locked} onClick={() => {
            edit(false);
            void review({ ...initial, options: { ...initial.options, roles: undefined, decision: undefined, decisionRoute: undefined, probe: undefined },
              permissions: { ...initial.permissions, externalModel: false, personalNotes: false },
              budget: { ...initial.budget, modelCalls: 1 } });
          }}><RotateCcw size={15} />{t('plan.reset')}</button></header>
        <b>{t('research.planMode')}</b>
        {modeControl}
        <small>{t('plan.' + mode + 'Help')}</small>
        <hr /><b>{t('plan.materials')}</b>
        <div className="td-row">{t('research.planTime')}
          <button className="td-outline" data-testid="plan-date" disabled={locked} onClick={() => changeDate(request.cutoff ?? '')}>
            {request.cutoff?.replace('T', ' ') ?? t('research.planNow')}<ChevronRight size={13} /></button></div>
        {date !== undefined && <Dialog open title={t('research.planTime')} onClose={() => changeDate(undefined)}>
          <div className="tp-outbound">
            <label>{request.timeZone}
              <input type="datetime-local" data-testid="plan-cutoff" value={date} onChange={e => changeDate(e.target.value)} /></label>
            <p>{t('research.planFilter')}</p>
            <button className="td-primary" data-testid="plan-date-apply" onClick={applyDate}>{t('plan.save')}</button>
          </div>
        </Dialog>}
        <div className="td-row">{t('research.planStrategy')}<b>{t(strategyNameKey(request.strategyId))}</b></div>
        {searchMode}
        <label className="td-row">{t('plan.budget')}
          <select data-testid="plan-budget" disabled={locked} value={budget.toolCalls} onChange={e =>
            update({ ...request, budget: { ...budget, toolCalls: Number(e.target.value) } })}>
            {Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1} disabled={i < selected.length - 1}>
              {t('plan.count', { count: i + 1 })}</option>)}
          </select>
        </label>
        <label className="td-row">{t('plan.duration')}
          <select data-testid="plan-timeout" value={options?.maxMinutes ?? 5} disabled={locked}
            onChange={e => update({ ...request, options: { ...options, maxMinutes: Number(e.target.value) } })}>
            {[1, 3, 5, 10, 15].map(n => <option key={n} value={n}>{t('plan.minutes', { count: n })}</option>)}
          </select>
        </label>
        <hr />
        <label className="td-row tp-toggle">
          <span><strong>{t(options?.decision ? 'lookup.pRetry' : 'plan.follow')}</strong>
            <small>{t(options?.decision ? 'lookup.pRetryHelp' : 'plan.followHelp')}</small></span>
          <input type="checkbox" data-testid="plan-followup" disabled={locked} checked={!!options?.followUp}
            onChange={e => update({ ...request, options: { ...options, followUp: e.target.checked } })} />
        </label>
        {note}
        <hr />
        {availableModel && !sample && <label className="td-row tp-toggle">
          <span><strong>{t('plan.reviewReport', { model: availableModel.model })}</strong>
            <small>{t('plan.reviewReportScope')}</small></span>
          <input type="checkbox" data-testid="plan-review-report" disabled={locked}
            checked={options?.roles?.report === 'configured'} onChange={e => setRoleModel('report', e.target.checked)} />
        </label>}
        <button className="td-link" data-testid="plan-permissions" disabled={locked} onClick={() => switchPage(true)}>
          <Cpu size={17} />{t('research.planModel')}<span className="td-flex" /><ChevronRight size={15} />
        </button>
        <div className="td-plan-start">
          {feedback}
          <small><Clock size={14} />{t('plan.summary', { count: selected.length, models: budget.modelCalls })}</small>
          <button className="td-primary" data-testid="plan-start" disabled={locked || !!failure} onClick={onStart}>
            {t(busy ? 'research.starting' : 'research.startPlan')}<ArrowRight size={17} />
          </button>
        </div>
      </>}
    </aside>
  </div>;
}
