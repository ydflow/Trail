import { afterAll, beforeAll, expect, it, setSystemTime } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { activeSymbolAtom, fetchQuoteAtom, quoteCacheAtomFamily, watchlistAtom, watchlistLatestTimestampAtom } from '../../atoms';
import { demoQuote } from '../../demo/demoData';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { Watchlist } from './Watchlist';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

it('labels mixed quote sources without a header and separates keyboard removal from selection', async () => {
  const store = createStore();
  const live = { ...demoQuote('TSLA.US')!, lastPrice: 305.25, timestamp: 12345 };
  store.set(watchlistAtom, ['AAPL.US', 'TSLA.US']);
  store.set(activeSymbolAtom, 'TSLA.US');
  store.set(quoteCacheAtomFamily('TSLA.US'), { data: live, isDemo: false, error: null, loading: false, timestamp: 1 });
  let restored = false;
  const client = { ...fallbackClient, market: { ...fallbackClient.market, getQuote: async () => restored
    ? { ok: true as const, data: live }
    : { ok: false as const, error: { code: 'OFFLINE', message: 'Offline' } } } };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <Provider store={store}><TestI18n><FinagentClientProvider client={client}>
        <Watchlist showHeader={false} />
      </FinagentClientProvider></TestI18n></Provider>
    ));
    const row = (symbol: string) => container.querySelector<HTMLButtonElement>(`[data-testid="watchlist-row-${symbol}"]`)!;
    expect(row('AAPL.US').textContent).toContain('Sample data');
    expect(row('TSLA.US').textContent).toContain('Refresh failed');
    expect(row('TSLA.US').textContent).toContain('305.25');
    expect(store.get(watchlistLatestTimestampAtom)).toBe(live.timestamp);
    expect(document.getElementById(row('TSLA.US').getAttribute('aria-describedby')!)?.title).toContain('last available quote');
    restored = true;
    await act(async () => { await store.set(fetchQuoteAtom, { client, symbol: 'TSLA.US' }); });
    expect(row('TSLA.US').textContent).not.toContain('Refresh failed');
    const remove = container.querySelector<HTMLButtonElement>('[aria-label="Remove AAPL.US"]')!;
    expect(remove.parentElement?.closest('button, [role="button"]')).toBeNull();
    remove.focus();
    await act(async () => {
      remove.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
      remove.click();
    });
    expect(store.get(watchlistAtom)).toEqual(['TSLA.US']);
    expect(store.get(activeSymbolAtom)).toBe('TSLA.US');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('recovers the security name on a later quote refresh after the provider recovers', async () => {
  const store = createStore();
  store.set(watchlistAtom, ['AAPL.US']);
  let calls = 0;
  let tick = 0;
  const client = {
    ...fallbackClient,
    market: {
      ...fallbackClient.market,
      getQuote: async () => {
        // A fresh timestamp on every refresh so the watchlist re-renders.
        tick += 1;
        return { ok: true as const, data: { ...demoQuote('AAPL.US')!, timestamp: 1000 + tick } };
      },
      getStaticInfo: async () => {
        calls += 1;
        if (calls === 1) return { ok: false as const, error: { code: 'OFFLINE', message: 'Offline' } };
        return { ok: true as const, data: { symbol: 'AAPL.US', name: 'Apple' } };
      },
    },
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <Provider store={store}><TestI18n><FinagentClientProvider client={client}>
        <Watchlist showHeader={false} />
      </FinagentClientProvider></TestI18n></Provider>
    ));
    const row = container.querySelector<HTMLButtonElement>('[data-testid="watchlist-row-AAPL.US"]')!;
    // The first lookup failed: the ticker stays, no name line.
    expect(row.textContent).toContain('AAPL.US');
    expect(row.textContent).not.toContain('Apple');
    expect(calls).toBe(1);
    // A quote refresh inside the cooldown re-renders but does not fire a second lookup.
    await act(async () => { await store.set(fetchQuoteAtom, { client, symbol: 'AAPL.US' }); });
    expect(calls).toBe(1);
    // Once the cooldown has passed, the next quote refresh retries and the name appears.
    setSystemTime(Date.now() + 31_000);
    await act(async () => { await store.set(fetchQuoteAtom, { client, symbol: 'AAPL.US' }); });
    expect(calls).toBe(2);
    expect(row.textContent).toContain('Apple');
  } finally {
    setSystemTime();
    await act(async () => root.unmount());
    container.remove();
  }
});
