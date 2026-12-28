import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import type { ApiError, ApiResult, ProviderProvenance, Quote } from '@finagent/core';
import { activeSymbolAtom, fetchQuoteAtom } from '../../atoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { SecurityHeader } from './SecurityHeader';

const usSymbol = 'AAPL.US';
const timestamp = Date.UTC(2026, 8, 30, 15) / 1000;
const longbridge: ProviderProvenance = {
  providerId: 'longbridge', providerName: 'Longbridge', fetchedAt: timestamp * 1000, stale: false,
};
const massive: ProviderProvenance = {
  providerId: 'massive', providerName: 'Massive (Polygon.io)', fetchedAt: timestamp * 1000, delayed: true, stale: false,
};
const offline: ApiResult<Quote> = { ok: false, error: { code: 'TIMEOUT', message: 'offline' } };
const reply = (lastPrice: number, provenance?: ProviderProvenance, changes: Partial<Quote> = {}): ApiResult<Quote> => ({
  ok: true,
  data: { symbol: usSymbol, lastPrice, change: 1, changePercent: 1, volume: 1, timestamp, high: 1, low: 1, open: 1, prevClose: 1,
    provenance, ...changes },
});

let restore: () => void;
let createRoot: typeof import('react-dom/client')['createRoot'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ createRoot } = await import('react-dom/client'));
});
afterAll(() => restore());

async function mount(first: ApiResult<Quote>, locale: 'zh-CN' | 'en-US' = 'zh-CN') {
  let next: ApiResult<Quote> | Promise<ApiResult<Quote>> = first;
  const client: FinagentClient = {
    ...fallbackClient,
    market: { ...fallbackClient.market, getQuote: async () => next },
  };
  const store = createStore();
  store.set(activeSymbolAtom, usSymbol);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={client}><SecurityHeader /></FinagentClientProvider>
    </Provider>, locale));
  });
  return {
    text: () => container.textContent ?? '',
    refresh: async (result: ApiResult<Quote>) => {
      next = result;
      await act(async () => { await store.set(fetchQuoteAtom, { client, symbol: usSymbol }); });
    },
    open: async (ticker: string, result: Promise<ApiResult<Quote>>) => {
      next = result;
      await act(async () => { store.set(activeSymbolAtom, ticker); });
    },
    cleanup: async () => { await act(async () => root.unmount()); container.remove(); },
  };
}

