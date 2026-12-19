import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { activeSymbolAtom, fetchQuoteAtom, quoteCacheAtomFamily, watchlistAtom, watchlistLatestTimestampAtom } from '../../atoms';
import { demoQuote } from '../../demo/demoData';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

for (const view of ['classic', 'desktop']) {
  it(`${view} rejects invalid mainland symbols before fetching quotes and keeps duplicate checks`, async () => {
    const { createRoot } = await import('react-dom/client');
    const { Watchlist } = await import('./Watchlist');
    const { DesktopRail } = await import('../layout/desktop/DesktopRail');
    const { useWatchlist } = await import('../layout/desktop/useDesktopData');
    function TestRail() {
      const data = useWatchlist();
      return <DesktopRail {...data} collapsed={false} onToggle={() => {}}
        index={{ versions: [], reports: [], runs: [], reviews: 0, loading: false, incomplete: false }} />;
    }
    const store = createStore();
    store.set(watchlistAtom, []);
    const requests: string[] = [];
    const client = { ...fallbackClient, market: { ...fallbackClient.market, getQuote: async (symbol: string) => {
      requests.push(symbol);
      return { ok: false as const, error: { code: 'OFFLINE', message: 'Offline' } };
    } } };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const submit = async (value: string) => {
      if (view === 'desktop' && !container.querySelector('input')) {
        await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="desktop-watchlist-add"]')!.click());
      }
      const input = container.querySelector('input')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        if (view === 'desktop') input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        else container.querySelector<HTMLButtonElement>('[aria-label="Add symbol"]')!.click();
      });
    };
    try {
      await act(async () => root.render(
        <Provider store={store}><TestI18n><FinagentClientProvider client={client}>
          {view === 'desktop' ? <TestRail /> : <Watchlist />}
        </FinagentClientProvider></TestI18n></Provider>
      ));
      for (const invalid of ['ABC.SH', '6.SZ', '600519.SZ', 'XYZ']) {
        await submit(invalid);
        expect(container.textContent).toContain('Include the market suffix');
      }
      expect(store.get(watchlistAtom)).toEqual([]);
      expect(requests).toEqual([]);
      await submit(' 000001.sz ');
      await submit('000001.SZ');
      expect(container.textContent).toContain('Already in your watchlist');
      await submit('600519.SH');
      await submit('AAPL.US');
      expect(store.get(watchlistAtom)).toEqual(['000001.SZ', '600519.SH', 'AAPL.US']);
      expect(requests).toContain('000001.SZ');
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
}

it('labels mixed quote sources without a header and separates keyboard removal from selection', async () => {
  const { createRoot } = await import('react-dom/client');
  const { Watchlist } = await import('./Watchlist');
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
