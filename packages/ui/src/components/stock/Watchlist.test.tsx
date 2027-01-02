import { afterAll, beforeAll, expect, it, setSystemTime } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../client';
import { activeSymbolAtom, fetchQuoteAtom, quoteCacheAtomFamily, watchlistAtom, watchlistLatestTimestampAtom } from '../../atoms';
import { mainlandDirectoryRevisionAtom, mainlandSourceRevisionAtom } from '../../atoms/quoteAtoms';
import { mainlandNames } from './useMainlandNames';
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
      for (const invalid of ['ABC.SH', '6.SZ', '600519.SZ', 'XYZ', 'BRK.B', 'BRK.B.C.US']) {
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
      await submit(' brk.b.us ');
      // A full-width IME types ６００５１９．ＳＨ; it is stored as the half-width code (#771).
      await submit('６８８９８１．ＳＨ');
      await submit('３００７５０．ｓｚ');
      expect(store.get(watchlistAtom)).toEqual([
        '000001.SZ',
        '600519.SH',
        'AAPL.US',
        'BRK.B.US',
        '688981.SH',
        '300750.SZ',
      ]);
      await submit('BRK.B.US');
      expect(container.textContent).toContain('Already in your watchlist');
      expect(requests).toContain('000001.SZ');
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
}

it('classic watchlist ignores IME confirmation and adds the symbol on regular Enter', async () => {
  const { createRoot } = await import('react-dom/client');
  const { Watchlist } = await import('./Watchlist');
  const store = createStore();
  store.set(watchlistAtom, []);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <Provider store={store}><TestI18n><FinagentClientProvider client={fallbackClient}>
        <Watchlist />
      </FinagentClientProvider></TestI18n></Provider>
    ));
    const input = container.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '600519.SH');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const enter = (options?: KeyboardEventInit) => act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...options }));
    });
    for (const options of [{ isComposing: true }, { keyCode: 229 }]) {
      await enter(options);
      expect(store.get(watchlistAtom)).toEqual([]);
      expect(input.value).toBe('600519.SH');
    }
    await enter();
    expect(store.get(watchlistAtom)).toEqual(['600519.SH']);
    expect(input.value).toBe('');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('prefers Chinese directory entries, restores known ex-dividend names and ignores non-mainland symbols', () => {
  const names = mainlandNames([
    { symbol: '600519.SH', name: 'XD贵州茅' },
    { symbol: '600276.SH', name: '恒瑞新名' },
    { symbol: '600001.SH', name: 'Example', fullName: '示例股份有限公司' },
    { symbol: '600002.SH', name: 'ST示例' },
    { symbol: 'AAPL.US', name: '不应覆盖' },
  ]);
  expect(names['600519.SH']).toBe('贵州茅台');
  expect(names['300750.SZ']).toBe('宁德时代');
  expect(names['600276.SH']).toBe('恒瑞新名');
  expect(names['600001.SH']).toBe('示例股份有限公司');
  expect(names['600002.SH']).toBe('ST示例');
  expect(names['AAPL.US']).toBeUndefined();
});

it('keeps local A-share names across source changes and refreshes them independently of live quotes', async () => {
  const { createRoot } = await import('react-dom/client');
  const { Watchlist } = await import('./Watchlist');
  const store = createStore();
  const symbols = ['600519.SH', '300750.SZ', '600276.SH', '688981.SH', '600001.SH', '600002.SH', 'AAPL.US'];
  store.set(watchlistAtom, symbols);
  const lookups: string[] = [];
  const reads: boolean[] = [];
  let label = '本地简称';
  const unreachable = async (): Promise<never> => { throw Error('Unexpected online Tushare query'); };
  const client: FinagentClient = {
    ...fallbackClient,
    tushare: {
      test: unreachable, testAndEnable: unreachable, setEnabled: unreachable, setToken: unreachable,
      status: unreachable, financials: unreachable, moneyflow: unreachable,
      stocks: async refresh => {
        reads.push(refresh);
        return { ok: true, data: { updatedAt: 1, items: [{ symbol: '600001.SH', name: label }] } };
      },
    },
    market: { ...fallbackClient.market, getStaticInfo: async symbol => {
      lookups.push(symbol);
      const name = symbol === 'AAPL.US' ? 'Apple' : store.get(mainlandSourceRevisionAtom) ? 'English' : '行情中文名';
      return { ok: true, data: { symbol, name, currency: 'USD' } };
    } },
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <Provider store={store}><TestI18n><FinagentClientProvider client={client}>
        <Watchlist />
      </FinagentClientProvider></TestI18n></Provider>
    ));
    const check = () => {
      for (const value of ['贵州茅台', '宁德时代', '恒瑞医药', '中芯国际', label, '行情中文名', 'Apple']) {
        expect(container.textContent).toContain(value);
      }
      expect(container.textContent).not.toContain('English');
    };
    check();
    await act(async () => { store.set(mainlandSourceRevisionAtom, 1); });
    check();
    expect(reads).toEqual([false]);
    label = '更新简称';
    await act(async () => { store.set(mainlandDirectoryRevisionAtom, 1); });
    check();
    expect(reads).toEqual([false, false]);
    expect(lookups.filter(symbol => symbol !== '600002.SH')).toEqual(['AAPL.US']);
    expect(lookups.filter(symbol => symbol === '600002.SH').length).toBeGreaterThan(1);
  } finally { await act(async () => root.unmount()); }
});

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

