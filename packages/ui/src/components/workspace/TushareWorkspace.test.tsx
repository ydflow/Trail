import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import type { FinancialReport } from '@finagent/core/market-data';
import { activeSymbolAtom, watchlistAtom, workspaceRefreshAtom } from '../../atoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { Watchlist } from '../stock/Watchlist';
import { FinancialsView } from './FinancialsView';
import { SecurityHeader } from './SecurityHeader';
import { OverviewView } from './OverviewView';

type Channel = NonNullable<FinagentClient['tushare']>;
const symbol = '600519.SH';
const timestamp = Date.UTC(2026, 8, 30, 7) / 1000;
const ok = <T,>(data: T) => ({ ok: true as const, data });
const denied = { ok: false as const, error: { code: 'PERMISSION_DENIED', message: 'private diagnostic' } };
const unused = async () => { throw new Error('Unexpected operation'); };
const bar = { symbol, timestamp, source: 'tushare' as const, open: 10, high: 12, low: 9, close: 11, volume: 12345 };

let restore: () => void;
let createRoot: typeof import('react-dom/client')['createRoot'];
let ChartView: typeof import('./ChartView')['ChartView'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ createRoot } = await import('react-dom/client'));
  mock.module('../chart/FinancialKLineChart', () => ({ FinancialKLineChart: () => null }));
  ({ ChartView } = await import('./ChartView'));
});
afterAll(() => restore());

async function mount(
  changes: Partial<Channel>,
  view: React.ReactElement = <FinancialsView />,
  market: Partial<FinagentClient['market']> = {},
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
) {
  const client: FinagentClient = {
    ...fallbackClient,
    tushare: {
      status: async () => ok({ configured: true, enabled: true }),
      test: unused, testAndEnable: unused, stocks: unused, setEnabled: unused, setToken: unused,
      financials: async () => denied, moneyflow: async () => denied, ...changes,
    },
    market: {
      ...fallbackClient.market,
      getCalcIndex: async ticker => ok({ symbol: ticker, timestamp, source: 'tushare', peTtm: 23.45 }),
      getStaticInfo: async ticker => ok({ symbol: ticker, source: 'tushare', name: 'A', currency: 'CNY' }),
      ...market,
    },
  };
  const store = createStore();
  store.set(activeSymbolAtom, symbol);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={client}>{view}</FinagentClientProvider>
    </Provider>, locale));
  });
  const get = (id: string) => container.querySelector<HTMLElement>(`[data-testid="tushare-${id}"]`);
  return {
    store, container, get,
    tab: (id: string) => act(async () => {
      container.querySelector('#tushare-tab-' + id)!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    }),
    cleanup: async () => { await act(async () => root.unmount()); container.remove(); },
  };
}

