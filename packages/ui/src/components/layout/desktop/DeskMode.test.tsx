import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { Quote } from '@finagent/core';
import { installHappyDom } from '../../../test/setupHappyDom';
import { withI18n } from '../../../test/i18n';
import { quoteCacheAtomFamily, watchlistAtom } from '../../../atoms';
import { FinagentClientProvider, fallbackClient } from '../../../client';
import { useDeskMode } from './DeskMode';
import type { DesktopIndex } from './useDesktopData';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const index: DesktopIndex = { versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false };

function entry(symbol: string, error: string | null = null, source?: Quote['source']) {
  const data: Quote = {
    symbol, source, lastPrice: 10, open: 9, high: 11, low: 9, change: 1, changePercent: 11.11,
    timestamp: 1700000000, volume: 800, prevClose: 9,
  };
  return { data, timestamp: 1, loading: false, isDemo: false, error };
}

function Probe() {
  return <>{useDeskMode(index).label}</>;
}

it('names the source and shows when some watchlist quotes failed', async () => {
  const store = createStore();
  store.set(watchlistAtom, ['600519.SH', '300750.SZ']);
  const a = quoteCacheAtomFamily('600519.SH');
  const b = quoteCacheAtomFamily('300750.SZ');
  const failed = { data: null, timestamp: 0, loading: false, isDemo: false, error: 'OFFLINE' };
  const node = document.createElement('div');
  const root = createRoot(node);
  try {
    await act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={fallbackClient}><Probe /></FinagentClientProvider>
    </Provider>, 'zh-CN')));
    expect(node.textContent).toBe('本地资料');
    for (const [first, second, label] of [
      [entry('600519.SH'), { ...failed, loading: true, error: null }, '行情已连接'],
      [entry('600519.SH'), failed, '部分行情已连接'],
      [entry('600519.SH'), entry('300750.SZ', 'OFFLINE'), '部分行情已连接'],
      [entry('600519.SH'), entry('300750.SZ'), '行情已连接'],
      [entry('600519.SH', null, 'tushare'), failed, '部分日线快照'],
      [entry('600519.SH', null, 'tushare'), entry('300750.SZ', null, 'tushare'), '日线快照'],
      [entry('600519.SH', 'OFFLINE'), failed, '上次行情'],
      [failed, failed, '本地资料'],
    ] as const) {
      await act(async () => { store.set(a, first); store.set(b, second); });
      expect(node.textContent).toBe(label);
    }
  } finally {
    await act(async () => root.unmount());
  }
});
