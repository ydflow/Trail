import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, AtSign, ChartNoAxesColumn, ChevronRight, ListRestart, Sparkle, X } from 'lucide-react';
import { atom, useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  activeSymbolAtom, agentPanelExpandedAtom, agentPanelVisibleAtom, createSessionAtom,
  desktopEnabledAtom, desktopPageAtom, selectDesktopSymbolAtom, sessionDraftAtomFamily, sessionInteractionLockedAtom,
} from '../../../atoms';
import { STRATEGY_IDS, type EffectiveResearchPlan, type ResearchRequestV1, type ResearchSource } from '@finagent/core';
import { focusedRunIdAtom } from '../../../atoms/workspaceAtoms';
import { researchRunsAtom } from '../../../atoms/researchAtoms';
import { mergeRun } from '../../research/useRunFeed';
import { strategyNameKey } from '../../research/StrategyPicker';
import { PlanReview, sourceLabels } from '../../research/ResearchRequest';
import { useFinagentClient } from '../../../client';
import { Dialog } from '../../primitives/Dialog';
import { TrailLogo } from '../../brand/TrailIdentity';
import { ResearchList, type DeskProps } from './ResearchDesk';
import { SYMBOL_REGEX } from './useDesktopData';

// Keep an unsubmitted question across workspace changes, never on disk.
const entryQuestion = atom('');
const entrySymbol = atom<string | null>(null);

type Settings = Omit<ResearchRequestV1, 'symbol' | 'question'>;
const defaults: Settings = {
  version: 1, timeZone: 'Asia/Shanghai', mode: 'standard', strategyId: 'comprehensive',
  allowedSources: ['market', 'company', 'research'], model: 'local',
  permissions: { personalNotes: false, portfolio: false, externalModel: false },
  budget: { toolCalls: 16, modelCalls: 1 },
};
const entrySettings = atom(defaults);

