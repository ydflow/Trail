import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const symbol = '600519.SH';
const props = {
  index: { versions: null, reports: null, runs: null, reviews: null, loading: false, incomplete: false, archive: [] },
  names: {}, watchlist: [symbol], series: {}, aside: null,
};
const ok = <T,>(data: T) => ({ ok: true as const, data });

it.each(['zh-CN', 'en-US'] as const)('keeps edited criteria through save, history and restore (%s)', async locale => {
  const { createRoot } = await import('react-dom/client');
  const { StatementStudy } = await import('./StatementStudy');
  const { screenAtom, screensAtom, historyAtom } = await import('./studyState');
  const store = createStore();
  const toolbar = document.createElement('div');
  const client: FinagentClient = { ...fallbackClient, filings: {
    study: async () => ok([]),
    command: async () => { throw new Error('Unexpected filing command'); },
    drop: async () => { throw new Error('Unexpected upload'); },
  } };
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<Provider store={store}>
    <FinagentClientProvider client={client}><StatementStudy {...props} toolbar={toolbar} /></FinagentClientProvider>
  </Provider>, locale)));
  const click = (key: string) => act(async () => container.querySelector<HTMLButtonElement>('[data-testid="' + key + '"]')!.click());
  const input = (name: string) => container.querySelector<HTMLInputElement>(`[data-testid="study-${name}"]`)!;
  const parse = () => act(async () => { input('query').form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  const fill = (name: string, value: string) => act(async () => {
    const field = input(name);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  try {
    await fill('query', '营收高于10%');
    await parse();
    expect(input('limit').value).toBe('10');
    expect(input('query').value).toBe('营收高于10%');
    await fill('limit', '25');
    await act(async () => toolbar.querySelector<HTMLButtonElement>('[data-testid="study-save"]')!.click());
    const [saved] = store.get(screensAtom);
    expect(saved.rules).toEqual([{ key: 'revenue', op: '>', limit: 25 }]);
    expect(saved.query).toContain('25%');
    await click('study-run');
    expect(store.get(historyAtom)[0]).toEqual(saved);
    for (const entry of [saved, { ...saved, query: '营收高于10%' }]) {
      await fill('query', '净利润低于5%');
      await parse();
      act(() => store.set(screensAtom, [entry]));
      await click('study-saved');
      await click('study-restore');
      expect(input('query').value).toContain('25%');
      await parse();
      expect(store.get(screenAtom)).toEqual(saved);
      expect(input('limit').value).toBe('25');
    }
    const [metric, operator] = Array.from(container.querySelectorAll<HTMLSelectElement>('.mk-criterion select'));
    for (const [field, value] of [[operator, '<'], [metric, 'profit']] as const) {
      await act(async () => {
        field.value = value;
        field.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    expect(input('query').value).toBe(locale === 'zh-CN' ? '净利润同比 < 25%' : 'Net profit YoY < 25%');
    await fill('query', '营收高于30%');
    await parse();
    expect(input('limit').value).toBe('30');
  } finally { act(() => root.unmount()); }
});

it('keeps the applied rules and records nothing when a threshold is missing', async () => {
  const { createRoot } = await import('react-dom/client');
  const { StatementStudy } = await import('./StatementStudy');
  const { screenAtom, historyAtom } = await import('./studyState');
  const store = createStore();
  let reads = 0;
  const client: FinagentClient = { ...fallbackClient, filings: {
    study: async () => { reads++; return ok([]); },
    command: async () => { throw new Error('Unexpected filing command'); },
    drop: async () => { throw new Error('Unexpected upload'); },
  } };
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<Provider store={store}>
    <FinagentClientProvider client={client}><StatementStudy {...props} toolbar={null} /></FinagentClientProvider>
  </Provider>, 'zh-CN')));
  const click = (key: string) => act(async () => container.querySelector<HTMLButtonElement>(`[data-testid="${key}"]`)!.click());
  const query = container.querySelector<HTMLInputElement>('[data-testid="study-query"]')!;
  const fill = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(query), 'value')!.set!.call(query, value);
    query.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // “解析条件” submits the form, “筛选” is a button of its own.
  const submit = {
    'study-parse': () => act(async () => { query.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }),
    'study-run': () => click('study-run'),
  };
  try {
    await fill('营收高于20%');
    await click('study-run');
    const applied = store.get(screenAtom);
    const recorded = store.get(historyAtom);
    expect(applied.rules).toEqual([{ key: 'revenue', op: '>', limit: 20 }]);
    const before = reads;
    for (const send of Object.values(submit)) {
      for (const text of ['营收高于', '净利润低于', '营收高于十%', '净利润增长，营收高于']) {
        await fill(text);
        expect(container.querySelector('[role="alert"]')).toBeNull();
        await send();
        expect(container.querySelector('[role="alert"]')?.textContent).toContain('数值');
        expect(query.value).toBe(text);
        expect(store.get(screenAtom)).toEqual(applied);
        expect(store.get(historyAtom)).toEqual(recorded);
      }
    }
    expect(reads).toBe(before);
    for (const [send, text, limit] of [[submit['study-parse'], '营收高于１５％', 15], [submit['study-run'], '营收高于0%', 0]] as const) {
      await fill(text);
      await send();
      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(store.get(screenAtom).rules).toEqual([{ key: 'revenue', op: '>', limit }]);
    }
    expect(store.get(historyAtom)[0].query).toBe('营收高于0%');
  } finally { act(() => root.unmount()); }
});
