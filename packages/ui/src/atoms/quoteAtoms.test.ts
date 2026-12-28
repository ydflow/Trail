import { describe, expect, it } from 'bun:test';
import { createStore } from 'jotai';
import {
  fetchQuoteAtom,
  mainlandDirectoryRevisionAtom,
  mainlandSourceRevisionAtom,
  quoteCacheAtomFamily,
  resetMainlandQuotesAtom,
  watchlistAtom,
  watchlistLatestTimestampAtom,
  watchlistQuotesAreDemoAtom,
} from './quoteAtoms';
import type { ApiResult, Quote } from '@finagent/core';
import { fallbackClient } from '../client';

function quote(ts: number): Quote {
  return {
    symbol: 'X',
    lastPrice: 1,
    change: 0,
    changePercent: 0,
    volume: 0,
    timestamp: ts,
    high: 1,
    low: 1,
    open: 1,
    prevClose: 1,
  };
}

it('starts with the mainland research watchlist and keeps explicit user choices', () => {
  const store = createStore();
  expect(store.get(watchlistAtom)).toEqual(['600519.SH', '300750.SZ', '600276.SH', '688981.SH']);
  store.set(watchlistAtom, ['0700.HK']);
  expect(store.get(watchlistAtom)).toEqual(['0700.HK']);
});

describe('watchlistLatestTimestampAtom', () => {
  it('returns the newest quote timestamp across the watchlist', () => {
    const store = createStore();
    store.set(watchlistAtom, ['AAPL.US', 'TSLA.US']);
    store.set(quoteCacheAtomFamily('AAPL.US'), {
      data: quote(100),
      timestamp: 1,
      loading: false,
      error: null,
      isDemo: false,
    });
    store.set(quoteCacheAtomFamily('TSLA.US'), {
      data: quote(300),
      timestamp: 1,
      loading: false,
      error: null,
      isDemo: false,
    });
    expect(store.get(watchlistLatestTimestampAtom)).toBe(300);
  });

  it('is undefined when no quote has loaded yet', () => {
    const store = createStore();
    store.set(watchlistAtom, ['AAPL.US']);
    expect(store.get(watchlistLatestTimestampAtom)).toBeUndefined();
  });
});

describe('watchlistQuotesAreDemoAtom', () => {
  it('is false when the watchlist is empty or holds real data', () => {
    const store = createStore();
    store.set(watchlistAtom, []);
    expect(store.get(watchlistQuotesAreDemoAtom)).toBe(false);

    store.set(watchlistAtom, ['AAPL.US']);
    store.set(quoteCacheAtomFamily('AAPL.US'), {
      data: quote(100),
      timestamp: 1,
      loading: false,
      error: null,
      isDemo: false,
    });
    expect(store.get(watchlistQuotesAreDemoAtom)).toBe(false);
  });

  it('is true only when every watchlist quote is sample data', () => {
    const store = createStore();
    store.set(watchlistAtom, ['AAPL.US', 'TSLA.US']);
    store.set(quoteCacheAtomFamily('AAPL.US'), {
      data: quote(100),
      timestamp: 1,
      loading: false,
      error: null,
      isDemo: true,
    });
    store.set(quoteCacheAtomFamily('TSLA.US'), {
      data: null,
      timestamp: 1,
      loading: false,
      error: null,
      isDemo: false,
    });
    expect(store.get(watchlistQuotesAreDemoAtom)).toBe(false);

    store.set(quoteCacheAtomFamily('TSLA.US'), {
      data: quote(300),
      timestamp: 1,
      loading: false,
      error: null,
      isDemo: true,
    });
    expect(store.get(watchlistQuotesAreDemoAtom)).toBe(true);
  });
});

