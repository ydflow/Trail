import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import { activeSymbolAtom, workspaceRefreshAtom } from '../../atoms';
import { fallbackClient, FinagentClientProvider } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { NewsView } from './NewsView';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

it('shows second-based publication times, sorts newest first, and reloads on refresh', async () => {
  const store = createStore();
  store.set(activeSymbolAtom, 'AAPL.US');
  const now = Math.floor(Date.now() / 1000);
  let requests = 0;
  const client = { ...fallbackClient, market: { ...fallbackClient.market, getNews: async () => {
    requests++;
    return { ok: true as const, data: [
      { id: 'older', title: 'Earlier story', summary: '', url: 'https://example.test/older', timestamp: now - 7200, symbols: [] },
      { id: 'latest', title: 'Latest story', summary: '', url: 'https://example.test/latest', timestamp: now - 300, symbols: [] },
    ] };
  } } };
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<TestI18n><Provider store={store}><FinagentClientProvider client={client}><NewsView /></FinagentClientProvider></Provider></TestI18n>);
    });
    expect(container.querySelector('li')?.textContent).toContain('Latest story');
    expect(container.textContent).toContain('5m ago');
    expect(container.textContent).not.toContain('57y');
    expect(container.querySelector('time')?.getAttribute('dateTime')).toBe(new Date((now - 300) * 1000).toISOString());
    await act(async () => { store.set(workspaceRefreshAtom, 1); });
    expect(requests).toBe(2);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

it('keeps the other stories when one publication time is out of range', async () => {
  const store = createStore();
  store.set(activeSymbolAtom, 'AAPL.US');
  const now = Math.floor(Date.now() / 1000);
  const client = { ...fallbackClient, market: { ...fallbackClient.market, getNews: async () => {
    return { ok: true as const, data: [
      { id: 'broken', title: 'Broken story', summary: '', url: 'https://example.test/broken', timestamp: 8640000000001, symbols: [] },
      { id: 'latest', title: 'Latest story', summary: '', url: 'https://example.test/latest', timestamp: now - 300, symbols: [] },
      { id: 'older', title: 'Earlier story', summary: '', url: 'https://example.test/older', timestamp: now - 7200, symbols: [] },
    ] };
  } } };
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<TestI18n><Provider store={store}><FinagentClientProvider client={client}><NewsView /></FinagentClientProvider></Provider></TestI18n>);
    });
    expect(container.textContent).toContain('Latest story');
    expect(container.textContent).toContain('Earlier story');
    expect(container.textContent).toContain('Broken story');
    const times = Array.from(container.querySelectorAll('li time'));
    expect(times).toHaveLength(3);
    expect(times[0]?.getAttribute('dateTime')).toBe(new Date((now - 300) * 1000).toISOString());
    expect(times[0]?.textContent).toBe('5m ago');
    expect(times[1]?.textContent).toBe('2h ago');
    expect(times[2]?.textContent).toBe('Unknown');
    expect(times[2]?.getAttribute('dateTime')).toBeNull();
  } finally { await act(async () => root.unmount()); container.remove(); }
});

it('ranks verified stories first and shows unverified times as unknown', async () => {
  const store = createStore();
  store.set(activeSymbolAtom, 'AAPL.US');
  const now = Math.floor(Date.now() / 1000);
  const client = { ...fallbackClient, market: { ...fallbackClient.market, getNews: async () => {
    return { ok: true as const, data: [
      { id: 'unverified', title: 'Unverified story', summary: '', url: 'https://example.test/unverified', timestamp: now - 60, timestampUnverified: true as const, symbols: [] },
      { id: 'known', title: 'Known story', summary: '', url: 'https://example.test/known', timestamp: now - 60, symbols: [] },
      { id: 'older', title: 'Earlier story', summary: '', url: 'https://example.test/older', timestamp: now - 7200, symbols: [] },
    ] };
  } } };
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<TestI18n><Provider store={store}><FinagentClientProvider client={client}><NewsView /></FinagentClientProvider></Provider></TestI18n>);
    });
    const items = Array.from(container.querySelectorAll('li'));
    expect(items.map((li) => li.querySelector('div')?.textContent)).toEqual(['Known story', 'Earlier story', 'Unverified story']);
    const times = Array.from(container.querySelectorAll('li time'));
    expect(times.map((time) => time.textContent)).toEqual(['1m ago', '2h ago', 'Unknown']);
    expect(times[2]?.getAttribute('dateTime')).toBeNull();
    expect(times[2]?.getAttribute('title')).toBe('Unknown');
  } finally { await act(async () => root.unmount()); container.remove(); }
});
