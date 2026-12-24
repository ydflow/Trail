import { afterAll, beforeAll, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import type { Kline } from '@finagent/core';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';

mock.module('../chart/FinancialKLineChart', () => ({
  FinancialKLineChart: ({ period, bars }: { period: string; bars: { close: number }[] }) =>
    <div data-testid="chart-data" data-period={period}>{bars.map(b => b.close).join(',')}</div>,
}));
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

it.each([
  'tushare', 'unsupported-controls', 'unsupported-empty', 'missing-controls', 'missing-empty',
  'empty', 'error', 'success', 'rapid-return', 'switch-symbol',
])('handles intraday prices without losing daily analysis (%s)', async scenario => {
  const { createRoot } = await import('react-dom/client');
  const { SecurityStudy } = await import('./SecurityStudy');
  const store = createStore();
  const toolbar = document.createElement('div');
  const container = document.createElement('div');
  const root = createRoot(container);
  const known = scenario === 'tushare';
  const missing = scenario.startsWith('missing-');
  const unsupported = missing || scenario.startsWith('unsupported-');
  const delayed = scenario === 'rapid-return' || scenario === 'switch-symbol';
  const dates = ['2025-11-03', '2025-11-04', '2025-11-05', '2025-11-06'];
  const factors = Object.fromEntries(dates.map((day, i) => [day, i < 2 ? 1 : 2]));
  const bar = (symbol: string, time: string, close: number): Kline => ({
    symbol, source: known ? 'tushare' : undefined, adjustment: 'none', adjFactor: factors[time.slice(0,10)],
    timestamp: Date.parse(time + '+08:00') / 1000, open: close, high: close, low: close, close, volume: 1,
  });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const requests: string[] = [];
  let dailyRequests = 0;
  const client: FinagentClient = { ...fallbackClient,
    tushare: { ...fallbackClient.tushare!, reference: async () => ({ ok: true, data: factors }) },
    market: {
      ...fallbackClient.market,
      getNews: async () => ({ ok: true, data: [] }),
      getQuote: async symbol => ({ ok: true, data: { ...bar(symbol, dates[3]+'T15:00', 13),
        lastPrice: 13, prevClose: 12, change: 1, changePercent: 8.33 } }),
      getKline: async ({ symbol, period }) => {
        if (period === '1d') {
          const data = dates.map((day, i) => bar(symbol, day+'T15:00', 10+i));
          return { ok: true, data: ++dailyRequests > 1 && missing ? data.slice(2) : data };
        }
        if (period !== '1m') throw Error('Unexpected period');
        requests.push(symbol);
        if (unsupported) return { ok: false, error: { code: 'UNSUPPORTED_CAPABILITY', message: 'Unsupported' } };
        if (requests.length === 1) {
          if (scenario === 'empty') return { ok: true, data: [] };
          if (scenario === 'error') throw Error('Offline');
          if (delayed) {
            await pending;
            return { ok: true, data: [] };
          }
        }
        return { ok: true, data: [bar(symbol, '2025-11-06T09:30', 21), bar(symbol, '2025-11-06T09:31', 22)] };
      },
    },
  };
  const render = (symbol: string) => act(async () => root.render(withI18n(<Provider store={store}>
    <FinagentClientProvider client={client}>
      <SecurityStudy symbol={symbol} watchlist={[]} names={{}} series={{}} toolbar={toolbar} aside={null}
        index={{ versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false }} />
    </FinagentClientProvider>
  </Provider>, 'en-US')));
  const field = <T extends HTMLElement = HTMLSelectElement,>(id: string) => container.querySelector<T>(`[data-testid="${id}"]`)!;
  const click = (button: HTMLElement) => act(async () => button.click());
  const select = (id: string, value: string) => act(async () => {
    field(id).value = value;
    field(id).dispatchEvent(new Event('change', { bubbles: true }));
  });
  const emptyButton = (label: string) => Array.from(field('interval-empty').querySelectorAll('button'))
    .find(button => button.textContent === label)!;
  const symbol = '600519.SH';
  const reason = 'This data source does not provide intraday prices';
  try {
    await render(symbol);
    await click(field('interval-select'));
    await select('range-start', dates[1]);
    await select('range-end', dates[2]);
    await select('interval-basis', 'forward');
    const summary = field('interval-answer').textContent;
    expect(summary).toContain('5.50 → 12.00');
    const checkDaily = () => {
      expect(field('chart-data').dataset.period).toBe('1d');
      expect(field('range-start').value).toBe(dates[1]);
      expect(field('range-end').value).toBe(dates[2]);
      expect(field('interval-basis').value).toBe('forward');
      expect(field('interval-answer').textContent).toBe(summary);
      expect(field('interval-start').disabled).toBe(false);
    };
    expect(field('chart-minute').disabled).toBe(known);
    await click(field('chart-minute'));
    if (known) {
      expect(container.querySelector('[role="note"]')?.textContent).toBe(reason);
      expect(requests).toEqual([]);
      checkDaily();
      return;
    }
    expect(requests).toEqual([symbol]);
    expect(field('interval-selected')).toBeNull();
    expect(container.textContent).not.toContain('Range or event no longer available');
    if (unsupported) {
      expect(field('interval-empty').querySelector('h2')?.textContent).toBe(reason);
      expect(field('interval-empty').textContent).toContain('Switch back to daily candles to continue your analysis.');
      if (missing) await click(toolbar.querySelector<HTMLButtonElement>('[aria-label="Refresh"]')!);
      await click(scenario.endsWith('-empty') ? emptyButton('Daily') : field('chart-day'));
      if (missing) {
        expect(field('interval-selected')).toBeNull();
        expect(field('interval-answer')).toBeNull();
        expect(container.textContent).toContain('Range or event no longer available');
      } else checkDaily();
      return;
    }
    if (scenario === 'empty' || scenario === 'error') {
      expect(field('interval-empty').querySelector('h2')?.textContent).toBe(
        scenario === 'empty' ? 'No intraday data right now' : 'Could not load intraday prices');
      await click(emptyButton('Refresh'));
      expect(requests).toEqual([symbol, symbol]);
      expect(dailyRequests).toBe(1);
    }
    if (delayed) {
      if (scenario === 'switch-symbol') await render('300750.SZ');
      else await click(field('chart-day'));
      await click(field('chart-minute'));
      expect(requests).toEqual([symbol, scenario === 'switch-symbol' ? '300750.SZ' : symbol]);
      await act(async () => release());
    }
    expect(field('chart-data').dataset.period).toBe('1m');
    expect(field('chart-data').textContent).toBe('21,22');
    await click(field('chart-day'));
    if (scenario === 'switch-symbol') {
      expect(field('interval-basis').value).toBe('none');
      expect(field('interval-selected')).toBeNull();
    } else checkDaily();
  } finally { act(() => root.unmount()); }
});
