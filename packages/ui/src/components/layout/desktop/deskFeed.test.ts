import { expect, it } from 'bun:test';
import { createStore } from 'jotai';
import type { Quote } from '@finagent/core';
import { quoteCacheAtomFamily, watchlistAtom } from '../../../atoms/quoteAtoms';
import { deskFeedAtom } from './deskFeed';

function provider(symbol: string, update: Partial<Quote> = {}) {
  const data: Quote = {
    symbol, lastPrice: 10, open: 9, high: 11, low: 9, change: 1, changePercent: 11.11,
    timestamp: 1700000000, volume: 800, prevClose: 9, ...update,
  };
  return { data, timestamp: Date.now(), loading: false, isDemo: false, error: null };
}

it('ignores generated, invalid and misrouted quotes even if the provider is configured', () => {
  const store = createStore();
  const key = quoteCacheAtomFamily('600519.SH');
  store.set(watchlistAtom, ['600519.SH']);
  expect(store.get(deskFeedAtom)).toBeNull();
  for (const entry of [
    { ...provider('600519.SH'), isDemo: true }, provider('another'),
    provider('600519.SH', { lastPrice: NaN }), provider('600519.SH', { lastPrice: 0 }),
    provider('600519.SH', { timestamp: 0 }), provider('600519.SH', { timestampUnverified: true }),
  ]) {
    store.set(key, entry);
    expect(store.get(deskFeedAtom)).toBeNull();
  }
});

it('automatically distinguishes daily prices, failed refreshes and recovered providers', () => {
  const store = createStore();
  store.set(watchlistAtom, ['a', 'b']);
  const a = quoteCacheAtomFamily('a');
  const b = quoteCacheAtomFamily('b');
  const daily = provider('a', { source: 'tushare' });
  store.set(a, daily);
  expect(store.get(deskFeedAtom)?.kind).toBe('daily');
  store.set(a, { ...daily, error: 'unavailable' });
  expect(store.get(deskFeedAtom)?.kind).toBe('cached');
  store.set(b, provider('b', { timestamp: 1700000001 }));
  expect(store.get(deskFeedAtom)).toMatchObject({ kind: 'provider', partial: true, stamp: 1700000001 });
  store.set(a, provider('a'));
  expect(store.get(deskFeedAtom)).toMatchObject({ kind: 'provider', partial: false });
  store.set(watchlistAtom, []);
  expect(store.get(deskFeedAtom)).toBeNull();
});

const offline = { data: null, timestamp: 0, loading: false, isDemo: false, error: 'OFFLINE' };

it('reports missing quotes even if the failed symbol never had a cached price', () => {
  const store = createStore();
  store.set(watchlistAtom, ['600519.SH', '300750.SZ']);
  const a = quoteCacheAtomFamily('600519.SH');
  const b = quoteCacheAtomFamily('300750.SZ');
  const live = provider('600519.SH');
  const other = provider('300750.SZ');
  store.set(a, live);
  store.set(b, offline);
  expect(store.get(deskFeedAtom)).toEqual({ kind: 'provider', partial: true, stamp: 1700000000, rows: [live.data] });
  store.set(b, { ...other, error: 'OFFLINE' });
  expect(store.get(deskFeedAtom)).toEqual({ kind: 'provider', partial: true, stamp: 1700000000, rows: [live.data] });
  store.set(b, other);
  expect(store.get(deskFeedAtom)).toMatchObject({ kind: 'provider', partial: false, rows: [live.data, other.data] });
  store.set(a, provider('600519.SH', { source: 'tushare' }));
  store.set(b, offline);
  expect(store.get(deskFeedAtom)).toMatchObject({ kind: 'daily', partial: true });
});

it('treats a first request as pending and a retry after a failure as still missing', () => {
  const store = createStore();
  store.set(watchlistAtom, ['600519.SH', '300750.SZ']);
  const b = quoteCacheAtomFamily('300750.SZ');
  store.set(quoteCacheAtomFamily('600519.SH'), provider('600519.SH'));
  expect(store.get(deskFeedAtom)?.partial).toBe(false);
  store.set(b, { ...offline, loading: true, error: null });
  expect(store.get(deskFeedAtom)?.partial).toBe(false);
  store.set(b, { ...offline, loading: true });
  expect(store.get(deskFeedAtom)?.partial).toBe(true);
});

it('counts a failure replaced by a sample price without using that price', () => {
  const store = createStore();
  store.set(watchlistAtom, ['600519.SH', 'AAPL.US']);
  const live = provider('600519.SH');
  store.set(quoteCacheAtomFamily('600519.SH'), live);
  store.set(quoteCacheAtomFamily('AAPL.US'), {
    ...provider('AAPL.US', { timestamp: 1700000009 }), isDemo: true, error: 'OFFLINE',
  });
  expect(store.get(deskFeedAtom)).toEqual({ kind: 'provider', partial: true, stamp: 1700000000, rows: [live.data] });
});

it('has no feed without any usable quote and keeps old prices marked as cached', () => {
  const store = createStore();
  store.set(watchlistAtom, ['600519.SH', '300750.SZ']);
  const a = quoteCacheAtomFamily('600519.SH');
  store.set(a, offline);
  store.set(quoteCacheAtomFamily('300750.SZ'), offline);
  expect(store.get(deskFeedAtom)).toBeNull();
  store.set(a, { ...provider('600519.SH'), error: 'OFFLINE' });
  expect(store.get(deskFeedAtom)).toMatchObject({ kind: 'cached', partial: false });
});
