import { afterAll, beforeAll, expect, it, mock, spyOn } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import type { HoldingCommand, HoldingValuation, HoldingView, Kline } from '@finagent/core';
import { activeSymbolAtom, desktopPageAtom, sessionDraftAtomFamily, sessionsAtom } from '../../atoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { supplementAtom } from '../layout/desktop/NewResearch';
import { returnRangeAtom } from './intervalState';

mock.module('../chart/FinancialKLineChart', () => ({ FinancialKLineChart: () => null }));
let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const symbol = '600519.SH';
const props = {
  index: { versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false, archive: [] },
  names: {}, watchlist: [symbol], series: {}, aside: null,
};
const ok = <T,>(data: T) => ({ ok: true as const, data });
function gate() {
  let release!: () => void;
  let reject!: (error: Error) => void;
  const wait = new Promise<void>((resolve, fail) => { release = resolve; reject = fail; });
  return { wait, release, reject };
}
async function mount(store: ReturnType<typeof createStore>, client: FinagentClient, element: React.ReactNode) {
  const { createRoot } = await import('react-dom/client');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<Provider store={store}>
    <FinagentClientProvider client={client}>{element}</FinagentClientProvider>
  </Provider>, 'zh-CN')));
  const button = (key: string) => container.querySelector<HTMLButtonElement>('[data-testid="' + key + '"]')!;
  const click = (key: string) => act(async () => button(key).click());
  return { container, button, click, close: async () => {
    await act(async () => root.unmount());
    container.remove();
  } };
}

it.each(['valid', 'missing', 'failed', 'missing event', 'reselect'])('guards a restored interval until its dates are verified (%s)', async state => {
  const { SecurityStudy } = await import('./SecurityStudy');
  const store = createStore();
  store.set(activeSymbolAtom, symbol);
  store.set(returnRangeAtom, { symbol, start: '2025-11-03', end: '2025-11-05', basis: 'none',
    event: state === 'missing event' ? 'unavailable' : undefined });
  const setter = spyOn(store, 'set');
  const pending = gate();
  const bars: Kline[] = [10, 11, 12].map((close, i) => ({
    symbol, source: 'tushare', open: close, high: close, low: close, close, volume: 1,
    timestamp: Date.parse('2025-11-03T15:00+08:00') / 1000 + i * 86400,
  }));
  const client: FinagentClient = { ...fallbackClient, market: {
    ...fallbackClient.market, getQuote: async () => ok({ ...bars[0], lastPrice: 10, prevClose: 9, change: 1, changePercent: 11 }),
    getNews: async () => ok([]), getKline: async () => {
      await pending.wait;
      if (state === 'failed') throw Error('Unavailable');
      return ok(state === 'missing' || state === 'reselect' ? bars.slice(1) : bars);
    },
  } };
  const { button, click, close } = await mount(store, client, <SecurityStudy {...props} symbol={symbol} toolbar={null} />);
  const drafts = () => setter.mock.calls.filter(([atom]) => atom === supplementAtom);
  try {
    expect(button('interval-start').disabled).toBe(true);
    await click('interval-start');
    expect(drafts()).toHaveLength(0);
    await act(async () => pending.release());
    if (state !== 'valid') {
      expect(button('interval-start').disabled).toBe(true);
      await click('interval-start');
      expect(drafts()).toHaveLength(0);
      if (state === 'reselect') {
        await act(async () => {
          const start = button('range-start');
          start.value = '2025-11-04';
          start.dispatchEvent(new Event('change', { bubbles: true }));
        });
      } else await click('interval-clear');
    }
    expect(button('interval-start').disabled).toBe(false);
    await click('interval-start');
    expect(store.get(desktopPageAtom)).toBe('entry');
    const start = state === 'valid' ? '2025-11-03' : state === 'reselect' ? '2025-11-04' : undefined;
    expect(drafts()[0].slice(1)).toEqual([symbol, start ?
      expect.stringContaining(start + ' · 2025-11-05') : expect.not.stringContaining('2025-11-03'),
      { cutoff: start ? '2025-11-06T00:00' : undefined }]);
  } finally { await close(); }
});