it('shows the trading currency with the original price and requests each profile once', async () => {
  const { createRoot } = await import('react-dom/client');
  const { Watchlist } = await import('./Watchlist');
  const store = createStore();
  const sample = demoQuote('TSLA.US')!.lastPrice.toFixed(2);
  const rows = [
    ['600519.SH', '¥380.00', 'Refresh failed'], ['603259.SH', '¥380.00', 'Refresh failed'],
    ['0700.HK', 'HK$380.00', 'Refresh failed'], ['80700.HK', '¥380.00', 'Refresh failed'],
    ['AAPL.US', '$380.00', 'Refresh failed'], ['TEST.XX', '380.00', 'Refresh failed'],
    ['9988.HK', '—', ''], ['TSLA.US', '$' + sample, 'Sample data'],
  ] as const;
  const currencies: Record<string, string> = {
    '603259.SH': 'HKD', '0700.HK': 'HKD', '80700.HK': 'CNY', 'AAPL.US': 'USD', '9988.HK': 'HKD', 'TSLA.US': 'CNY',
  };
  const symbols = rows.map(([symbol]) => symbol);
  store.set(watchlistAtom, symbols);
  const lookups: string[] = [];
  let online = true;
  const client: FinagentClient = { ...fallbackClient, market: { ...fallbackClient.market,
    getQuote: async symbol => online && !['9988.HK', 'TSLA.US'].includes(symbol)
      ? { ok: true, data: { ...demoQuote('AAPL.US')!, symbol, lastPrice: 380 } }
      : { ok: false, error: { code: 'OFFLINE', message: 'Offline' } },
    getStaticInfo: async symbol => {
      lookups.push(symbol);
      return { ok: true, data: { symbol, name: symbol, currency: currencies[symbol] } };
    },
  } };
  const container = document.createElement('div');
  const root = createRoot(container);
  const row = (symbol: string) => container.querySelector(`[data-testid="watchlist-row-${symbol}"]`)!;
  const prices = () => symbols.map(symbol => row(symbol).querySelector('.tabular-nums')!.firstElementChild!.textContent);
  try {
    await act(async () => root.render(
      <Provider store={store}><TestI18n><FinagentClientProvider client={client}>
        <Watchlist />
      </FinagentClientProvider></TestI18n></Provider>
    ));
    expect(prices()).toEqual(rows.map(([, price]) => price));
    expect(container.textContent).not.toContain('Refresh failed');
    online = false;
    await act(async () => { await Promise.all(symbols.map(symbol => store.set(fetchQuoteAtom, { client, symbol }))); });
    await act(async () => { store.set(watchlistAtom, [...symbols].reverse()); });
    expect(prices()).toEqual(rows.map(([, price]) => price));
    for (const [symbol, , status] of rows) {
      const hint = row(symbol).getAttribute('aria-describedby');
      expect(hint ? row(symbol).querySelector(`[id="${hint}"]`)!.textContent : '', symbol).toBe(status);
    }
    expect(lookups.sort()).toEqual(symbols.filter(symbol => symbol !== '600519.SH').sort());
  } finally { await act(async () => root.unmount()); }
});

it('retries a failed name after cooldown even when the quote timestamp stays zero', async () => {
  const { createRoot } = await import('react-dom/client');
  const { Watchlist } = await import('./Watchlist');
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const store = createStore();
  store.set(watchlistAtom, ['AAPL.US']);
  let calls = 0;
  const client = {
    ...fallbackClient,
    market: {
      ...fallbackClient.market,
      getQuote: async () => {
        return { ok: true as const, data: { ...demoQuote('AAPL.US')!, timestamp: 0, timestampUnverified: true as const } };
      },
      getStaticInfo: async () => {
        calls += 1;
        if (calls === 1) {
          await pending;
          throw new Error('offline');
        }
        return { ok: true as const, data: { symbol: 'AAPL.US', name: 'Apple', currency: 'USD' } };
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
    // Share the first pending request across a list update.
    await act(async () => { store.set(watchlistAtom, ['AAPL.US']); });
    expect(calls).toBe(1);
    await act(async () => { finish(); await pending; });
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
    setSystemTime(Date.now() + 31_000);
    await act(async () => { await store.set(fetchQuoteAtom, { client, symbol: 'AAPL.US' }); });
    expect(calls).toBe(2);
  } finally {
    setSystemTime();
    await act(async () => root.unmount());
    container.remove();
  }
});
