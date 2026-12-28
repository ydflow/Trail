import { expect, it } from 'bun:test';
import { resolve, sep } from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { Quote } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';

const src = resolve(import.meta.dir, '../..') + sep;
const defaults = ['600519.SH', '300750.SZ', '600276.SH', '688981.SH'];

async function launch(edit: (actions: { add(symbol: string): void; remove(symbol: string): void }) => void = () => {}) {
  for (const file of Object.keys(require.cache)) if (file.startsWith(src)) delete require.cache[file];
  const { addToWatchlistAtom, removeFromWatchlistAtom, watchlistAtom } = await import('../../atoms');
  const { FinagentClientProvider, fallbackClient } = await import('../../client');
  const { DesktopRail } = await import('../layout/desktop/DesktopRail');
  const { useWatchlist } = await import('../layout/desktop/useDesktopData');
  const { Watchlist } = await import('./Watchlist');
  function Rail() {
    return <DesktopRail {...useWatchlist()} collapsed={false} onToggle={() => {}}
      index={{ versions: [], reports: [], runs: [], reviews: 0, loading: false, incomplete: false }} />;
  }
  const client = { ...fallbackClient, market: { ...fallbackClient.market, getQuote: async (symbol: string) => ({
    ok: true as const,
    data: { symbol, lastPrice: 12.34, change: 0.12, changePercent: 0.98, volume: 1, timestamp: 1_800_000_000,
      high: 12.5, low: 12, open: 12.2, prevClose: 12.22 } satisfies Quote,
  }) } };
  const store = createStore();
  const node = document.createElement('div');
  const root = createRoot(node);
  try {
    await act(async () => root.render(<Provider store={store}><TestI18n><FinagentClientProvider client={client}>
      <Rail /><Watchlist />
    </FinagentClientProvider></TestI18n></Provider>));
    await act(async () => edit({
      add: symbol => store.set(addToWatchlistAtom, symbol),
      remove: symbol => store.set(removeFromWatchlistAtom, symbol),
    }));
    const saved = store.get(watchlistAtom);
    const rail = Array.from(node.querySelectorAll<HTMLElement>('.td-watch-row [data-symbol]'));
    const page = Array.from(node.querySelectorAll<HTMLElement>('[data-testid^="watchlist-row-"]'));
    expect(rail.map(row => row.dataset.symbol!)).toEqual(saved);
    expect(page.map(row => row.dataset.testid!.replace('watchlist-row-', ''))).toEqual(saved);
    for (const row of rail) expect(row.textContent).toContain('+0.98%');
    for (const row of page) expect(row.textContent).toContain('12.34');
    return saved;
  } finally {
    await act(async () => root.unmount());
  }
}

it('restores the edited watchlist in its saved order after a restart', async () => {
  const { restore } = installHappyDom();
  try {
    expect(await launch()).toEqual(defaults);
    const edited = await launch(({ add, remove }) => {
      add('000001.SZ');
      remove('600276.SH');
      remove('600519.SH');
      add('600519.SH');
    });
    expect(edited).toEqual(['300750.SZ', '688981.SH', '000001.SZ', '600519.SH']);
    expect(await launch()).toEqual(edited);
  } finally {
    restore();
  }
});

it('stays empty after a restart once every symbol is removed', async () => {
  const { restore } = installHappyDom();
  try {
    expect(await launch(({ remove }) => defaults.forEach(remove))).toEqual([]);
    expect(await launch()).toEqual([]);
    expect(await launch(({ add }) => add('000001.SZ'))).toEqual(['000001.SZ']);
    expect(await launch()).toEqual(['000001.SZ']);
  } finally {
    restore();
  }
});

it('keeps the watchlists of separate profiles apart', async () => {
  const first = installHappyDom();
  try {
    await launch(({ add }) => add('000001.SZ'));
  } finally {
    first.restore();
  }
  const second = installHappyDom();
  try {
    expect(await launch()).toEqual(defaults);
    expect(await launch(({ remove }) => remove('600276.SH'))).toEqual(['600519.SH', '300750.SZ', '688981.SH']);
    globalThis.window = first.window as unknown as Window & typeof globalThis;
    expect(await launch()).toEqual([...defaults, '000001.SZ']);
  } finally {
    second.restore();
  }
});
