import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { Comparison } from '@finagent/core';
import { compareSymbolsAtom, withComparisonSymbols } from '../../atoms/compareAtoms';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { CompareWorkspace } from './CompareWorkspace';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

it('caps comparison at four distinct selections, including keyboard additions', () => {
  const quartet = ['600519.SH', '000858.SZ', '600036.SH', '601398.SH'];
  const add = (current: string[], symbol: string) => withComparisonSymbols(current, symbol, true);
  const current = quartet.reduce(add, [] as string[]);
  expect(current).toEqual(quartet);
  expect(add(current, '600000.SH')).toBe(current);
  const trio = withComparisonSymbols(current, quartet[0], false);
  expect(add(trio, trio[1])).toBe(trio);
  expect(add(trio, '600000.SH')).toEqual([...quartet.slice(1), '600000.SH']);
});

it('only shows results for the current selection, including after retry and removal', async () => {
  const store = createStore();
  const pair = ['AAPL.US', 'MSFT.US'];
  const trio = [...pair, 'NVDA.US'];
  store.set(compareSymbolsAtom, pair);
  const pending: Array<{ succeed: () => void; fail: () => void }> = [];
  const host = window as unknown as { electronAPI?: unknown };
  host.electronAPI = { compare: {
    build: (symbols: string[]) => new Promise((resolve) => {
      const data: Comparison = { symbols, rows: [], generatedAt: 1, errors: {} };
      pending.push({
        succeed: () => resolve({ ok: true, data }),
        fail: () => resolve({ ok: false }),
      });
    }),
  } };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const columns = () => Array.from(container.querySelectorAll('thead th')).slice(1).map((cell) => cell.textContent);
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}><CompareWorkspace /></Provider></TestI18n>));
    await act(async () => { store.set(compareSymbolsAtom, trio); });
    await act(async () => { pending[1]!.succeed(); });
    expect(columns()).toEqual(trio);
    await act(async () => { pending[0]!.succeed(); });
    expect(columns()).toEqual(trio);

    await act(async () => { store.set(compareSymbolsAtom, pair); });
    expect(columns()).toEqual([]);
    await act(async () => { pending[2]!.fail(); });
    expect(container.textContent).toContain('Comparison is unavailable');
    const retry = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Retry');
    await act(async () => { retry!.click(); });
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    await act(async () => { store.set(compareSymbolsAtom, [pair[0]!]); });
    await act(async () => { pending[3]!.succeed(); });
    expect(columns()).toEqual([]);
    expect(container.textContent).toContain('Add at least two symbols');
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete host.electronAPI;
  }
});
