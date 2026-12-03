import { atom } from 'jotai';
import { atomFamily } from 'jotai/utils';
import type { Quote } from '@finagent/core';
import type { FinagentClient } from '../client';
import { demoQuote, hasDemoQuote } from '../demo/demoData';

const CACHE_TTL = 30 * 1000; // 30 seconds

interface QuoteCache {
  data: Quote | null;
  timestamp: number;
  loading: boolean;
  error: string | null;
  /** True when `data` is built-in sample data (no live provider available). */
  isDemo: boolean;
}

// Quote cache atom family
export const quoteCacheAtomFamily = atomFamily((symbol: string) =>
  atom<QuoteCache>({
    data: null,
    timestamp: 0,
    loading: false,
    error: null,
    isDemo: false,
  })
);

// Watchlist atoms
export const watchlistAtom = atom<string[]>(['AAPL.US', 'TSLA.US', 'NVDA.US']);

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
  async (_get, set, input: { client: FinagentClient; symbol: string }) => {
    const { client, symbol } = input;
    // Set loading state
    set(quoteCacheAtomFamily(symbol), (cache) => ({
      ...cache,
      loading: true,
    }));

    try {
      const result = await client.market.getQuote(symbol);
      if (!result.ok) {
        throw new Error(result.error.message);
      }
      const quote = result.data;

      set(quoteCacheAtomFamily(symbol), {
        data: quote,
        timestamp: Date.now(),
        loading: false,
        error: null,
        isDemo: false,
      });

      return quote;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to fetch quote';
      set(quoteCacheAtomFamily(symbol), (cache) => {
        if (cache.data) return { ...cache, loading: false, error: errorMessage };
        const demo = hasDemoQuote(symbol) ? demoQuote(symbol) : null;
        return { ...cache, data: demo, isDemo: demo != null, loading: false, error: errorMessage };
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
    set(pendingAtom, null);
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
