import { afterAll, beforeAll, expect, it } from 'bun:test';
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
