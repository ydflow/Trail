import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createStore, Provider } from 'jotai';
import { WorkspaceTopbar } from './WorkspaceTopbar';
import { ThemeProvider } from './ThemeProvider';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { activeSymbolAtom, agentPanelVisibleAtom, navSectionAtom, watchlistAtom, workspaceRefreshAtom } from '../../atoms';
import { demoQuote } from '../../demo/demoData';
import { installHappyDom } from '../../test/setupHappyDom';
import { I18nextProvider, makeTestI18n } from '../../test/i18nTest';

let restore: (() => void) | undefined;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore?.());

describe('WorkspaceTopbar controls', () => {
  it('switches themes, toggles the assistant, and refreshes data without reloading the app', async () => {
    const store = createStore();
    store.set(navSectionAtom, 'watchlist');
    store.set(activeSymbolAtom, 'AAPL.US');
    store.set(agentPanelVisibleAtom, true);
    window.localStorage.setItem('trail.theme', 'light');
    const requested: string[] = [];
    const liveSymbols = new Set<string>();
    const client = { ...fallbackClient, market: { ...fallbackClient.market, getQuote: async (symbol: string) => {
      requested.push(symbol);
      const quote = liveSymbols.has(symbol) ? demoQuote(symbol) : null;
      if (quote) return { ok: true as const, data: quote };
      return { ok: false as const, error: { code: 'OFFLINE', message: 'offline test' } };
    } } };
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(
      <Provider store={store}><I18nextProvider i18n={makeTestI18n('zh-CN')}><FinagentClientProvider client={client}><ThemeProvider><WorkspaceTopbar /></ThemeProvider></FinagentClientProvider></I18nextProvider></Provider>
    ));
    const button = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement;
    await act(async () => button('workspace-theme-toggle').click());
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem('trail.theme')).toBe('dark');
    await act(async () => button('workspace-theme-toggle').click());
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    await act(async () => button('workspace-agent-toggle').click());
    expect(store.get(agentPanelVisibleAtom)).toBe(false);
    await act(async () => button('workspace-agent-toggle').click());
    expect(store.get(agentPanelVisibleAtom)).toBe(true);
    await act(async () => { button('workspace-refresh').click(); });
    expect(requested).toEqual(['AAPL.US']);
    expect(store.get(workspaceRefreshAtom)).toBe(1);
    expect(button('workspace-refresh').disabled).toBe(false);
    const status = () => container.querySelector('[role="status"]')?.textContent;
    expect(status()).toBe('报价未更新，可重试');
    expect(container.querySelector('[role="status"]')?.classList.contains('sr-only')).toBe(false);
    liveSymbols.add('AAPL.US');
    await act(async () => { button('workspace-refresh').click(); });
    expect(status()).toBe('报价已更新');
    await act(async () => {
      store.set(activeSymbolAtom, null);
      store.set(watchlistAtom, ['AAPL.US', 'TSLA.US']);
    });
    expect(status()).toBe('');
    await act(async () => { button('workspace-refresh').click(); });
    expect(status()).toBe('部分数据未更新');
    await act(async () => store.set(navSectionAtom, 'today'));
    await act(async () => { button('workspace-refresh').click(); });
    expect(status()).toBe('部分数据未更新');
    await act(async () => store.set(navSectionAtom, 'alerts'));
    await act(async () => { button('workspace-refresh').click(); });
    expect(status()).toBe('未能更新，可重试');
    await act(async () => store.set(navSectionAtom, 'research'));
    expect(button('workspace-refresh')).toBeNull();
    expect(container.querySelector('nav')).toBeNull();
    expect(container.textContent).toContain('研究');
    await act(async () => root.unmount());
  });
});
