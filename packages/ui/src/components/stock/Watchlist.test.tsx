import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../client';
import { activeSymbolAtom, fetchQuoteAtom, quoteCacheAtomFamily, watchlistAtom, watchlistLatestTimestampAtom } from '../../atoms';
import { mainlandDirectoryRevisionAtom, mainlandSourceRevisionAtom } from '../../atoms/quoteAtoms';
import { mainlandNames } from './useMainlandNames';
import { demoQuote } from '../../demo/demoData';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { Watchlist } from './Watchlist';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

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