describe('Tushare Pro security workspace', () => {
  it('aligns accounts by Beijing period end, preserves zero and requests only the selected dataset', async () => {
    const calls: string[] = [];
    const first = { period: 'Q1', year: 2026, fpEnd: Date.UTC(2026, 2, 30, 16) / 1000, value: 0 };
    const second = { ...first, period: 'Q2', fpEnd: Date.UTC(2026, 5, 30) / 1000,
      announcedAt: Date.UTC(2026, 7, 1) / 1000, value: 1234.56 };
    const ui = await mount({
      financials: async (symbol, kind) => {
        calls.push(kind);
        return ok<FinancialReport>({ symbol, source: 'tushare', report: 'qf', statements: {
          [kind]: { indicators: [{ title: kind, currency: 'CNY', accounts: [
            { field: 'NetProfit', name: '净利润', values: [first, second] },
            { field: 'TotalProfit', name: '利润总额', values: [first] },
          ] }] },
        } });
      },
      moneyflow: async symbol => {
        calls.push('moneyflow');
        return ok({ symbol, timestamp, source: 'tushare', netAmount: 9876, grades: [
          { size: 'small', buy: 13, sell: 34 }, { size: 'medium', buy: 0, sell: 0 },
          { size: 'large', buy: 9, sell: 4 }, { size: 'extraLarge', buy: 1, sell: 2 },
        ] });
      },
    }, <FinancialsView />, {}, 'en-US');
    try {
      expect(calls).toEqual(['IS']);
      await ui.tab('IS');
      const table = ui.get('financial-table')!;
      expect(table.querySelector('thead')?.textContent).toContain('2026-06-302026-08-01');
      expect(table.querySelector('thead')?.textContent).toContain('2026-03-31');
      expect(table.textContent).toContain('Net profit');
      expect(Array.from(table.querySelectorAll('td')).map(td => td.textContent)).toEqual(['1,234.56', '0', '—', '0']);
      await ui.tab('BS');
      await ui.tab('CF');
      await ui.tab('moneyflow');
      expect(calls).toEqual(['IS', 'BS', 'CF', 'moneyflow']);
      expect(ui.get('moneyflow-table')?.querySelectorAll('tbody tr')).toHaveLength(4);
      expect(ui.get('moneyflow-table')?.textContent).toContain('-21');
      expect(ui.get('moneyflow-table')?.textContent).toContain('+5');
      expect(ui.get('panel')?.textContent).toContain('+9,876');
      expect(ui.get('close')?.textContent).toContain('Not real-time');
      await act(async () => { ui.store.set(workspaceRefreshAtom, 1); });
      expect(calls.at(-1)).toBe('moneyflow');
      expect(calls).toHaveLength(5);
    } finally { await ui.cleanup(); }
  });

  it('keeps an undisclosed period as a dash, distinct from a reported zero', async () => {
    const zero = { period: 'Q1', year: 2026, fpEnd: Date.UTC(2026, 2, 30, 16) / 1000, value: 0 };
    const undisclosed = { period: 'Q2', year: 2026, fpEnd: Date.UTC(2026, 5, 30) / 1000,
      announcedAt: Date.UTC(2026, 7, 1) / 1000 };
    const ui = await mount({
      financials: async (symbol, kind) => ok<FinancialReport>({ symbol, source: 'tushare', report: 'qf', statements: {
        [kind]: { indicators: [{ title: kind, currency: 'CNY', accounts: [
          { field: 'NetProfit', name: '净利润', values: [zero, undisclosed] },
        ] }] },
      } }),
    }, <FinancialsView />, {}, 'en-US');
    try {
      await ui.tab('IS');
      const table = ui.get('financial-table')!;
      expect(table.querySelector('thead')?.textContent).toContain('2026-06-302026-08-01');
      expect(Array.from(table.querySelectorAll('td')).map(td => td.textContent)).toEqual(['—', '0']);
    } finally { await ui.cleanup(); }
  });

  it('gates queries on configuration and enablement, then shows a safe error alongside available valuation', async () => {
    let configured = false, enabled = false, calls = 0;
    const ui = await mount({
      status: async () => ok({ configured, enabled }),
      financials: async () => { calls++; return denied; },
    });
    try {
      expect(ui.get('error')?.textContent).toContain('CONFIG_MISSING');
      configured = true;
      await act(async () => ui.get('refresh')!.click());
      expect(ui.get('error')?.textContent).toContain('TUSHARE_DISABLED');
      expect(calls).toBe(0);
      enabled = true;
      await act(async () => ui.get('refresh')!.click());
      expect(calls).toBe(1);
      expect(ui.get('error')?.textContent).toContain('访问权限');
      expect(ui.get('error')?.textContent).toContain('PERMISSION_DENIED');
      expect(ui.container.textContent).not.toContain(denied.error.message);
      expect(ui.container.textContent).toContain('23.45');
      expect(ui.container.textContent).toContain('2026-09-30 收盘');
      expect(ui.container.textContent).toContain('人民币元');
    } finally { await ui.cleanup(); }
  });

  it('drops a pending permission check when switching to another market', async () => {
    let resolve!: (result: Awaited<ReturnType<Channel['status']>>) => void;
    const pending = new Promise<Awaited<ReturnType<Channel['status']>>>(done => { resolve = done; });
    let calls = 0;
    const ui = await mount({
      status: () => pending, financials: async () => { calls++; return denied; },
    });
    try {
      await act(async () => { ui.store.set(activeSymbolAtom, '0700.HK'); });
      await act(async () => { resolve(ok({ enabled: true, configured: true })); });
      expect(calls).toBe(0);
      expect(ui.get('panel')).toBeNull();
    } finally { await ui.cleanup(); }
  });

  it('keeps the selected statement error if an earlier query finishes late, and isolates valuation failures', async () => {
    let resolve!: (response: Awaited<ReturnType<Channel['financials']>>) => void;
    const pending = new Promise<Awaited<ReturnType<Channel['financials']>>>(done => { resolve = done; });
    const ui = await mount({
      financials: async (_, kind) => kind === 'IS' ? pending : denied,
    }, <FinancialsView />, {
      getCalcIndex: async () => ({ ok: false, error: { code: 'RATE_LIMITED', message: 'private diagnostic' } }),
    });
    try {
      await ui.tab('BS');
      await act(async () => { resolve(ok({ symbol, report: 'qf', statements: {} })); });
      expect(ui.get('error')?.textContent).toContain('PERMISSION_DENIED');
      expect(ui.get('metric-error')?.textContent).toContain('RATE_LIMITED');
      expect(ui.container.textContent).not.toContain('private diagnostic');
    } finally { await ui.cleanup(); }
  });

  it('shows mainland prices and ranges in yuan even for a quote without a Tushare source', async () => {
    const data = { ...bar, source: undefined };
    const ui = await mount({}, <><SecurityHeader /><OverviewView /></>, {
      getQuote: async () => ok({ ...data, prevClose: 10, lastPrice: 11, change: 1, changePercent: 10 }),
      getKline: async () => ok([data, { ...data, close: 12 }]),
    });
    try {
      expect(ui.container.textContent).toContain('¥11.00');
      expect(ui.container.textContent).toContain('¥11.00 – ¥12.00');
      expect(ui.container.textContent).not.toContain('$11.00');
    } finally { await ui.cleanup(); }
  });

  it('reuses one close for the header and overview, with Beijing time, CNY and no live market status', async () => {
    let calls = 0, statuses = 0;
    const ui = await mount({}, <><SecurityHeader /><OverviewView /></>, {
      getQuote: async () => { calls++; return ok({ ...bar, prevClose: 10, lastPrice: 11, change: 1, changePercent: 10 }); },
      getKline: async () => ok([bar, { ...bar, low: 1, timestamp: timestamp - 365 * 86_400 }]),
      getMarketStatus: async () => { statuses++; return ok([]); },
    });
    try {
      expect(calls).toBe(1);
      expect(statuses).toBe(0);
      expect(ui.container.querySelectorAll('[data-testid="tushare-close"]')).toHaveLength(2);
      expect(ui.container.textContent).toContain('2026-09-30 15:00 收盘 · 北京时间 · 非实时');
      expect(ui.container.textContent).toContain('¥11.00');
      expect(ui.container.textContent).toContain('¥9.00 – ¥12.00');
      expect(ui.container.textContent).not.toContain('Longbridge');
    } finally { await ui.cleanup(); }
  });

  it.each([
    ['en-US', 'Sample data', 'Updated'], ['zh-CN', '示例数据', '更新于'],
  ] as const)('shows the source of the current chart series in %s', async (locale, demo, updated) => {
    const ui = await mount({}, <ChartView />, {
      getKline: async request => {
        const provider = request.symbol !== symbol ? undefined : request.period === '1w'
          ? { providerId: 'massive', providerName: 'Massive' }
          : { providerId: 'demo', providerName: 'Built-in demo data' };
        return ok([{ ...bar, source: undefined, provider }]);
      },
    }, locale);
    try {
      expect(ui.container.textContent).toContain(`${demo} · ${updated}`);
      const weekly = Array.from(ui.container.querySelectorAll('button')).find(button => button.textContent === '1w');
      await act(async () => weekly!.click());
      expect(ui.container.textContent).toContain(`Massive · ${updated}`);
      expect(ui.container.textContent).not.toContain(demo);
      await act(async () => { ui.store.set(activeSymbolAtom, 'AAPL.US'); });
      expect(ui.container.textContent).toContain(updated);
      expect(ui.container.textContent).not.toContain(` · ${updated}`);
    } finally { await ui.cleanup(); }
  });

  it('exposes daily history on permission errors, retries the same period and sorts newest first', async () => {
    const periods: string[] = [];
    const ui = await mount({}, <ChartView />, {
      getKline: async request => {
        periods.push(request.period!);
        return periods.length === 2 ? ok([bar, { ...bar, timestamp: timestamp + 86400, close: 11.25 }]) : denied;
      },
    });
    try {
      expect(ui.get('error')?.textContent).toContain('PERMISSION_DENIED');
      expect(ui.container.textContent).not.toContain(denied.error.message);
      expect(ui.container.textContent).not.toContain('1m');
      await act(async () => ui.get('history')!.click());
      expect(periods).toEqual(['1d']);
      await act(async () => ui.container.querySelector<HTMLButtonElement>('button.trail-button')!.click());
      expect(periods).toEqual(['1d', '1d']);
      const latest = ui.get('history-table')!.querySelector('tbody tr')!;
      expect(latest.textContent).toContain('2026-10-01');
      expect(latest.textContent).toContain('11.25');
      expect(latest.textContent).toContain('12,345');
      expect(ui.container.textContent).toContain('未复权');
      expect(ui.get('close')?.textContent).toContain('非实时');
      await act(async () => { ui.store.set(activeSymbolAtom, 'AAPL.US'); });
      expect(ui.get('history')).toBeNull();
      expect(ui.container.textContent).toContain('1m');
      expect(ui.container.textContent).not.toContain('Tushare Pro');
    } finally { await ui.cleanup(); }
  });
});

