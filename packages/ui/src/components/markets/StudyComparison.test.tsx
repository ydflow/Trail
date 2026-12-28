import { afterAll, afterEach, beforeAll, beforeEach, expect, it, setSystemTime, spyOn } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createStore, Provider } from 'jotai';
import type { StudyRow } from '@finagent/core';
import { desktopPageAtom } from '../../atoms';
import { compareSymbolsAtom } from '../../atoms/compareAtoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { i18nInstance, TestI18n } from '../../test/testI18n';
import { supplementAtom } from '../layout/desktop/NewResearch';
import { ComparisonArchive, StudyComparison } from './StudyComparison';
import { comparisonsAtom, screenAtom, type StudyFields } from './studyState';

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

async function renderComparison(studyClient = client) {
  const store = createStore();
  store.set(desktopPageAtom, 'compare');
  store.set(compareSymbolsAtom, symbols);
  store.set(screenAtom, { ...store.get(screenAtom), period, cutoff: historicalCutoff });
  const set = spyOn(store, 'set');
  const toolbar = document.createElement('div');
  const render = async (archive = false) => {
    await act(async () => {
      root.render(<TestI18n><Provider store={store}><FinagentClientProvider client={studyClient}>
        {archive ? <ComparisonArchive /> :
          <StudyComparison aside={null} toolbar={toolbar} watchlist={[]} names={{}} series={{}}
            index={{ versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false }} />}
      </FinagentClientProvider></Provider></TestI18n>);
    });
  };
  await render();
  const archive = toolbar.querySelector<HTMLButtonElement>('[data-testid="study-archive"]')!;
  const reopen = async (otherTab = 'earn') => {
    await click(otherTab);
    await render(true);
    store.set(desktopPageAtom, 'archive');
    store.set(compareSymbolsAtom, [...symbols].reverse());
    store.set(screenAtom, { ...store.get(screenAtom), period: '2025-06-30', cutoff: today });
    await click('reopen');
    expect(store.get(desktopPageAtom)).toBe('compare');
    expect(store.get(compareSymbolsAtom)).toEqual(symbols);
    expect(store.get(screenAtom)).toMatchObject({ period, cutoff: historicalCutoff });
    await render();
  };
  const start = () => Array.from(container.querySelectorAll<HTMLButtonElement>('[data-testid="study-start"]'));
  const changeCutoff = async (cutoff: string) => {
    await act(async () => { store.set(screenAtom, { ...store.get(screenAtom), cutoff }); });
  };
  return { store, set, start, changeCutoff, archive, reopen };
}

it('asks the host for today and keeps the Shanghai end of day for historical comparisons', async () => {
  const requests: unknown[] = [];
  const { changeCutoff } = await renderComparison({
    ...client,
    filings: { ...client.filings!, study: async input => {
      requests.push(input.cutoffMs);
      return { ok: true, data: rows };
    } },
  });
  await changeCutoff(today);
  expect(requests).toEqual([Date.parse(historicalCutoff+'T23:59:59.999+08:00'), 'now']);
});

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

async function click(id: string) {
  await act(async () => { container.querySelector<HTMLButtonElement>(`[data-testid="study-${id}"]`)!.click(); });
}

function checkView(tab: string, fields: StudyFields) {
  const labels = fields.map(field => i18nInstance().t('markets.' + field));
  expect(container.querySelector('nav [aria-pressed="true"]')?.getAttribute('data-testid')).toBe('study-' + tab);
  expect(Array.from(container.querySelectorAll('tbody tr td:first-child'), cell => cell.textContent).slice(0, 2)).toEqual(labels);
  expect(container.querySelector('[data-testid="context-chip"]')?.getAttribute('title')).toBe(
    symbols.join(' + ') + ' · ' + period + ' / ' + historicalCutoff + ' · ' + labels.join(' / '));
  if (tab === 'custom') {
    expect(Array.from(container.querySelectorAll<HTMLSelectElement>('select'), el => el.value).slice(-2)).toEqual(fields);
  }
}

it.each([
  ['trend', ['balance', 'cash']],
  ['earn', ['revenue', 'profit']],
  ['custom', ['operating', 'cash']],
  ['custom', ['balance', 'cash']],
] as ['trend' | 'earn' | 'custom', StudyFields][])('reopens %s with its saved metrics %j', async (tab, fields) => {
  const { store, archive, reopen } = await renderComparison();
  if (tab !== 'trend') await click(tab);
  if (fields[0] === 'operating') {
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="' + i18nInstance().t('markets.custom') + '1"]')!;
    act(() => {
      select.value = 'operating';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  checkView(tab, fields);
  act(() => archive.click());
  expect(store.get(comparisonsAtom)[0]).toMatchObject({ period, cutoff: historicalCutoff, symbols, fields });
  await reopen(tab === 'earn' ? 'trend' : 'earn');
  checkView(tab, fields);
  expect(store.get(comparisonsAtom)[0].tab).toBe(tab);
});

it('opens legacy fields as custom even when they match a preset', async () => {
  const { store, reopen } = await renderComparison();
  store.set(comparisonsAtom, [{ period, cutoff: historicalCutoff, symbols, fields: ['balance', 'cash'] }]);
  await reopen();
  checkView('custom', ['balance', 'cash']);
});

it.each(['value', 'policy'])('does not archive hidden metrics on %s', async tab => {
  const { store, archive } = await renderComparison();
  await click(tab);
  expect(archive.disabled).toBe(true);
  act(() => archive.click());
  expect(store.get(comparisonsAtom)).toEqual([]);
  expect(container.querySelector('[data-testid="context-chip"]')?.textContent).not.toContain(i18nInstance().t('markets.balance'));
  await click('earn');
  expect(archive.disabled).toBe(false);
  checkView('earn', ['revenue', 'profit']);
});
