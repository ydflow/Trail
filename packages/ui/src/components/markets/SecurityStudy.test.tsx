import { afterAll, beforeAll, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import type { Kline } from '@finagent/core';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';

mock.module('../chart/FinancialKLineChart', () => ({ FinancialKLineChart: () => null }));
let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

it.each(['same', 'changed', 'missing', 'failed', 'out-of-order'])('refreshes prices without discarding the study draft (%s)', async scenario => {
  const { createRoot } = await import('react-dom/client');
  const { SecurityStudy } = await import('./SecurityStudy');
  const { mainlandSourceRevisionAtom } = await import('../../atoms/quoteAtoms');
  const symbol = '600519.SH';
  const store = createStore();
  const toolbar = document.createElement('div');
  const container = document.createElement('div');
  const root = createRoot(container);
  const bars = (ticker: string, last: number): Kline[] => [10,11,last].map((close,i) => ({
    symbol: ticker, source: 'tushare', open: close, high: close, low: close, close, volume: 1,
    timestamp: Date.parse('2025-11-03T15:00+08:00') / 1000 + i * 86400,
  }));
  let requests = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const client: FinagentClient = { ...fallbackClient, market: {
    ...fallbackClient.market,
    getNews: async () => ({ ok: true, data: [] }),
    getQuote: async () => ({ ok: true, data: { ...bars(symbol,12)[0], lastPrice: 10, prevClose: 9, change: 1, changePercent: 11 } }),
    getKline: async ({ symbol: ticker }) => {
      const refresh = ++requests === 2;
      if (refresh && scenario === 'out-of-order') await pending;
      if (refresh && scenario === 'failed') throw Error('Offline');
      const data = bars(ticker, refresh && (scenario === 'changed' || scenario === 'out-of-order') ? 15 : 12);
      return { ok: true, data: refresh && scenario === 'missing' ? data.slice(1) : data };
    },
  } };
  const render = (ticker: string) => act(async () => root.render(withI18n(<Provider store={store}>
    <FinagentClientProvider client={client}>
      <SecurityStudy symbol={ticker} watchlist={[]} names={{}} series={{}} toolbar={toolbar} aside={null}
        index={{ versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false }} />
    </FinagentClientProvider>
  </Provider>, 'en-US')));
  const field = <T extends HTMLElement = HTMLSelectElement,>(id: string) => container.querySelector<T>(`[data-testid="${id}"]`)!;
  const select = (id: string, value: string) => act(async () => {
    field(id).value = value;
    field(id).dispatchEvent(new Event('change', { bubbles: true }));
  });
  const answer = () => field<HTMLDivElement>('interval-answer')?.textContent;
  const refresh = () => act(async () => toolbar.querySelector<HTMLButtonElement>('[aria-label="Refresh"]')!.click());
  try {
    await render(symbol);
    await act(async () => field<HTMLButtonElement>('interval-select').click());
    await select('range-start', '2025-11-03');
    await select('interval-indicator', 'EMA');
    const draft = 'When was the report published?';
    await act(async () => {
      const input = field<HTMLTextAreaElement>('market-ask');
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, draft);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(answer()).toContain('10.00 → 12.00');
    expect(container.querySelector<HTMLButtonElement>('[data-testid="market-draft"]')!.disabled).toBe(false);
    await refresh();
    expect(requests).toBe(2);
    expect(field<HTMLTextAreaElement>('market-ask').value).toBe(draft);
    if (scenario === 'out-of-order') {
      expect(answer()).toBeUndefined();
      await refresh();
      expect(answer()).toContain('10.00 → 12.00');
      await act(async () => release());
    }
    if (scenario === 'failed' || scenario === 'missing') {
      expect(answer()).toBeUndefined();
      expect(container.querySelector<HTMLButtonElement>('[data-testid="interval-start"]')!.disabled).toBe(true);
      if (scenario === 'missing') expect(container.textContent).toContain('Range or event no longer available');
      await refresh();
      expect(field<HTMLTextAreaElement>('market-ask').value).toBe(draft);
    }
    expect(field('interval-indicator').value).toBe('EMA');
    expect(answer()).toContain(scenario === 'changed' ? '10.00 → 15.00' : '10.00 → 12.00');
    if (scenario === 'same') await act(async () => { store.set(mainlandSourceRevisionAtom, 1); });
    else await render('300750.SZ');
    expect(answer()).toBeUndefined();
    expect(field<HTMLTextAreaElement>('market-ask').value).toBe('');
    expect(field('interval-indicator').value).toBe('MA');
  } finally { act(() => root.unmount()); }
});
