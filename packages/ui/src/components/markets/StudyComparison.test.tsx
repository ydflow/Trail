import { afterAll, afterEach, beforeAll, beforeEach, expect, it, setSystemTime, spyOn } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createStore, Provider } from 'jotai';
import type { StudyRow } from '@finagent/core';
import { desktopPageAtom } from '../../atoms';
import { compareSymbolsAtom } from '../../atoms/compareAtoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { supplementAtom } from '../layout/desktop/NewResearch';
import { StudyComparison } from './StudyComparison';
import { screenAtom } from './studyState';

const symbols = ['600519.SH', '300750.SZ'];
const period = '2025-09-30';
const historicalCutoff = '2025-10-31';
const today = '2025-11-01';
const now = new Date('2025-11-01T04:00:00Z');
const ref = { documentId: 'test-document', segmentId: 'test-segment' };
const rows: StudyRow[] = symbols.map(symbol => ({
  symbol,
  series: [{
    period, cash: {}, operating: {}, revenue: {}, profit: {},
    balance: { current: {
      ref, period, version: 'test-version', published: historicalCutoff,
      page: 1, field: 'balance', value: '123', unit: 'CNY',
    } },
  }],
}));
const client: FinagentClient = {
  ...fallbackClient,
  filings: {
    study: async () => ({ ok: true, data: rows }),
    command: async () => { throw new Error('Unexpected filing command'); },
    drop: async () => { throw new Error('Unexpected file upload'); },
  },
};

let restoreDom: () => void;
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => restoreDom());
beforeEach(() => {
  setSystemTime(now);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setSystemTime();
});

async function renderComparison() {
  const store = createStore();
  store.set(desktopPageAtom, 'compare');
  store.set(compareSymbolsAtom, symbols);
  store.set(screenAtom, { ...store.get(screenAtom), period, cutoff: historicalCutoff });
  const set = spyOn(store, 'set');
  await act(async () => {
    root.render(<TestI18n><Provider store={store}><FinagentClientProvider client={client}>
      <StudyComparison aside={null} toolbar={null} watchlist={[]} names={{}} series={{}}
        index={{ versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false }} />
    </FinagentClientProvider></Provider></TestI18n>);
  });
  const start = () => Array.from(container.querySelectorAll<HTMLButtonElement>('[data-testid="study-start"]'));
  const changeCutoff = async (cutoff: string) => {
    await act(async () => { store.set(screenAtom, { ...store.get(screenAtom), cutoff }); });
  };
  return { store, set, start, changeCutoff };
}

it('blocks starting research when the cutoff is empty or outside the allowed range', async () => {
  const { store, set, start, changeCutoff } = await renderComparison();
  expect(start()[0].disabled).toBe(false);
  for (const invalid of ['', '2025-09-29', '2025-11-02']) {
    await changeCutoff(invalid);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('check the cutoff');
    expect(start()).toHaveLength(2);
    expect(start().every(button => button.disabled)).toBe(true);
    act(() => start().forEach(button => button.click()));
    expect(store.get(desktopPageAtom)).toBe('compare');
    expect(set.mock.calls.some(([atom]) => atom === supplementAtom)).toBe(false);
  }
});

it.each([
  [historicalCutoff, '2025-11-01T00:00'],
  [today, undefined],
])('starts research after restoring %s with the original cutoff and filing references', async (cutoff, expected) => {
  const { set, start, changeCutoff } = await renderComparison();
  await changeCutoff('');
  await changeCutoff(cutoff);
  expect(start()[0].disabled).toBe(false);
  act(() => start()[0].click());
  expect(set.mock.calls.find(([atom]) => atom === supplementAtom)?.slice(1)).toEqual([
    symbols[0], expect.any(String), { cutoff: expected, filingRefs: [ref] },
  ]);
});