export function NewResearch({ index, names, watchlist }: DeskProps) {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const store = useStore();
  const navigate = useSetAtom(desktopPageAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const active = useAtomValue(activeSymbolAtom);
  const [choice, setChoice] = useAtom(entrySymbol);
  const [question, setQuestion] = useAtom(entryQuestion);
  const [settings, configure] = useAtom(entrySettings);
  const [plan, setPlan] = useState<EffectiveResearchPlan>();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const locked = useAtomValue(sessionInteractionLockedAtom);
  const ticker = choice ?? active ?? '';
  const symbol = ticker.trim().toUpperCase();
  const draft = question.trim();

  async function submit(assistant = false) {
    setError('');
    if (!SYMBOL_REGEX.test(symbol)) {
      setError(t('navigation.invalidSymbol'));
      return;
    }
    if (!draft) {
      setChoice(null);
      select(symbol, 'research');
      return;
    }
    setCreating(true);
    try {
      if (!assistant) {
        const result = await client.research?.preview?.({ ...settings, symbol, question: draft });
        if (!result?.ok) setError(result ? t('research.' + result.error.code, result.error.message) : t('research.notAvailable'));
        else setPlan(result.data);
        return;
      }
      const session = await store.set(createSessionAtom, client);
      if (!session) throw new Error();
      store.set(sessionDraftAtomFamily(session.id), draft);
      if (!alive.current) return;
      setQuestion('');
      configure(defaults);
      setChoice(null);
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
        setError(result ? t('research.' + result.error.code, result.error.message) : t('research.notAvailable'));
        return;
      }
      const run = result.data;
      store.set(researchRunsAtom, current => current.some(item => item.id === run.id) ? current : mergeRun(current, run));
      setQuestion('');
      setChoice(null);
      configure(defaults);
      select(run.symbol, 'research');
      store.set(focusedRunIdAtom, run.id);
    } catch {
      setError(t('research.notAvailable'));
    } finally {
      setCreating(false);
    }
  }

  if (plan) return <PlanReview plan={plan} busy={creating} error={error} onStart={() => void start(plan)}
    onBack={() => { setError(''); setPlan(undefined); }} />;

  return <div className="td-entry">
    <svg className="td-waves" viewBox="0 0 1314 380" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 26 }, (_, i) =>
        <path key={i} d={`M-20 ${94 + i * 4} C190 ${10 + i * 6} 280 300 490 235 S790 ${32 + i * 6} 964 ${184 + i * 3} S1160 ${200 - i * 3} 1340 163`} />)}
    </svg>
    <Dialog open={picking} onClose={() => setPicking(false)} title={t('navigation.following')}>
      <div className="td-tools">
        {watchlist.map(item => <button key={item} type="button" onClick={() => {
          setChoice(item);
          setError('');
          setPicking(false);
        }}>{names[item] || item} {names[item] && names[item] !== item ? item : ''}</button>)}
        {!watchlist.length && <p>{t('navigation.watchlistEmpty')}</p>}
      </div>
    </Dialog>
    <div className="td-entry-inner">
      <div className="td-entry-logo"><TrailLogo /><Sparkle className="td-gem" size={23} /></div>
      <h2>{t('navigation.newHeading')}<span>{t('navigation.newAccent')}</span>{t('navigation.newEnd')}</h2>
      <form className="td-entry-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <div className="td-question">
          <div className="td-ticker">
            <button type="button" disabled={creating} aria-label={t('navigation.following')} title={t('navigation.following')}
              onClick={() => setPicking(true)}><AtSign size={16} /></button>
            <input autoComplete="off" placeholder="600519.SH"
              aria-label={t('navigation.ticker')} value={ticker} disabled={creating} data-testid="entry-ticker"
              onChange={event => { setChoice(event.target.value); setError(''); }} />
            {ticker && <button type="button" disabled={creating} aria-label={t('navigation.clearTicker')}
              onClick={() => { setChoice(''); setError(''); }}><X size={15} /></button>}
          </div>
          <textarea rows={2} maxLength={1000} value={question} placeholder={t('navigation.entryQuestion')} disabled={creating}
            data-testid="entry-question" aria-label={t('navigation.entryQuestion')} onChange={event => {
              if (choice === null) setChoice(ticker);
              setQuestion(event.target.value);
            }} />
        </div>
        {draft && <fieldset className="td-request-controls" disabled={creating}>
          <label>{t('research.planStrategy')}
            <select data-testid="entry-strategy" value={settings.strategyId}
              onChange={e => configure({ ...settings, strategyId: e.target.value as Settings['strategyId'] })}>
              {STRATEGY_IDS.map(id => <option key={id} value={id}>{t(strategyNameKey(id))}</option>)}
            </select>
          </label>
          <label>{t('research.planMode')}
            <select data-testid="entry-mode" value={settings.mode}
              onChange={e => configure({ ...settings, mode: e.target.value as Settings['mode'] })}>
              <option value="standard">{t('research.planStandard')}</option>
              <option value="quick">{t('research.planQuick')}</option>
            </select>
          </label>
          <label>{t('research.planTime')}
            <input type="datetime-local" data-testid="entry-cutoff" value={settings.cutoff ?? ''}
              onChange={e => configure({ ...settings, cutoff: e.target.value || undefined })} />
          </label>
          <label>{t('research.planZone')}
            <select data-testid="entry-zone" value={settings.timeZone}
              onChange={e => configure({ ...settings, timeZone: e.target.value })}>
              {['Asia/Shanghai', 'UTC', 'Asia/Hong_Kong', 'Asia/Singapore', 'America/New_York', 'Europe/London'].map(zone =>
                <option key={zone}>{zone}</option>)}
            </select>
          </label>
          <label>{t('research.planBudget')}
            <select data-testid="entry-budget" value={settings.budget.toolCalls}
              onChange={e => configure({ ...settings, budget: { toolCalls: Number(e.target.value), modelCalls: 1 } })}>
              {Array.from({ length: 16 }, (_, i) => <option key={i}>{i + 1}</option>)}
            </select>
          </label>
          <div className="td-actions">
            {t('research.planSources')}
            {(Object.keys(sourceLabels) as ResearchSource[]).map(source => <label key={source}>
              <input type="checkbox" data-testid={'entry-source-' + source} checked={settings.allowedSources.includes(source)}
                onChange={e => configure({ ...settings, allowedSources: e.target.checked
                  ? [...settings.allowedSources, source] : settings.allowedSources.filter(key => key !== source) })} />
              {t(sourceLabels[source])}
            </label>)}
          </div>
        </fieldset>}
        <div className="td-row">
          {draft ? <button type="button" className="td-link" data-testid="entry-assistant"
            disabled={creating || locked} onClick={() => void submit(true)}>{t('navigation.draftAssistant')}</button>
          : <div className="td-picks">{watchlist.slice(0, 4).map(item =>
            <button type="button" key={item} disabled={creating} aria-pressed={symbol === item} title={item}
              onClick={() => { setChoice(item); setError(''); }}>{names[item] || item}</button>)}</div>}
          <button className="td-primary" type="submit" data-testid="entry-submit" disabled={creating}>
            {t(draft ? 'research.previewPlan' : 'navigation.openResearch')}<ArrowUp size={18} />
          </button>
        </div>
      </form>
      <div className="td-entry-note">
        <Sparkle size={15} />{error ? <span role="alert">{error}</span>
          : t(draft ? 'research.planHint' : 'navigation.entryHint')}
        <button className="td-link" onClick={() => navigate('tasks')}>{t('navigation.tasks')}<ChevronRight size={15} /></button>
      </div>
      <div className="td-shortcuts">
        <button onClick={() => navigate('compare')}><ChartNoAxesColumn size={17} />{t('navigation.quickCompare')}</button>
        <button onClick={() => navigate('thesis')}><ListRestart size={17} />{t('navigation.quickThesis')}</button>
      </div>
      <ResearchList page="archive" names={names} index={index} preview resume />
    </div>
  </div>;
}