it.each(['reprice', 'preview', 'failure'])('hides all amounts before queued IPC completes (%s)', async state => {
  const { HoldingsDesk } = await import('./HoldingsDesk');
  const store = createStore();
  const toolbar = document.createElement('div');
  const holding: HoldingValuation = {
    source: 'manual', at: '2025-11-03', cashWeight: 0, total: 12345, top: 100, delta: -1234.5, impact: -10,
    rows: [{ symbol, name: '原始名称', currency: 'CNY', quantity: 123, price: 100.3659,
      value: 12345, weight: 100, shock: -10, impact: -10 }],
  };
  const view: HoldingView = { hidden: false, manual: true, undo: false,
    current: holding, preview: state === 'preview' ? holding : undefined };
  const refresh = gate(), hide = gate();
  const commands: HoldingCommand[] = [];
  const client: FinagentClient = { ...fallbackClient, market: {
    ...fallbackClient.market, holdings: async command => {
      commands.push(command);
      if (command.action === 'refresh') await refresh.wait;
      if (command.action === 'privacy' && command.hidden) {
        await hide.wait;
        if (state === 'failure') throw Error('Unavailable');
        return ok({ ...view, hidden: true });
      }
      return ok(view);
    },
  } };
  const { container, click, close } = await mount(store, client, <HoldingsDesk {...props} toolbar={toolbar} />);
  const privacy = () => act(async () => toolbar.querySelector<HTMLButtonElement>('[data-testid="holding-privacy"]')!.click());
  const masked = () => {
    expect(container.textContent).not.toMatch(/12,345|1,234|100\.3659|123|原始名称/);
    expect(container.textContent).toContain('100%');
    if (state !== 'preview') expect(container.textContent).toContain('-10.00%');
  };
  try {
    expect(container.textContent).toContain('12,345');
    if (state === 'reprice') {
      await click('holding-refresh');
      await click('holding-reprice');
    }
    await privacy();
    expect(commands.at(-1)).toEqual({ action: 'privacy', hidden: true });
    masked();
    await act(async () => refresh.release());
    masked();
    await act(async () => hide.release());
    masked();
    if (state === 'failure') {
      await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="holding-notice"] button')!.click());
      masked();
    }
    await privacy();
    expect(commands.at(-1)).toEqual({ action: 'privacy', hidden: false });
    expect(container.textContent).toContain('12,345');
  } finally { await close(); }
});

it.each(['edited', 'unchanged', 'failure', 'retry'])('handles market-ask during session creation (%s)', async state => {
  const { MarketSide } = await import('./MarketSide');
  const { Simulate } = await import('react-dom/test-utils');
  const store = createStore();
  const session = { id: 'market', title: 'Market', status: 'idle' as const, createdAt: 1, updatedAt: 1, messageCount: 0 };
  let pending = gate();
  const createSession = mock(async () => {
    await pending.wait;
    return ok(session);
  });
  const client = { ...fallbackClient, kernel: { ...fallbackClient.kernel, createSession } };
  function Panel() {
    const [context, setContext] = React.useState(symbol);
    return <MarketSide aside={null} context={context}>
      <button data-testid="change-context" onClick={() => setContext('000001.SZ')}>切换</button>
    </MarketSide>;
  }
  const { container, button, click, close } = await mount(store, client, <Panel />);
  const input = container.querySelector<HTMLTextAreaElement>('[data-testid="market-ask"]')!;
  const edit = (value: string) => act(async () => {
    input.value = value;
    Simulate.change(input);
  });
  const notice = () => container.querySelector('form small')!.textContent;
  const initialNotice = notice();
  const draft = sessionDraftAtomFamily(session.id);
  const question = '  最近表现如何？  ';
  const followUp = '还有哪些风险？';
  try {
    await edit(question);
    await click('market-draft');
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(button('market-draft').disabled).toBe(true);
    expect(input.disabled || input.readOnly).toBe(false);
    if (state === 'edited') {
      await edit(followUp);
      await click('change-context');
      await click('market-draft');
      expect(createSession).toHaveBeenCalledTimes(1);
    }
    if (state === 'failure' || state === 'retry') {
      await act(async () => pending.reject(Error('Unavailable')));
      expect(store.get(sessionsAtom)).toEqual([]);
      expect(store.get(draft)).toBe('');
      expect(input.value).toBe(question);
      expect(notice()).toBe('新建会话失败，请重试。');
      expect(button('market-draft').disabled).toBe(false);
      if (state === 'failure') return;
      pending = gate();
      await click('market-draft');
    }
    await act(async () => pending.release());
    expect(createSession).toHaveBeenCalledTimes(state === 'retry' ? 2 : 1);
    expect(store.get(sessionsAtom)).toEqual([session]);
    expect(store.get(draft)).toBe(symbol + '\n' + question.trim());
    expect(input.value).toBe(state === 'edited' ? followUp : '');
    expect(notice()).toBe(initialNotice);
  } finally { await close(); }
});
