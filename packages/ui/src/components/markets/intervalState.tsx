import React from 'react';
import { atom, useAtom, useSetAtom } from 'jotai';
import { X } from 'lucide-react';
import type { PriceBasis } from '@finagent/core';
import { selectDesktopSymbolAtom } from '../../atoms';
import { persistedAtom } from '../../lib/persistedPrefs';
import { useTranslation } from 'react-i18next';

export interface Anchor { symbol:string; start:string; end:string; basis:PriceBasis; event?:string }
export const bookmarksAtom = persistedAtom<Anchor[]>('marketIntervals',[]);
export const returnRangeAtom = atom<Anchor|null>(null);
export function RangeArchive() {
  const { t } = useTranslation();
  const [items,set] = useAtom(bookmarksAtom);
  const restore = useSetAtom(returnRangeAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  return items.length ? <details className="mk-card mk-archive">
    <summary>{t('interval.archive')} · {items.length}</summary>
    {items.map((v,i)=><div className="td-row mk-divider" key={i}>
      <button data-testid="interval-return" onClick={()=>{restore(v);select(v.symbol);}}>
        {v.symbol} · {v.start} – {v.end} · {t('interval.'+v.basis)}{v.event && ' · '+t('interval.events')}</button>
      <button aria-label={t('markets.clear')} onClick={()=>set(items.filter(item=>item!==v))}><X size={15}/></button>
    </div>)}
  </details> : null;
}
