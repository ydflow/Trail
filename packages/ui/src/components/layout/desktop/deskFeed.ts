import { atom } from 'jotai';
import type { Quote } from '@finagent/core';
import { quoteCacheAtomFamily, watchlistAtom } from '../../../atoms/quoteAtoms';

export function isDeskQuote(data: Quote | null, symbol: string): data is Quote {
  return data !== null && data.symbol === symbol && Number.isFinite(data.lastPrice) && data.lastPrice > 0
    && Number.isFinite(data.timestamp) && data.timestamp > 0 && !data.timestampUnverified;
}

// Use only the real watchlist cache. Sample prices never enter the store or a research request.
export const deskFeedAtom = atom(get => {
  const current: Quote[] = [];
  const cached: Quote[] = [];
  let failed = false;
  for (const symbol of get(watchlistAtom)) {
    const { data, isDemo, error } = get(quoteCacheAtomFamily(symbol));
    if (error) failed = true;
    if (isDemo || !isDeskQuote(data, symbol)) continue;
    (error ? cached : current).push(data);
  }
  if (!current.length && !cached.length) return null;
  const rows = current.length ? current : cached;
  const stamp = Math.max(...rows.map(q => q.timestamp));
  const kind = !current.length ? 'cached' : current.every(q => q.source === 'tushare') ? 'daily' : 'provider';
  return { kind, stamp, rows, partial: failed && current.length > 0 };
});
