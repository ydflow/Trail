import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import type { ApiResult, Kline, ReferenceSeries } from '@finagent/core';
import { activeSymbolAtom } from '../../atoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { returnRangeAtom } from './intervalState';

mock.module('../chart/FinancialKLineChart', () => ({ FinancialKLineChart: () => null }));

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const symbol = '600519.SH';
const otherSymbol = '000001.SZ';
const indexSymbol = '000300.SH';
const days = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'];
const closes = [100, 102, 101, 110];
const ok = <T,>(data: T) => ({ ok: true as const, data });
const failure: ApiResult<ReferenceSeries> = {
  ok: false, error: { code: 'UPSTREAM_ERROR', message: 'temporary upstream failure' },
};
const unused = async (): Promise<never> => { throw new Error('Unexpected operation'); };

function barsFor(ticker: string): Kline[] {
  return closes.map((close, i) => ({
    symbol: ticker, source: 'tushare', open: close, high: close, low: close, close, volume: 1,
    timestamp: Date.parse(days[i] + 'T15:00:00+08:00') / 1000,
  }));
}

function clientWith(reference: NonNullable<NonNullable<FinagentClient['tushare']>['reference']>): FinagentClient {
  return {
    ...fallbackClient,
    tushare: {
      status: async () => ok({ configured: true, enabled: true }),
      test: unused, testAndEnable: unused, stocks: unused, setEnabled: unused, setToken: unused,
      financials: unused, moneyflow: unused, reference,
    },
    market: {
      ...fallbackClient.market,
      getQuote: async ticker => {
        const bar = barsFor(ticker)[0];
        return ok({ ...bar, lastPrice: bar.close, prevClose: bar.close - 1, change: 1, changePercent: 1 });
      },
      getNews: async () => ok([]),
      getKline: async request => request.period === '1d' ? ok(barsFor(request.symbol)) : ok([]),
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>(res => { resolve = res; });
  return { promise, resolve };
}

const studyProps = {
  index: { versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false, archive: [] },
  names: {}, watchlist: [symbol], series: {}, aside: null, toolbar: null,
};

async function mount(client: FinagentClient, view: React.ReactElement) {
  const { createRoot } = await import('react-dom/client');
  const store = createStore();
  store.set(activeSymbolAtom, symbol);
  store.set(returnRangeAtom, { symbol, start: days[0]!, end: days.at(-1)!, basis: 'none' });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const render = async (node: React.ReactElement) => {
    await act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={client}>{node}</FinagentClientProvider>
    </Provider>, 'zh-CN')));
  };
  await render(view);
  const query = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const control = <T extends HTMLElement>(id: string) => query(id) as T;
  const click = (id: string) => act(async () => control<HTMLButtonElement>(id).click());
  const flush = () => act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 0)); });
  const reference = () => query('interval-reference');
  const referenceText = () => reference()?.textContent ?? '';
  const difference = () => query('interval-difference')?.textContent;
  return {
    render, query, control, click, flush, reference, referenceText, difference,
    close: async () => { await act(async () => root.unmount()); container.remove(); },
  };
}