it('uses the current listing currency across header, overview, annual range and watchlist', async () => {
  const listings = [
    ['600519.SH', 'CNY', '¥'], ['0700.HK', 'HKD', 'HK$'], ['D05.SG', 'SGD', 'S$'], ['9988.HK', '', 'HK$'],
    ['AAPL.US', 'USD', '$'], ['TEST.XX', '', ''], ['USD.HK', 'usd', '$'], ['NOV.XX', 'EUR', 'EUR '],
  ];
  const ui = await mount({}, <>
    <section id="header"><SecurityHeader /></section>
    <section id="overview"><OverviewView /></section>
    <Watchlist showHeader={false} />
  </>, {
    getStaticInfo: async ticker => ok({ symbol: ticker, name: ticker, currency: listings.find(([s]) => s === ticker)?.[1] }),
    getQuote: async ticker => ok({ ...bar, source: undefined, symbol: ticker, prevClose: 10, lastPrice: 11, change: 1, changePercent: 10 }),
    getKline: async ({ symbol }) => ok([{ ...bar, source: undefined, symbol }]),
  });
  try {
    await act(async () => { ui.store.set(watchlistAtom, listings.map(([symbol]) => symbol!)); });
    for (const [ticker, , prefix] of listings) {
      await act(async () => { ui.store.set(activeSymbolAtom, ticker!); });
      for (const selector of ['#header', '#overview', '[data-testid="watchlist-row-' + ticker + '"]']) {
        const text = ui.container.querySelector(selector)?.textContent?.replaceAll(ticker!, '');
        expect(text, ticker + ' ' + selector).toContain(prefix + '11.00');
        if (prefix !== '$') expect(text).not.toMatch(/(^|[^SK])\$11\.00/);
        if (prefix === '$') expect(text).not.toContain('HK$');
        if (selector === '#overview') expect(text).toContain(prefix + '11.00 – ' + prefix + '11.00');
      }
    }
  } finally { await ui.cleanup(); }
});

it('hides the previous valuation immediately and rejects the late second symbol', async () => {
  const pending = Promise.withResolvers<Awaited<ReturnType<FinagentClient['market']['getCalcIndex']>>>();
  const ui = await mount({}, <FinancialsView />, {
    getCalcIndex: async ticker => ticker === '0700.HK' ? pending.promise
      : ok({ symbol: ticker, timestamp, pe: ticker === symbol ? 123.45 : 567.89 }),
  });
  try {
    expect(ui.container.textContent).toContain('123.45');
    await act(async () => { ui.store.set(activeSymbolAtom, '0700.HK'); });
    expect(ui.container.textContent).not.toContain('123.45');
    await act(async () => { ui.store.set(activeSymbolAtom, '300750.SZ'); });
    expect(ui.container.textContent).toContain('567.89');
    await act(async () => pending.resolve(ok({ symbol: '0700.HK', timestamp, pe: 999.99 })));
    expect(ui.container.textContent).not.toContain('999.99');
    expect(ui.container.textContent).toContain('567.89');
  } finally { await ui.cleanup(); }
});
