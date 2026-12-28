import { afterAll, beforeAll, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import type { Kline } from '@finagent/core';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';
import { bookmarksAtom, returnRangeAtom, type Anchor } from './intervalState';

let brush: (range: [number, number]) => void;
mock.module('../chart/FinancialKLineChart', () => ({
  FinancialKLineChart: ({ period, bars, study }: { period: string; bars: { close: number }[]; study: { choose: typeof brush } }) => {
    brush = study.choose;
    return <div data-testid="chart-data" data-period={period}>{bars.map(b => b.close).join(',')}</div>;
  },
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

async function mountNotices(anchor?: Anchor, ready = Promise.resolve()) {
  const { createRoot } = await import('react-dom/client');
  const { SecurityStudy } = await import('./SecurityStudy');
  const symbol = '600519.SH';
  const store = createStore();
  store.set(bookmarksAtom, []);
  store.set(returnRangeAtom, anchor ?? null);
  const toolbar = document.createElement('div');
  const container = document.createElement('div');
  const root = createRoot(container);
  const bars: Kline[] = [100, 102, 101, 110, 121].map((close, i) => ({
    symbol, source: 'tushare', open: close, high: close, low: close, close, volume: 1,
    timestamp: Date.parse('2025-11-03T15:00+08:00') / 1000 + i * 86400,
  }));
  const notice = (id: string, published: string) => ({ id, published, name: id, period: '2025-09-30' });
  const source = {
    notices: [notice('first', '2025-11-05T10:00'), notice('second', '2025-11-05T10:00'), notice('evening', '2025-11-06T16:00')],
  };
  const client: FinagentClient = { ...fallbackClient,
    filings: {
      command: async () => { throw Error('Unexpected command'); },
      drop: async () => { throw Error('Unexpected drop'); },
      disclosures: async () => { await ready; return { ok: true, data: source.notices }; },
    },
    market: {
      ...fallbackClient.market,
      getNews: async () => ({ ok: true, data: [] }),
      getQuote: async () => ({ ok: true, data: { ...bars[4]!, lastPrice: 121, prevClose: 110, change: 11, changePercent: 10 } }),
      getKline: async () => ({ ok: true, data: bars }),
    },
  };
  const field = <T extends HTMLElement = HTMLButtonElement,>(id: string) => container.querySelector<T>(`[data-testid="${id}"]`)!;
  const click = (button: HTMLElement) => act(async () => button.click());
  const view = {
    source, field, click,
    render: () => act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={client}>
        <SecurityStudy symbol={symbol} watchlist={[]} names={{}} series={{}} toolbar={toolbar} aside={null}
          index={{ versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false }} />
      </FinagentClientProvider>
    </Provider>, 'en-US'))),
    select: (id: string, value: string) => act(async () => {
      const input = field<HTMLSelectElement>(id);
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }),
    notice: (id: string) => click(Array.from(container.querySelectorAll<HTMLElement>('[data-testid="interval-filing"]'))
      .find(button => button.querySelector('strong')!.textContent === id)!),
    refresh: () => click(toolbar.querySelector<HTMLButtonElement>('[aria-label="Refresh"]')!),
    selected: () => Array.from(container.querySelectorAll('[data-selected="true"] strong')).map(title => title.textContent),
    answer: () => field('interval-answer').textContent,
    context: () => field('context-chip').textContent,
    saved: async () => { await click(field('interval-save')); return store.get(bookmarksAtom)[0]!; },
    unavailable: () => container.textContent!.includes('Range or event no longer available'),
    close: () => act(() => root.unmount()),
  };
  await view.render();
  return view;
}

it('keeps the chosen announcement and recalculates its split when either endpoint moves', async () => {
  const view = await mountNotices();
  let bookmark: Anchor;
  try {
    await view.click(view.field('interval-select'));
    await view.select('range-end', '2025-11-06');
    await view.notice('second');
    expect(view.answer()).toContain('Before · 2025-11-04+2.00%');
    expect(view.answer()).toContain('After · 2025-11-05+7.84%');
    await view.select('range-start', '2025-11-04');
    expect(view.selected()).toEqual(['second']);
    expect(view.answer()).toContain('102.00 → 110.00');
    expect(view.answer()).toContain('Before · 2025-11-040.00%');
    expect(view.answer()).toContain('After · 2025-11-05+7.84%');
    expect(view.context()).toContain('2025-11-05T10:00');
    await view.select('range-end', '2025-11-07');
    expect(view.selected()).toEqual(['second']);
    expect(view.answer()).toContain('After · 2025-11-05+18.63%');
    await act(async () => brush([0, 3]));
    expect(view.selected()).toEqual(['second']);
    expect(view.answer()).toContain('Before · 2025-11-04+2.00%');
    expect(view.field('interval-start').disabled).toBe(false);
    bookmark = await view.saved();
    expect(bookmark).toEqual({ symbol: '600519.SH', start: '2025-11-03', end: '2025-11-06', basis: 'none', event: 'second' });
  } finally { view.close(); }
  const restored = await mountNotices(bookmark);
  try {
    expect(restored.selected()).toEqual(['second']);
    await restored.select('range-start', '2025-11-04');
    expect(restored.selected()).toEqual(['second']);
    expect(restored.context()).toContain('2025-11-05T10:00');
    expect(await restored.saved()).toEqual({ ...bookmark, start: '2025-11-04' });
  } finally { restored.close(); }
});

it.each(['moved out', 'unavailable', 'cleared'])('drops the announcement from the range, context and bookmark (%s)', async reason => {
  const view = await mountNotices();
  try {
    await view.click(view.field('interval-select'));
    await view.select('range-start', '2025-11-04');
    await view.notice('second');
    expect(view.selected()).toEqual(['second']);
    if (reason === 'moved out') {
      await view.select('range-start', '2025-11-06');
      expect(view.unavailable()).toBe(false);
    }
    if (reason === 'unavailable') {
      view.source.notices = view.source.notices.filter(notice => notice.id !== 'second');
      await view.refresh();
      expect(view.unavailable()).toBe(true);
    }
    if (reason === 'cleared') {
      await view.click(view.field('interval-clear'));
      await view.click(view.field('interval-select'));
    }
    await view.select('range-start', '2025-11-03');
    expect(view.selected()).toEqual([]);
    expect(view.unavailable()).toBe(false);
    expect(view.answer()).not.toContain('Before');
    expect(view.context()).not.toContain('T10:00');
    expect(view.field('interval-start').disabled).toBe(false);
    expect((await view.saved()).event).toBeUndefined();
  } finally { view.close(); }
});

it('keeps the after-hours and missing-close notes while the range moves', async () => {
  const view = await mountNotices();
  try {
    await view.click(view.field('interval-select'));
    await view.select('range-start', '2025-11-04');
    await view.notice('evening');
    expect(view.answer()).toContain('After close');
    expect(view.answer()).toContain('After · 2025-11-07+10.00%');
    await view.select('range-end', '2025-11-06');
    expect(view.selected()).toEqual(['evening']);
    expect(view.answer()).toContain('After close');
    expect(view.answer()).toContain('No subsequent close');
    expect(view.context()).toContain('2025-11-06T16:00 Disclosure 2025-09-30 No subsequent close');
    await view.select('range-end', '2025-11-07');
    expect(view.answer()).toContain('After · 2025-11-07+10.00%');
  } finally { view.close(); }
});

it.each(['inside', 'outside'])('checks a restored announcement again when the range moves before the events load (%s)', async place => {
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  const view = await mountNotices({ symbol: '600519.SH', start: '2025-11-03', end: '2025-11-07', basis: 'none', event: 'second' }, ready);
  try {
    await view.select('range-start', place === 'inside' ? '2025-11-04' : '2025-11-06');
    await act(async () => release());
    expect(view.selected()).toEqual(place === 'inside' ? ['second'] : []);
    expect(view.unavailable()).toBe(false);
    expect(view.field('interval-start').disabled).toBe(false);
    expect((await view.saved()).event).toBe(place === 'inside' ? 'second' : undefined);
  } finally { view.close(); }
});
