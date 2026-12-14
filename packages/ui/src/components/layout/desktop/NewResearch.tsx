import React, { useState } from 'react';
import { ArrowUp, AtSign, ChartNoAxesColumn, ChevronRight, ListRestart, Sparkle, X } from 'lucide-react';
import { atom, useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  activeSymbolAtom, agentPanelExpandedAtom, agentPanelVisibleAtom, createSessionAtom,
  desktopEnabledAtom, desktopPageAtom, selectDesktopSymbolAtom, sessionDraftAtomFamily, sessionInteractionLockedAtom,
} from '../../../atoms';
import { useFinagentClient } from '../../../client';
import { Dialog } from '../../primitives/Dialog';
import { TrailLogo } from '../../brand/TrailIdentity';
import { ResearchList, type DeskProps } from './ResearchDesk';
import { SYMBOL_REGEX } from './useDesktopData';

// Keep an unsubmitted question across workspace changes, never on disk.
const entryQuestion = atom('');
const entrySymbol = atom<string | null>(null);

export function NewResearch({ index, names, watchlist }: DeskProps) {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const store = useStore();
  const navigate = useSetAtom(desktopPageAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const active = useAtomValue(activeSymbolAtom);
  const [choice, setChoice] = useAtom(entrySymbol);
  const [question, setQuestion] = useAtom(entryQuestion);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const locked = useAtomValue(sessionInteractionLockedAtom);
  const ticker = choice ?? active ?? '';
  const symbol = ticker.trim().toUpperCase();
  const draft = question.trim();

  async function submit() {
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
    // ResearchService currently takes a symbol and strategy only. Keep the
    // question in a fresh, unsent assistant draft instead of dropping it.
    setCreating(true);
    try {
      const session = await store.set(createSessionAtom, client);
      if (!session) throw new Error();
      store.set(sessionDraftAtomFamily(session.id), draft);
      setQuestion('');
      setChoice(null);
      if (!store.get(desktopEnabledAtom) || store.get(desktopPageAtom) !== 'entry') return;
      select(symbol, 'entry');
      store.set(agentPanelVisibleAtom, true);
      store.set(agentPanelExpandedAtom, true);
    } catch {
      setError(t('navigation.createSessionFailed'));
    } finally {
      setCreating(false);
    }
  }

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
            <input autoComplete="off" placeholder={t('navigation.ticker')}
              aria-label={t('navigation.ticker')} value={ticker} disabled={creating} data-testid="entry-ticker"
              onChange={event => { setChoice(event.target.value); setError(''); }} />
            {ticker && <button type="button" disabled={creating} aria-label={t('navigation.clearTicker')}
              onClick={() => { setChoice(''); setError(''); }}><X size={15} /></button>}
          </div>
          <textarea rows={2} value={question} placeholder={t('navigation.entryQuestion')} disabled={creating}
            data-testid="entry-question" aria-label={t('navigation.entryQuestion')} onChange={event => {
              if (choice === null) setChoice(ticker);
              setQuestion(event.target.value);
            }} />
        </div>
        <div className="td-row">
          <div className="td-picks">{watchlist.slice(0, 4).map(item =>
            <button type="button" key={item} disabled={creating} aria-pressed={symbol === item} title={item}
              onClick={() => { setChoice(item); setError(''); }}>{names[item] || item}</button>)}</div>
          <button className="td-primary" type="submit" data-testid="entry-submit" disabled={creating || (!!draft && locked)}>
            {t(draft ? 'navigation.draftAssistant' : 'navigation.openResearch')}<ArrowUp size={18} />
          </button>
        </div>
      </form>
      <div className="td-entry-note">
        <Sparkle size={15} />{error ? <span role="alert">{error}</span>
          : t(draft && locked ? 'navigation.sessionSwitchLocked' : draft ? 'navigation.draftHint' : 'navigation.entryHint')}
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
