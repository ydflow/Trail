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
