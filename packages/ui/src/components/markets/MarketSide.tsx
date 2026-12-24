import React, { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, ChevronDown, PanelRightClose, Sparkle } from 'lucide-react';
import { useSetAtom, useStore } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  agentPanelExpandedAtom, agentPanelVisibleAtom, createSessionAtom, desktopPageAtom, sessionDraftAtomFamily,
} from '../../atoms';
import { useFinagentClient } from '../../client';
import type { DeskProps } from '../layout/desktop/ResearchDesk';

export type MarketProps = DeskProps & { aside: HTMLDivElement | null; toolbar: HTMLDivElement | null };
export function useMarketText() {
  const { t } = useTranslation();
  return (k: string) => t('markets.'+k);
}

export function MarketSide({ aside, context, question, children, actions, compose = true, collapsible = false }: {
  aside: MarketProps['aside']; context: string; question?: string; children: ReactNode; actions?: ReactNode; compose?: boolean; collapsible?: boolean;
}) {
  const tr = useMarketText();
  const { t } = useTranslation();
  const client = useFinagentClient();
  const store = useStore();
  const show = useSetAtom(agentPanelVisibleAtom);
  const [input, write] = useState('');
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  async function draft() {
    const page = store.get(desktopPageAtom);
    wait(true);
    try {
      const created = await store.set(createSessionAtom, client);
      if (!created) throw Error();
      store.set(sessionDraftAtomFamily(created.id), context+'\n'+input.trim());
      write(current => current === input ? '' : current);
      fail(false);
      if (page === store.get(desktopPageAtom)) store.set(agentPanelExpandedAtom,true);
    } catch { fail(true); } finally { wait(false); }
  }
  const body = <section className="mk-side">
    <header><Sparkle className="td-gem" size={21}/>{tr('account')}
      {aside && <button className="td-icon" aria-label={tr('hide')} onClick={() => show(false)}><PanelRightClose size={16}/></button>}
    </header>
    <div className="mk-conversation">
      {question && <p className="mk-question">{question}</p>}
      <b className="td-actions"><Sparkle className="td-gem" size={18}/>Trail</b>
      {children}
      <div className="td-flex"/>
      {actions}
    </div>
    {compose && <form onSubmit={e => { e.preventDefault(); void draft(); }}>
      <span data-testid="context-chip" title={context}>@ {context}</span>
      <textarea value={input} data-testid="market-ask" aria-label={tr('ask')} onChange={e => write(e.target.value)}
        placeholder={tr('ask')} maxLength={500}/>
      <div className="td-row"><small>{failed ? t('navigation.createSessionFailed') : tr('local')}</small>
        <button data-testid="market-draft" className="td-icon" disabled={busy || !input.trim()} title={tr('draft')} aria-label={tr('draft')}><ArrowUp size={18}/></button></div>
    </form>}
  </section>;
  if (aside) return createPortal(body,aside);
  if (!collapsible) return body;
  return <details className="ws-inline-assistant" data-testid="market-hints">
    <summary><Sparkle className="td-gem" size={19}/>{tr('account')}<ChevronDown size={17}/></summary>
    {body}
  </details>;
}