describe('mainland quote routes', () => {
  it('evicts all mainland quotes but refreshes only watched mainland stocks, preserving other markets', async () => {
    const store = createStore();
    const symbol = '600519.SH';
    store.set(watchlistAtom, [symbol, 'AAPL.US']);
    for (const ticker of [symbol, '000001.SZ', 'AAPL.US']) {
      store.set(quoteCacheAtomFamily(ticker), {
        data: { ...quote(100), symbol: ticker }, timestamp: 1, loading: false, error: null, isDemo: false,
      });
    }
    const outside = store.get(quoteCacheAtomFamily('AAPL.US'));
    const calls: string[] = [];
    const first = Promise.withResolvers<ApiResult<Quote>>();
    const next = Promise.withResolvers<ApiResult<Quote>>();
    const client = { ...fallbackClient, market: { ...fallbackClient.market, getQuote: (ticker: string) => {
      calls.push(ticker);
      return calls.length === 1 ? first.promise : next.promise;
    } } };
    const refresh = () => store.set(fetchQuoteAtom, { client, symbol });
    const oldRequest = refresh();
    store.set(resetMainlandQuotesAtom, client);
    expect(store.get(quoteCacheAtomFamily(symbol))).toMatchObject({ data: null, loading: true });
    expect(store.get(quoteCacheAtomFamily('000001.SZ')).data).toBeNull();
    expect(store.get(quoteCacheAtomFamily('AAPL.US'))).toBe(outside);
    first.resolve({ ok: true, data: { ...quote(150), symbol } });
    expect(await oldRequest).toBeNull();
    expect(store.get(quoteCacheAtomFamily(symbol))).toMatchObject({ data: null, loading: true });
    const current = refresh();
    expect(calls).toEqual([symbol, symbol]); // The old request did not release the new deduplication lock.
    const latest = { ...quote(200), symbol, source: 'tushare' as const };
    next.resolve({ ok: true, data: latest });
    expect(await current).toEqual(latest);
    store.set(mainlandDirectoryRevisionAtom, value => value + 1);
    expect(store.get(mainlandSourceRevisionAtom)).toBe(1);
    expect(store.get(quoteCacheAtomFamily(symbol)).data).toEqual(latest);
    expect(calls).toEqual([symbol, symbol]);
  });

  it('ignores a late failure from the previous route and does not retry when status is unknown', async () => {
    const store = createStore();
    const symbol = '000001.SZ';
    store.set(watchlistAtom, [symbol]);
    const first = Promise.withResolvers<ApiResult<Quote>>();
    const latest = { ...quote(300), symbol };
    let calls = 0;
    const client = { ...fallbackClient, market: { ...fallbackClient.market, getQuote: async () =>
      ++calls === 1 ? first.promise : { ok: true as const, data: latest },
    } };
    const stale = store.set(fetchQuoteAtom, { client, symbol });
    store.set(resetMainlandQuotesAtom, client);
    await store.set(fetchQuoteAtom, { client, symbol });
    first.reject(new Error('late failure'));
    expect(await stale).toBeNull();
    expect(store.get(quoteCacheAtomFamily(symbol))).toMatchObject({ data: latest, loading: false, error: null });
    store.set(resetMainlandQuotesAtom, null);
    expect(store.get(quoteCacheAtomFamily(symbol)).data).toBeNull();
    expect(calls).toBe(2);
  });

  it('never falls back to a sample mainland quote after a provider error', async () => {
    const store = createStore();
    const symbol = '600519.SH';
    store.set(quoteCacheAtomFamily(symbol), {
      data: { ...quote(100), symbol }, timestamp: 1, loading: false, error: null, isDemo: true,
    });
    await store.set(fetchQuoteAtom, { client: fallbackClient, symbol });
    expect(store.get(quoteCacheAtomFamily(symbol))).toMatchObject({ data: null, isDemo: false, loading: false });
  });
});

describe('fetchQuoteAtom demo fallback', () => {
  it.each(['AAPL', 'TSLA', 'NVDA', 'MSFT', 'AMZN', 'GOOGL', 'META'])('replaces the marked %s sample on a successful retry', async ticker => {
    const store = createStore();
    const symbol = ticker + '.US';
    await store.set(fetchQuoteAtom, { client: fallbackClient, symbol });
    expect(store.get(quoteCacheAtomFamily(symbol))).toMatchObject({ isDemo: true, data: { symbol } });
    const live = { ...quote(222), symbol };
    const client = { ...fallbackClient, market: { ...fallbackClient.market,
      getQuote: async () => ({ ok: true as const, data: live }),
    } };
    await store.set(fetchQuoteAtom, { client, symbol });
    expect(store.get(quoteCacheAtomFamily(symbol))).toMatchObject({ isDemo: false, error: null, data: live });
  });

  it('shares concurrent requests and keeps the live quote and its timestamp after a failed refresh', async () => {
    const store = createStore();
    const symbol = 'AAPL.US';
    const live = quote(200);
    let calls = 0;
    const client = { ...fallbackClient, market: { ...fallbackClient.market, getQuote: async () => {
      calls++;
      return calls === 1 ? { ok: true as const, data: live }
        : { ok: false as const, error: { code: 'OFFLINE', message: 'offline' } };
    } } };
    const refresh = () => store.set(fetchQuoteAtom, { client, symbol });
    const [first, second] = await Promise.all([refresh(), refresh()]);
    expect(calls).toBe(1);
    expect(first).toEqual(live);
    expect(second).toEqual(live);
    const before = store.get(quoteCacheAtomFamily(symbol));
    expect(await refresh()).toBeNull();
    expect(store.get(quoteCacheAtomFamily(symbol))).toEqual({ ...before, error: 'offline' });
  });

  it('falls back to badged sample data when the provider fails', async () => {
    const store = createStore();
    const failingClient = {
      ...fallbackClient,
      market: {
        ...fallbackClient.market,
        getQuote: async () => ({ ok: false, error: { code: 'OFFLINE', message: 'Longbridge offline' } }),
      },
    } as unknown as typeof fallbackClient;

    const result = await store.set(fetchQuoteAtom, { client: failingClient, symbol: 'AAPL.US' });
    expect(result).toBeNull();

    const cache = store.get(quoteCacheAtomFamily('AAPL.US'));
    expect(cache.isDemo).toBe(true);
    expect(cache.data).not.toBeNull();
    expect(cache.data?.symbol).toBe('AAPL.US');
    expect(cache.error).toBe('Longbridge offline');
  });

  it('keeps the honest error path for symbols without sample data', async () => {
    const store = createStore();
    const failingClient = {
      ...fallbackClient,
      market: {
        ...fallbackClient.market,
        getQuote: async () => ({ ok: false, error: { code: 'OFFLINE', message: 'Longbridge offline' } }),
      },
    } as unknown as typeof fallbackClient;

    await store.set(fetchQuoteAtom, { client: failingClient, symbol: '0700.HK' });
    const cache = store.get(quoteCacheAtomFamily('0700.HK'));
    expect(cache.isDemo).toBe(false);
    expect(cache.data).toBeNull();
    expect(cache.error).toBe('Longbridge offline');
  });
});
