import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp, AtSign, BookOpenText, CalendarDays, ChartNoAxesColumn, ChevronDown, ChevronRight,
  CirclePlus, Files, GitFork, ListRestart, MessageSquarePlus, Sparkle, Telescope, X,
} from 'lucide-react';
import { atom, useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  activeSymbolAtom, agentPanelExpandedAtom, agentPanelVisibleAtom, createSessionAtom,
  desktopEnabledAtom, desktopPageAtom, selectDesktopSymbolAtom, sessionDraftAtomFamily, sessionInteractionLockedAtom,
} from '../../../atoms';
import {
  isMainlandStockSymbol, STRATEGY_IDS, type EffectiveResearchPlan, type ResearchReport, type ResearchRequestV1, type ResearchSource,
} from '@finagent/core';
import { focusedRunIdAtom } from '../../../atoms/workspaceAtoms';
import { researchRunsAtom } from '../../../atoms/researchAtoms';
import { mergeRun } from '../../research/useRunFeed';
import { strategyNameKey } from '../../research/StrategyPicker';
import { withDecisionDefault } from '../../filings/DecisionPicker';
import { PlanReview } from '../../research/PlanReview';
import { sourceLabels } from '../../research/ResearchRequest';
import { useFinagentClient } from '../../../client';
import { Dialog } from '../../primitives/Dialog';
import { TrailLogo } from '../../brand/TrailIdentity';
import { AttachmentPicker, ListingPicker, normalizeListing, VoiceInput } from './EntryTools';
import { useMode, useOpenSettings } from './DeskMode';
import { FilingManager } from '../../filings/FilingManager';
import { FilingReferences } from '../../filings/FilingReferences';
import { requestError, toggleReference, updateScope } from '../../filings/filings';
import type { DeskProps } from './ResearchDesk';

type Settings = Omit<ResearchRequestV1, 'symbol' | 'question'>;
const defaults: Settings = {
  version: 1, timeZone: 'Asia/Shanghai', mode: 'standard', strategyId: 'comprehensive',
  allowedSources: ['market', 'company', 'research'], model: 'local', options: { maxMinutes: 5 },
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 16, modelCalls: 1 },
};

// Preserve the unfinished question across workspace changes, never on disk.
interface Draft {
  fromExample?: boolean;
  symbol?: string;
  name?: string;
  question: string;
  attachment: string;
  automatic: boolean;
  settings: Settings;
}
const empty: Draft = { question: '', attachment: '', automatic: true, settings: defaults };
const entryDraft = atom(empty);
const hasDraftContent = (draft: Draft) => !!(draft.question || draft.attachment || draft.settings.filingRefs?.length);

// Prepare an editable question without running a task or overwriting an existing draft.
export const startResearchAtom = atom(
  get => get(entryDraft) !== empty,
  (get, set, question?: string) => {
    if (question && get(entryDraft) === empty) {
      set(entryDraft, { ...empty, question, symbol: get(activeSymbolAtom) ?? '' });
    }
    set(desktopPageAtom, 'entry');
  },
);

// A sample supplies a question only. In particular, never fall back to the
// example's active ticker, source references, cutoff or permissions.
export const sampleResearchAtom = atom(
  get => get(entryDraft) !== empty,
  (get, set, question: string) => {
    if (get(entryDraft) === empty) {
      set(entryDraft, { ...empty, fromExample: true, symbol: '', question,
        settings: { ...defaults, allowedSources: ['company'] } });
    }
    set(desktopPageAtom, 'entry');
  },
);

export const supplementAtom = atom(null, (get, set, symbol: string, question: string,
  scope?: Pick<Settings,'cutoff'|'filingRefs'>) => {
  if (hasDraftContent(get(entryDraft))) return false;
  set(entryDraft, { ...empty, symbol, question: question.slice(0, 500), settings: { ...defaults, ...scope } });
  set(selectDesktopSymbolAtom, symbol, 'entry');
  return true;
});

export const returnForEvidence = atom(null, (get, set, request: ResearchRequestV1) => {
  const { symbol, question, ...settings } = request;
  if (hasDraftContent(get(entryDraft))) return false;
  delete settings.filingRefs;
  set(entryDraft, { ...empty, symbol, question, settings: resetAccess(settings), automatic: false });
  return true;
});