describe('SecurityHeader quote source', () => {
  it.each([
    ['zh-CN', '更新于', '延迟行情'],
    ['en-US', 'Updated', 'Delayed'],
  ] as const)('names the provider that answered in %s and marks only its own delay', async (locale, updated, delayed) => {
    const ui = await mount(reply(121, longbridge), locale);
    try {
      expect(ui.text()).toContain('$121.00');
      expect(ui.text()).toContain(`Longbridge · ${updated}`);
      expect(ui.text()).not.toContain(delayed);

      await ui.refresh(reply(120.42, massive));
      expect(ui.text()).toContain('$120.42');
      expect(ui.text()).toContain(`Massive (Polygon.io) · ${updated}`);
      expect(ui.text()).toContain(` · ${delayed}`);
      expect(ui.text()).not.toContain('Longbridge');

      await ui.refresh(reply(121.5, longbridge));
      expect(ui.text()).toContain('$121.50');
      expect(ui.text()).toContain(`Longbridge · ${updated}`);
      expect(ui.text()).not.toContain('Massive');
      expect(ui.text()).not.toContain(delayed);
    } finally { await ui.cleanup(); }
  });

  it('shows only the time when the quote carries no source', async () => {
    const ui = await mount(reply(120.42, massive));
    try {
      await ui.refresh(reply(119));
      expect(ui.text()).toContain('$119.00');
      expect(ui.text()).toContain('更新于');
      for (const mark of ['Longbridge', 'Massive', '延迟行情']) expect(ui.text()).not.toContain(mark);
    } finally { await ui.cleanup(); }
  });

  it('still names the source when the quote has no time', async () => {
    const ui = await mount(reply(121, longbridge, { timestamp: 0 }));
    try {
      expect(ui.text()).toContain('Longbridge');
      expect(ui.text()).not.toContain('更新于');
      await ui.refresh(reply(120.42, massive, { timestamp: 0 }));
      expect(ui.text()).toContain('Massive (Polygon.io) · 延迟行情');
      expect(ui.text()).not.toContain('Longbridge');
    } finally { await ui.cleanup(); }
  });

  it('keeps provider delay and an outdated quote apart', async () => {
    const outdated = '正在显示上次报价';
    const ui = await mount(reply(120.42, massive));
    try {
      expect(ui.text()).toContain('延迟行情');
      expect(ui.text()).not.toContain(outdated);

      await ui.refresh(offline);
      expect(ui.text()).toContain('$120.42');
      expect(ui.text()).toContain('Massive (Polygon.io)');
      expect(ui.text()).toContain('延迟行情');
      expect(ui.text()).toContain(outdated);

      await ui.refresh(reply(121, { ...longbridge, stale: true }));
      expect(ui.text()).toContain('Longbridge');
      expect(ui.text()).toContain(outdated);
      expect(ui.text()).not.toContain('延迟行情');

      await ui.refresh(reply(122, longbridge));
      expect(ui.text()).not.toContain(outdated);
    } finally { await ui.cleanup(); }
  });

  it('drops the previous source as soon as another security is opened', async () => {
    const pending = Promise.withResolvers<ApiResult<Quote>>();
    const ui = await mount(reply(120.42, massive));
    try {
      expect(ui.text()).toContain('Massive');
      await ui.open('0700.HK', pending.promise);
      expect(ui.text()).not.toContain('Massive');
      expect(ui.text()).not.toContain('延迟行情');
      await act(async () => pending.resolve(reply(500, longbridge, { symbol: '0700.HK' })));
      expect(ui.text()).toContain('HK$500.00');
      expect(ui.text()).toContain('Longbridge');
      expect(ui.text()).not.toContain('Massive');
      expect(ui.text()).not.toContain('延迟行情');
    } finally { await ui.cleanup(); }
  });

  it('keeps the closing line for Tushare instead of the delay label', async () => {
    const ui = await mount(reply(120.42, massive));
    try {
      await ui.refresh(reply(11, {
        providerId: 'tushare', providerName: 'Tushare Pro', fetchedAt: timestamp * 1000, delayed: true, stale: false,
      }, { source: 'tushare' }));
      expect(ui.text()).toContain('Tushare Pro · 2026-09-30 23:00 收盘 · 北京时间 · 非实时');
      for (const mark of ['Longbridge', 'Massive', '延迟行情', '更新于']) expect(ui.text()).not.toContain(mark);
    } finally { await ui.cleanup(); }
  });
});

const symbol = '00700.HK';
const timeout = { code: 'TIMEOUT', message: 'Longbridge request timed out.' };
const unsupported = { code: 'UNSUPPORTED_CAPABILITY', message: 'Massive only provides US market data' };
const quote: Quote = {
  symbol, lastPrice: 600, change: 6, changePercent: 1, volume: 1000, timestamp: 1_790_000_000,
  high: 610, low: 590, open: 595, prevClose: 594,
};

async function mountReplies(locale: 'zh-CN' | 'en-US', replies: (ApiError | Quote)[]) {
  const client = { ...fallbackClient, market: { ...fallbackClient.market, getQuote: async () => {
    const reply = replies.shift()!;
    return 'code' in reply ? { ok: false as const, error: reply } : { ok: true as const, data: reply };
  } } };
  const store = createStore();
  store.set(activeSymbolAtom, symbol);
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(withI18n(
    <Provider store={store}><FinagentClientProvider client={client}><SecurityHeader /></FinagentClientProvider></Provider>, locale,
  )));
  return {
    container,
    refresh: () => act(async () => { await store.set(fetchQuoteAtom, { client, symbol }); }),
    cleanup: () => act(async () => root.unmount()),
  };
}

for (const [locale, retry, limit] of [
  ['zh-CN', '报价请求超时，可重试：Longbridge request timed out.', '报价不可用：Massive only provides US market data'],
  ['en-US', 'Quote request timed out, you can retry: Longbridge request timed out.', 'Quote unavailable: Massive only provides US market data'],
] as const) {
  it(`tells a retryable timeout from missing market coverage in ${locale}`, async () => {
    const ui = await mountReplies(locale, [timeout, unsupported, timeout, quote]);
    try {
      expect(ui.container.textContent).toBe(symbol + retry);
      await ui.refresh();
      expect(ui.container.textContent).toBe(symbol + limit);
      await ui.refresh();
      expect(ui.container.textContent).toBe(symbol + retry);
      await ui.refresh();
      expect(ui.container.textContent).toContain('600.00');
      expect(ui.container.textContent).not.toContain('timed out');
    } finally {
      await ui.cleanup();
    }
  });
}