describe('interval benchmark requests', () => {
  it('shows a retry action on failure and recovers without losing the selected range', async () => {
    const calls: string[] = [];
    let attempt = 0;
    const reference = mock(async (ticker: string) => {
      calls.push(ticker);
      attempt++;
      return attempt === 1 ? failure : ok({ '2026-11-02': 100, '2026-11-05': 110 });
    });
    const { SecurityStudy } = await import('./SecurityStudy');
    const view = await mount(clientWith(reference), <SecurityStudy {...studyProps} symbol={symbol} />);
    try {
      await view.click('interval-index');
      expect(calls).toEqual([indexSymbol]);
      await view.flush();
      expect(view.referenceText()).toContain('指数取数失败');
      expect(view.referenceText()).not.toContain('缺少同日指数收盘价');
      expect(view.query('interval-reference-retry')).not.toBeNull();
      expect(view.difference()).toBeUndefined();
      await view.flush();
      expect(calls).toHaveLength(1);

      await view.click('interval-reference-retry');
      expect(calls).toHaveLength(2);
      await view.flush();
      expect(view.referenceText()).toContain('+10.00%');
      expect(view.referenceText()).not.toContain('指数取数失败');
      expect(view.query('interval-reference-retry')).toBeNull();
      expect(view.control<HTMLSelectElement>('range-start').value).toBe('2026-11-02');
      expect(view.control<HTMLSelectElement>('range-end').value).toBe('2026-11-05');
      expect(view.control<HTMLButtonElement>('interval-index').textContent).toContain('取消选择');
      await view.flush();
      expect(calls).toHaveLength(2);
    } finally { await view.close(); }
  });

  it('keeps a successful response with a missing endpoint distinct and does not refetch it', async () => {
    const calls: string[] = [];
    const reference = mock(async (ticker: string) => {
      calls.push(ticker);
      return ok({ '2026-11-02': 100 });
    });
    const { SecurityStudy } = await import('./SecurityStudy');
    const view = await mount(clientWith(reference), <SecurityStudy {...studyProps} symbol={symbol} />);
    try {
      await view.click('interval-index');
      expect(calls).toHaveLength(1);
      await view.flush();
      expect(view.referenceText()).toContain('缺少同日指数收盘价');
      expect(view.referenceText()).not.toContain('指数取数失败');
      expect(view.query('interval-reference-retry')).toBeNull();
      expect(view.difference()).toBeUndefined();
      expect(view.control<HTMLSelectElement>('range-start').value).toBe('2026-11-02');
      expect(view.control<HTMLSelectElement>('range-end').value).toBe('2026-11-05');
      await view.flush();
      expect(calls).toHaveLength(1);
    } finally { await view.close(); }
  });

  it('discards a response that arrives after comparison was closed and refetches on reopen', async () => {
    const first = deferred<ApiResult<ReferenceSeries>>();
    let attempt = 0;
    const reference = mock(async () => {
      attempt++;
      return attempt === 1
        ? first.promise
        : ok({ '2026-11-02': 100, '2026-11-05': 120 });
    });
    const { SecurityStudy } = await import('./SecurityStudy');
    const view = await mount(clientWith(reference), <SecurityStudy {...studyProps} symbol={symbol} />);
    try {
      await view.click('interval-index');
      expect(attempt).toBe(1);
      expect(view.reference()?.getAttribute('aria-busy')).toBe('true');
      expect(view.difference()).toBeUndefined();
      await view.click('interval-index');
      expect(view.reference()).toBeNull();
      await act(async () => {
        first.resolve(ok({ '2026-11-02': 100, '2026-11-05': 110 }));
      });
      expect(view.reference()).toBeNull();
      expect(attempt).toBe(1);

      await view.click('interval-index');
      expect(attempt).toBe(2);
      await view.flush();
      expect(view.referenceText()).toContain('+20.00%');
      expect(view.referenceText()).not.toContain('+10.00%');
      expect(view.difference()).toContain('-10.00 个百分点');
      await view.flush();
      expect(attempt).toBe(2);
      await view.click('interval-index');
      expect(view.difference()).toBeUndefined();
    } finally { await view.close(); }
  });

  it('clears the previous selection and ignores its late response after changing security', async () => {
    const first = deferred<ApiResult<ReferenceSeries>>();
    const second = deferred<ApiResult<ReferenceSeries>>();
    let attempt = 0;
    const reference = mock(async () => {
      attempt++;
      return attempt === 1 ? first.promise : second.promise;
    });
    const { SecurityStudy } = await import('./SecurityStudy');
    const view = await mount(clientWith(reference), <SecurityStudy {...studyProps} symbol={symbol} />);
    try {
      await view.click('interval-index');
      expect(attempt).toBe(1);
      await view.render(<SecurityStudy {...studyProps} symbol={otherSymbol} watchlist={[otherSymbol]} />);
      expect(attempt).toBe(1);
      expect(view.query('interval-selected')).toBeNull();
      expect(view.query('interval-index')).toBeNull();
      expect(view.reference()).toBeNull();

      await view.click('interval-select');
      await act(async () => {
        const end = view.control<HTMLSelectElement>('range-end');
        end.value = days[2]!;
        end.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(view.control<HTMLSelectElement>('range-start').value).toBe('2026-11-02');
      expect(view.control<HTMLSelectElement>('range-end').value).toBe('2026-11-04');
      expect(view.reference()).toBeNull();
      expect(attempt).toBe(1);

      await view.click('interval-index');
      expect(attempt).toBe(2);
      expect(view.reference()?.getAttribute('aria-busy')).toBe('true');

      await act(async () => {
        second.resolve(ok({ '2026-11-02': 100, '2026-11-04': 120 }));
      });
      await view.flush();
      expect(view.referenceText()).toContain('+20.00%');

      await act(async () => {
        first.resolve(ok({ '2026-11-02': 100, '2026-11-04': 110, '2026-11-05': 110 }));
      });
      await view.flush();
      expect(view.referenceText()).toContain('+20.00%');
      expect(view.referenceText()).not.toContain('+10.00%');
      await view.flush();
      expect(attempt).toBe(2);
    } finally { await view.close(); }
  });
});

describe('interval difference from the benchmark', () => {
  async function show(locale: 'zh-CN' | 'en-US', start: number, end: number, stock = [100, 110, 121]) {
    const range = stock.map((close, i) => ({ ...barsFor(symbol)[i]!, close }));
    const { createRoot } = await import('react-dom/client');
    const { IntervalSummary } = await import('./IntervalSummary');
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(withI18n(<IntervalSummary canSelect aside={null} context="" range={range}
      benchmark={{ scope: symbol, attempt: 0, status: 'ready', data: { [days[0]!]: start, [days[2]!]: end } }}
      compare={() => {}} retryBenchmark={() => {}} save={() => {}} />, locale)));
    const text = (id: string) => container.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
    const shown = { answer: text('interval-answer'), reference: text('interval-reference'), difference: text('interval-difference') };
    await act(async () => root.unmount());
    return shown;
  }

  it.each([
    [82, '+2.50%', '+18.50'],
    [96.8, '+21.00%', '0.00'],
    [100, '+25.00%', '-4.00'],
  ])('compares a +21.00% stock with an index that ends at %d', async (end, index, points) => {
    for (const [locale, label] of [['zh-CN', `相差 ${points} 个百分点`], ['en-US', `Difference ${points} pp`]] as const) {
      const shown = await show(locale, 80, end);
      expect(shown.answer).toContain('+21.00%');
      expect(shown.reference).toContain(index);
      expect(shown.difference).toBe(label);
    }
  });

  it('subtracts before rounding and never shows a negative zero', async () => {
    const fractional = await show('en-US', 1000, 1024.96, [1000, 1050, 1100.04]);
    expect(fractional.answer).toContain('+10.00%');
    expect(fractional.reference).toContain('+2.50%');
    expect(fractional.difference).toBe('Difference +7.51 pp');
    expect((await show('en-US', 10_000, 12_100.4)).difference).toBe('Difference 0.00 pp');
  });
});
