import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import type { ApiError, Quote } from '@finagent/core';
import { activeSymbolAtom, fetchQuoteAtom } from '../../atoms';
import { fallbackClient, FinagentClientProvider } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';
import { SecurityHeader } from './SecurityHeader';

let restore: () => void;
let createRoot: typeof import('react-dom/client')['createRoot'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ createRoot } = await import('react-dom/client'));
});
afterAll(() => restore());

const symbol = '00700.HK';
const timeout = { code: 'TIMEOUT', message: 'Longbridge request timed out.' };
const unsupported = { code: 'UNSUPPORTED_CAPABILITY', message: 'Massive only provides US market data' };
const quote: Quote = {
  symbol, lastPrice: 600, change: 6, changePercent: 1, volume: 1000, timestamp: 1_790_000_000,
  high: 610, low: 590, open: 595, prevClose: 594,
};

async function mount(locale: 'zh-CN' | 'en-US', replies: (ApiError | Quote)[]) {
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
    const ui = await mount(locale, [timeout, unsupported, timeout, quote]);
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

it('drops the sign from a change that rounds to zero', async () => {
  const flat = { ...quote, change: -0.001, changePercent: 0.001 };
  const ui = await mount('en-US', [flat]);
  try {
    expect(ui.container.textContent).toContain('0.00');
    expect(ui.container.textContent).not.toContain('-0.00');
    expect(ui.container.textContent).not.toContain('+0.00');
  } finally {
    await ui.cleanup();
  }
});