export function suggestedMode(question: string): Settings['mode'] {
  if (/说明|意味着|能否|是否意味着|为什么|为何|归因|争议|矛盾|反证|导致|证明|原因|因果|反驳|\b(why|explain|cause|imply|prove|debate|contradict)\b/i.test(question)) return 'debate';
  const simpleQuote = /股价|报价|现价|行情|涨跌|\b(price|quote)\b/i.test(question);
  return simpleQuote && !/日线|分时|走势|趋势|财报|利润|估值|对比|历史|\b(trend|history|valuation|compare|kline)\b/i.test(question)
    ? 'quick' : 'standard';
}

// An edited tool list or private grant belongs to one reviewed request only.
export function resetAccess(settings: Settings, keepTools = false): Settings {
  const { maxMinutes = 5, followUp } = settings.options ?? {};
  return {
    ...settings, permissions: defaults.permissions, budget: { ...settings.budget, modelCalls: 1 },
    options: { maxMinutes, ...(followUp !== undefined && { followUp }),
      ...(keepTools && settings.options?.tools && { tools: settings.options.tools }) },
  };
}

export function NewResearch({ index, names, watchlist }: DeskProps) {
  const { t, i18n } = useTranslation();
  const openSettings = useOpenSettings();
  const deskMode = useMode();
  const client = useFinagentClient();
  const store = useStore();
  const navigate = useSetAtom(desktopPageAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const active = useAtomValue(activeSymbolAtom);
  const locked = useAtomValue(sessionInteractionLockedAtom);
  const [draft, setDraft] = useAtom(entryDraft);
  const { question, attachment, settings, automatic } = draft;
  const [plan, setPlan] = useState<EffectiveResearchPlan>();
  const reviewedSearch = useRef(false);
  const [dialog, setDialog] = useState<'picker' | 'attachment' | 'filings' | ResearchReport>();
  const [dropped, setDropped] = useState<File[]>();
  const [panel, setPanel] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const alive = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const ticker = draft.symbol ?? active ?? '';
  const symbol = normalizeListing(ticker);
  const searchByName = /\p{Script=Han}/u.test(ticker);
  const ownStock = isMainlandStockSymbol(symbol);
  const name = names[symbol] || draft.name;
  const prompt = [question.trim(), attachment].filter(Boolean).join('\n\n');
  const refs = settings.filingRefs ?? [];
  const local = !!attachment || refs.length > 0;
  const suggestion = suggestedMode(question || attachment);
  const mode = automatic ? suggestion : settings.mode;
  const room = attachment ? Math.max(0, 1000 - attachment.length - 2) : 1000;
  const submitLabel = t(prompt ? 'research.previewPlan' : 'navigation.openResearch');

  function edit(changes: Partial<Draft>, patch: Partial<Settings> = {}) {
    setError('');
    const keepTools = !('question' in changes || 'symbol' in changes || 'attachment' in changes ||
      'mode' in patch || 'strategyId' in patch || 'allowedSources' in patch);
    const next = updateScope({ ...settings, ...patch }, 'symbol' in changes);
    if (!next.filingRefs?.length) reviewedSearch.current = false;
    setDraft({ ...draft, symbol: ticker, ...changes, settings: resetAccess(next, keepTools) });
  }
  function append(text: string) {
    const next = question + text;
    if (next.length > room) setError(t('entry.fileSize'));
    else edit({ question: next });
    input.current?.focus();
  }
  function resume(report: ResearchReport) {
    const prior = report.plan?.request;
    if (!prior || prior.symbol !== report.symbol) return;
    const { question, symbol, ...saved } = prior;
    reviewedSearch.current = true;
    setDraft({ ...empty, symbol, question, settings: resetAccess(saved, true), automatic: false });
    setDialog(undefined);
    setPanel('');
    setError('');
    input.current?.focus();
  }

  async function submit(assistant = false) {
    if (creating || (assistant && (local || locked))) return;
    setError('');
    if (searchByName) {
      setDialog('picker');
      return;
    }
    if (draft.fromExample && !ownStock) {
      setError(t('entry.chooseMainland'));
      return;
    }
    if (!/^(?:\d{6}\.(?:SH|SZ)|[A-Z0-9]{1,6}\.(?:US|HK|SG|HAS))$/.test(symbol)) {
      setError(t('navigation.invalidSymbol'));
      return;
    }
    if (!prompt) {
      if (refs.length) { setError(t('filings.question')); return; }
      setDraft(empty);
      select(symbol, 'research');
      return;
    }
    if (prompt.length > 1000) { setError(t('entry.fileSize')); return; }
    if (!settings.allowedSources.length && !assistant) { setError(t('entry.needSource')); return; }
    setCreating(true);
    try {
      if (!assistant) {
        const draftRequest = { ...settings, mode, symbol, question: prompt };
        const request = reviewedSearch.current ? draftRequest : await withDecisionDefault(client, draftRequest);
        const result = await client.research?.preview?.(request);
        if (!result?.ok) setError(result ? t(requestError(result.error.code), result.error.message) : t('research.notAvailable'));
        else setPlan(result.data);
        return;
      }
      const session = await store.set(createSessionAtom, client);
      if (!session) throw new Error();
      store.set(sessionDraftAtomFamily(session.id), prompt);
      if (!alive.current) return;
      setDraft(empty);
      if (!store.get(desktopEnabledAtom) || store.get(desktopPageAtom) !== 'entry') return;
      select(symbol, 'entry');
      store.set(agentPanelVisibleAtom, true);
      store.set(agentPanelExpandedAtom, true);
    } catch {
      setError(t(assistant ? 'navigation.createSessionFailed' : 'research.notAvailable'));
    } finally {
      setCreating(false);
    }
  }

  async function start(preview: EffectiveResearchPlan) {
    setCreating(true);
    setError('');
    try {
      const result = await client.research?.start({ request: preview.request, planId: preview.id });
      if (!alive.current || !store.get(desktopEnabledAtom) || store.get(desktopPageAtom) !== 'entry') return;
      if (!result?.ok) {
        setError(result ? t(requestError(result.error.code), result.error.message) : t('research.notAvailable'));
        return;
      }
      const run = result.data;
      if (deskMode?.sample) deskMode.setHidden(true);
      store.set(researchRunsAtom, current => current.some(item => item.id === run.id) ? current : mergeRun(current, run));
      setDraft(empty);
      select(run.symbol, 'research');
      store.set(focusedRunIdAtom, run.id);
    } catch {
      setError(t('research.notAvailable'));
    } finally {
      setCreating(false);
    }
  }

  if (plan) return <PlanReview suggestion={suggestion} name={name} plan={plan} busy={creating} error={error} onStart={() => void start(plan)}
    onChange={next => { setError(''); setPlan(next); }} onBack={() => {
      const { symbol, question: reviewed, ...settings } = plan.request;
      reviewedSearch.current = !!settings.filingRefs?.length && !settings.options?.decision;
      setDraft({ ...draft, symbol, settings, automatic: automatic && suggestion === settings.mode,
        ...(reviewed !== prompt && { question: reviewed, attachment: '' }) });
      setError('');
      setPlan(undefined);
    }} />;

  const reports = index.reports?.slice(0, 2) ?? [];
  const allSources = settings.allowedSources.length === Object.keys(sourceLabels).length;
  const tools = [
    ['options', Telescope, automatic ? t('entry.auto') : t('plan.' + mode)],
    ['date', CalendarDays, settings.cutoff?.replace('T', ' ') ?? t('entry.current')],
    ['sources', Files, allSources ? t('entry.public') : t('entry.sources', { count: settings.allowedSources.length })],
  ] as const;
  return <div className="td-entry" onDragOver={event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  }} onDrop={event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    if (!client.filings || creating || dialog) return;
    setDropped(Array.from(event.dataTransfer.files));
    setDialog('filings');
  }}>
    <svg className="td-waves" viewBox="0 0 1314 380" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 26 }, (_, i) =>
        <path key={i} d={`M-20 ${94 + i * 4} C190 ${10 + i * 6} 280 300 490 235 S790 ${32 + i * 6} 964 ${184 + i * 3} S1160 ${200 - i * 3} 1340 163`} />)}
    </svg>
    {dialog === 'picker' && <ListingPicker watchlist={watchlist} names={names} mainlandOnly={draft.fromExample}
      initialQuery={searchByName ? ticker.trim() : ''} close={() => setDialog(undefined)}
      onPick={stock => { edit({ symbol: stock.symbol, name: stock.name }); setDialog(undefined); }} />}
    {dialog === 'attachment' && <AttachmentPicker room={1000 - question.length - (question ? 2 : 0)}
      filings={client.filings && (() => setDialog('filings'))}
      attach={text => { edit({ attachment: text }); setDialog(undefined); }} close={() => setDialog(undefined)} />}
    {dialog === 'filings' && client.filings && <FilingManager api={client.filings} symbol={symbol}
      company={settings.allowedSources.includes('company')} initialFiles={dropped} refs={refs}
      change={filingRefs => edit({}, { filingRefs })}
      close={() => { setDialog(undefined); setDropped(undefined); input.current?.focus(); }} />}
    {typeof dialog === 'object' && <Dialog open title={t('entry.replace')} onClose={() => setDialog(undefined)}>
      <p className="td-entry-help">{dialog.plan?.request.question}</p>
      <div className="td-row">
        <button type="button" className="td-outline" onClick={() => setDialog(undefined)}>{t('common.cancel')}</button>
        <button type="button" className="td-primary" data-testid="entry-confirm-resume" onClick={() => resume(dialog)}>
          {t('navigation.continueResearch')}
        </button>
      </div>
    </Dialog>}
    <div className="td-entry-inner">
      <div className="td-entry-logo"><TrailLogo /><Sparkle className="td-gem" size={23} /></div>
      <h2>{t('navigation.newHeading')}<span>{t('navigation.newAccent')}</span>{t('navigation.newEnd')}</h2>
      <form className="td-entry-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <div className="td-question">
          <div className="td-ticker">
            <button type="button" disabled={creating} aria-label={t('entry.pickTitle')} title={t('entry.pickTitle')}
              data-testid="entry-picker" onClick={() => setDialog('picker')}><AtSign size={16} /></button>
            <label className="td-entry-symbol" title={ticker}>
              <input autoComplete="off" placeholder={t('entry.ticker')} value={ticker} aria-label={t('entry.search')}
                disabled={creating} data-testid="entry-ticker" onChange={event => {
                  const value = event.target.value;
                  if (value === '@') setDialog('picker');
                  else edit({ symbol: value, name: undefined });
                }} />
              {name && name !== symbol && <span>{name}</span>}
            </label>
            {ticker && <button type="button" disabled={creating} aria-label={t('navigation.clearTicker')}
              data-testid="entry-clear" onClick={() => edit({ symbol: '', name: undefined })}><X size={14} /></button>}
          </div>
          <textarea rows={draft.fromExample ? 3 : 2} ref={input} maxLength={room} value={question}
            placeholder={t('navigation.entryQuestion')} disabled={creating}
            data-testid="entry-question" aria-label={t('navigation.entryQuestion')}
            onKeyDown={e => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            onChange={event => {
              const value = event.target.value;
              if (value === '@' || /\s@$/.test(value)) setDialog('picker');
              else edit({ question: value });
            }} />
        </div>
        {attachment && <div className="td-attached-text">
          <div className="td-row">
            <b>{t('entry.reviewText')}</b>
            <button type="button" data-testid="entry-attach-remove" disabled={creating} className="td-icon"
              aria-label={t('entry.removeText')} onClick={() => edit({ attachment: '' })}><X size={16} /></button>
          </div>
          <p data-testid="entry-attached-text">{attachment}</p>
        </div>}
        {!!refs.length && dialog !== 'filings' && <FilingReferences context="entry" refs={refs} symbol={symbol}
          remove={creating ? undefined : target => edit({}, { filingRefs: toggleReference(refs, target) })} />}
        <div className="td-entry-toolbar">
          <button type="button" className="td-icon" data-testid="entry-attachment" title={t('entry.attach')}
            aria-label={t('entry.attach')} disabled={creating} onClick={() => setDialog('attachment')}><CirclePlus size={21} /></button>
          {tools.map(([key, Icon, title]) =>
            <button key={key} data-testid={'entry-' + key} type="button" className="td-entry-tool"
              aria-expanded={panel === key} aria-controls="entry-settings" disabled={creating}
              onClick={() => setPanel(panel === key ? '' : key)}>
              <Icon size={17} />{title}<ChevronDown size={13} />
            </button>)}
          <span className="td-flex" />
          {prompt && <button type="button" className="td-icon" data-testid="entry-assistant"
            aria-label={t('navigation.draftAssistant')} title={t(local ? 'entry.noDraft' : 'navigation.draftAssistant')}
            disabled={creating || locked || local} onClick={() => void submit(true)}><MessageSquarePlus size={18} /></button>}
          <VoiceInput key={symbol + question} disabled={creating || !!dialog} append={append} focus={() => input.current?.focus()} />
          <button className="td-primary" type="submit" data-testid="entry-submit" disabled={creating}
            title={submitLabel} aria-label={submitLabel}><ArrowUp size={22} /></button>
        </div>
        {panel && <fieldset className="td-request-controls" id="entry-settings" disabled={creating}>
          <label>{t('research.planStrategy')}
            <select data-testid="entry-strategy" value={settings.strategyId}
              onChange={e => edit({}, { strategyId: e.target.value as Settings['strategyId'] })}>
              {STRATEGY_IDS.map(id => <option key={id} value={id}>{t(strategyNameKey(id))}</option>)}
            </select>
          </label>
          <label>{t('research.planMode')}
            <select data-testid="entry-mode" value={mode}
              onChange={e => edit({ automatic: false }, { mode: e.target.value as Settings['mode'] })}>
              {['standard', 'quick', 'debate'].map(id => <option key={id} value={id}>{t('plan.' + id)}</option>)}
            </select>
          </label>
          <label>{t('research.planTime')}
            <input type="datetime-local" data-testid="entry-cutoff" value={settings.cutoff ?? ''}
              onChange={e => edit({}, { cutoff: e.target.value || undefined })} />
          </label>
          <label>{t('research.planZone')}
            <select data-testid="entry-zone" value={settings.timeZone}
              onChange={e => edit({}, { timeZone: e.target.value })}>
              {['Asia/Shanghai', 'UTC', 'Asia/Hong_Kong', 'Asia/Singapore', 'America/New_York', 'Europe/London'].map(zone =>
                <option key={zone}>{zone}</option>)}
            </select>
          </label>
          <label>{t('research.planBudget')}
            <select data-testid="entry-budget" value={settings.budget.toolCalls}
              onChange={e => edit({}, { budget: { toolCalls: Number(e.target.value), modelCalls: 1 } })}>
              {Array.from({ length: 16 }, (_, i) => <option key={i}>{i + 1}</option>)}
            </select>
          </label>
          <div className="td-actions">
            <label><input type="checkbox" checked={automatic} data-testid="entry-auto"
              onChange={e => edit({ automatic: e.target.checked }, { mode })} />{t('entry.auto')}</label>
            {t('research.planSources')}
            {(Object.keys(sourceLabels) as ResearchSource[]).map(source => <label key={source}>
              <input type="checkbox" data-testid={'entry-source-' + source} checked={settings.allowedSources.includes(source)}
                onChange={e => edit({}, { allowedSources: e.target.checked
                  ? [...settings.allowedSources, source] : settings.allowedSources.filter(key => key !== source) })} />
              {t(sourceLabels[source])}
            </label>)}
          </div>
          <p>{t('research.planHint')}</p>
        </fieldset>}
      </form>
      <div className="td-entry-note">
        <GitFork size={15} />
        {error ? <span role="alert">{error}</span> : prompt ? <>
          <button type="button" data-testid="entry-suggest" className="td-entry-recommend" disabled={creating}
            onClick={() => { edit({ automatic: true }, { mode: suggestion }); setPanel('options'); }}>
            {t('entry.suggest', { mode: t('plan.' + suggestion) })}
          </button>
          <span>{t('entry.hint.' + suggestion)}</span>
        </> : <span>{t('navigation.entryHint')}</span>}
        {prompt ? <button className="td-link" data-testid="entry-preview" disabled={creating} onClick={() => void submit()}>
          {t('research.previewPlan')}<ChevronRight size={15} /></button>
          : <button className="td-link" onClick={() => navigate('tasks')}>{t('navigation.tasks')}<ChevronRight size={15} /></button>}
      </div>
      {draft.fromExample ? <section className="td-entry-guide" data-testid="entry-guide">
        <div>
          <b>{t(!ownStock ? 'entry.chooseMainland' : refs.length ? 'entry.checkEvidence' : 'entry.chooseEvidence')}</b>
          <p>{t('entry.exampleScope')}</p>
        </div>
        <div className="td-actions">
          <button type="button" className={ownStock ? 'td-link' : 'td-outline'} disabled={creating}
            data-testid="entry-choose-stock" onClick={() => setDialog('picker')}><AtSign size={16}/>{t('entry.pickTitle')}</button>
          {client.filings && <button type="button" className="td-outline" disabled={creating || !ownStock}
            data-testid="entry-own-filings" onClick={() => {
              if (!settings.allowedSources.includes('company')) { setPanel('sources'); setError(t('filings.scope')); return; }
              setDialog('filings');
            }}><Files size={16}/>{t('filings.library')}</button>}
          <button type="button" className="td-link" disabled={creating} data-testid="entry-connections"
            onClick={() => openSettings('connections')}>{t('entry.connectData')}<ChevronRight size={15}/></button>
          <button type="button" className="td-icon" disabled={creating} data-testid="entry-end-guide"
            title={t('entry.endGuide')} aria-label={t('entry.endGuide')}
            onClick={() => setDraft({ ...draft, fromExample: false })}><X size={16}/></button>
        </div>
      </section> : <div className="td-shortcuts">
        <button type="button" disabled={creating} data-testid="entry-financials" onClick={() => append(t('entry.prompt'))}>
          <BookOpenText size={17} />{t('entry.financials')}</button>
        <button onClick={() => navigate('compare')}><ChartNoAxesColumn size={17} />{t('navigation.quickCompare')}</button>
        <button onClick={() => navigate('thesis')}><ListRestart size={17} />{t('navigation.quickThesis')}</button>
      </div>}
      {(reports.length > 0 || index.loading || !index.reports || index.incomplete) && <section className="td-entry-history" data-testid="desktop-list-archive">
        <div className="td-row">
          <h3>{t('navigation.continueResearch')}</h3>
          <button className="td-link" onClick={() => navigate('archive')}>{t('entry.archive')}<ChevronRight size={15} /></button>
        </div>
        {!reports.length && <p role="status">{t(index.loading ? 'navigation.pending' : 'navigation.loadFailed')}</p>}
        {reports.map(report => {
          const prior = report.plan?.request;
          const canResume = prior?.symbol === report.symbol;
          const open = () => select(report.symbol, 'research', report.id);
          return <div key={report.id} className="td-entry-recent">
            <button type="button" disabled={creating} data-testid={'entry-continue-' + report.id}
              onClick={() => canResume ? (hasDraftContent(draft) ? setDialog(report) : resume(report)) : open()}>
              <ChartNoAxesColumn size={18} /><b>{names[report.symbol] || report.symbol}</b>
              <span>{canResume ? prior.question : report.summary}</span>
              <small className="td-badge" data-status={report.runStatus}>{t('research.runStatus.' + report.runStatus)}</small>
              <time>{new Date(report.generatedAt).toLocaleString(i18n.language, {
                month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
              })}</time>
            </button>
            <button className="td-icon" disabled={creating} data-report-id={report.id} data-testid={'entry-open-' + report.id}
              title={t('navigation.openResearch')} aria-label={t('navigation.openResearch') + ' ' + report.symbol}
              onClick={open}><ChevronRight size={17} /></button>
          </div>;
        })}
      </section>}
    </div>
  </div>;
}
