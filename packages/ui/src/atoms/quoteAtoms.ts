import { atom } from 'jotai';
import { atomFamily } from 'jotai/utils';
import { DEFAULT_WATCHLIST_SYMBOLS, isMainlandStockSymbol, type Quote } from '@finagent/core';
import type { FinagentClient } from '../client';
import { demoQuote, hasDemoQuote } from '../demo/demoData';
import { persistedAtom } from '../lib/persistedPrefs';

const CACHE_TTL = 30 * 1000; // 30 seconds

interface QuoteCache {
  data: Quote | null;
  timestamp: number;
  loading: boolean;
  error: string | null;
  timedOut?: boolean;
  /** True when `data` is built-in sample data (no live provider available). */
  isDemo: boolean;
}

const emptyQuote = (): QuoteCache => ({
  data: null, timestamp: 0, loading: false, error: null, isDemo: false,
});
export const quoteCacheAtomFamily = atomFamily((_symbol: string) => atom<QuoteCache>(emptyQuote()));

// Changes to the stock directory affect names only, never quotes or daily bars.
export const mainlandDirectoryRevisionAtom = atom(0);
export const mainlandSourceRevisionAtom = atom(0);

// Watchlist atoms
export const watchlistAtom = persistedAtom<string[]>('watchlist', [...DEFAULT_WATCHLIST_SYMBOLS]);

/** Latest provider timestamp (epoch seconds), excluding generated sample quotes. */
export const watchlistLatestTimestampAtom = atom<number | undefined>((get) => {
  const watchlist = get(watchlistAtom);
  let latest: number | undefined;
  for (const symbol of watchlist) {
    const cache = get(quoteCacheAtomFamily(symbol));
    if (cache.isDemo) continue;
    const ts = cache.data?.timestamp;
    if (ts && (!latest || ts > latest)) latest = ts;
  }
  return latest;
});

// Add symbol to watchlist
export const addToWatchlistAtom = atom(
  null,
  (_get, set, symbol: string) => {
    set(watchlistAtom, (list) => {
      if (list.includes(symbol)) return list;
      return [...list, symbol];
    });
  }
);

// Remove symbol from watchlist
export const removeFromWatchlistAtom = atom(
  null,
  (_get, set, symbol: string) => {
    set(watchlistAtom, (list) => list.filter((s) => s !== symbol));
  }
);

const requestQuoteAtom = atom(
  null,
  async (get, set, input: { client: FinagentClient; symbol: string }) => {
    const { client, symbol } = input;
    const mainland = isMainlandStockSymbol(symbol);
    const revision = mainland ? get(mainlandSourceRevisionAtom) : null;
    const superseded = () => mainland && revision !== get(mainlandSourceRevisionAtom);
    // Set loading state
    set(quoteCacheAtomFamily(symbol), (cache) => ({
      ...cache,
      loading: true,
    }));

    let timedOut = false;
    try {
      const result = await client.market.getQuote(symbol);
      if (superseded()) return null;
      if (!result.ok) {
        timedOut = result.error.code === 'TIMEOUT';
        throw new Error(result.error.message);
      }
      const quote = result.data;

      set(quoteCacheAtomFamily(symbol), {
        data: quote,
        timestamp: Date.now(),
        loading: false,
        error: null,
        timedOut,
        isDemo: false,
      });

      return quote;
    } catch (error) {
      if (superseded()) return null;
      const errorMessage = error instanceof Error ? error.message : 'Failed to fetch quote';
      set(quoteCacheAtomFamily(symbol), (cache) => {
        if (cache.data && !(mainland && cache.isDemo)) return { ...cache, loading: false, error: errorMessage, timedOut };
        const demo = !mainland && hasDemoQuote(symbol) ? demoQuote(symbol) : null;
        return { ...cache, data: demo, isDemo: demo != null, loading: false, error: errorMessage, timedOut };
      });
      return null;
    }
  }
);

// The header, watchlist timer and manual refresh can request the same quote together.
const pendingQuoteAtomFamily = atomFamily((_symbol: string) =>
  atom<{ request: Promise<Quote | null> } | null>(null)
);

export const fetchQuoteAtom = atom(null, async (get, set, input: { client: FinagentClient; symbol: string }) => {
  const pendingAtom = pendingQuoteAtomFamily(input.symbol);
  const pending = get(pendingAtom);
  if (pending) return pending.request;
  const request = set(requestQuoteAtom, input);
  set(pendingAtom, { request });
  try {
    return await request;
  } finally {
    if (get(pendingAtom)?.request === request) set(pendingAtom, null);
  }
});

/** Invalidate even off-screen stocks. Only watched stocks need an immediate request on the new route. */
export const resetMainlandQuotesAtom = atom(null, (get, set, client: FinagentClient | null) => {
  set(mainlandSourceRevisionAtom, revision => revision + 1);
  for (const symbol of quoteCacheAtomFamily.getParams()) {
    if (!isMainlandStockSymbol(symbol)) continue;
    set(quoteCacheAtomFamily(symbol), emptyQuote());
    set(pendingQuoteAtomFamily(symbol), null);
  }
  if (client) {
    for (const symbol of get(watchlistAtom)) {
      if (isMainlandStockSymbol(symbol)) void set(fetchQuoteAtom, { client, symbol });
    }
  }
});

// Check if quote cache is stale
export const isQuoteStaleAtom = atomFamily((symbol: string) =>
  atom((get) => {
    const cache = get(quoteCacheAtomFamily(symbol));
    if (!cache.data) return true;
    return Date.now() - cache.timestamp > CACHE_TTL;
  })
);

/**
 * True when every watchlist symbol currently renders sample data (the live
 * provider was unavailable for all of them). Drives the `DemoBadge` on the
 * watchlist/movers surfaces. Empty watchlist → false (nothing is demo).
 */
export const watchlistQuotesAreDemoAtom = atom<boolean>((get) => {
  const watchlist = get(watchlistAtom);
  if (watchlist.length === 0) return false;
  return watchlist.every((symbol) => {
    const cache = get(quoteCacheAtomFamily(symbol));
    return cache.data != null && cache.isDemo;
  });
});
