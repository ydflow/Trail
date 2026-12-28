import { afterAll, beforeAll, expect, it, mock, setSystemTime } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import { parseCriteria } from '@finagent/core';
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
      for (const text of ['营收高于', '净利润低于', '营收高于十%', '净利润增长，营收高于', '营收高于－ ５％', '营收低于负５％']) {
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

it.each(['empty-cutoff', 'before-period', 'future-cutoff', 'empty-scope'] as const)(
  'blocks running or recording history under %s even after editing the query',
  async invalidCase => {
    setSystemTime(new Date('2026-11-10T04:00:00Z'));
    const { createRoot } = await import('react-dom/client');
    const { StatementStudy } = await import('./StatementStudy');
    const { screenAtom, historyAtom } = await import('./studyState');
    const store = createStore();
    store.set(historyAtom, []);
    store.set(screenAtom, {
      period: '2026-09-30',
      cutoff: '2026-11-05',
      scope: 'all',
      query: '',
      rules: parseCriteria('合同负债下降、销售收现增长'),
    });
    const study = mock(async () => ok([]));
    const client: FinagentClient = { ...fallbackClient, filings: {
      study,
      command: async () => { throw new Error('Unexpected filing command'); },
      drop: async () => { throw new Error('Unexpected upload'); },
    } };
    const toolbar = document.createElement('div');
    const container = document.createElement('div');
    const root = createRoot(container);
    const settle = () => act(async () => { await Promise.resolve(); });
    await act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={client}><StatementStudy {...props} toolbar={toolbar} /></FinagentClientProvider>
    </Provider>, 'zh-CN')));
    await settle();
    const button = (key: string) =>
      (container.querySelector<HTMLButtonElement>(`[data-testid="${key}"]`)
        ?? toolbar.querySelector<HTMLButtonElement>(`[data-testid="${key}"]`))!;
    const click = async (key: string) => {
      await act(async () => button(key).click());
      await settle();
    };
    const field = <T extends HTMLInputElement | HTMLSelectElement>(name: string) =>
      container.querySelector<T>(`[data-testid="study-${name}"]`)!;
    const setInput = async (name: string, value: string) => {
      await act(async () => {
        const el = field<HTMLInputElement>(name);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await settle();
    };
    const setSelect = async (name: string, value: string) => {
      await act(async () => {
        const el = field<HTMLSelectElement>(name);
        el.value = value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await settle();
    };
    const parse = () => act(async () => {
      field<HTMLInputElement>('query').form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    try {
      expect(field<HTMLSelectElement>('period').value).toBe('2026-09-30');
      expect(field<HTMLInputElement>('cutoff').value).toBe('2026-11-05');
      expect(study).toHaveBeenCalledTimes(1);
      expect(button('study-run').disabled).toBe(false);

      // Baseline: keeping valid date and scope executes the edited query and increments calls to 2.
      if (invalidCase === 'empty-cutoff') {
        await setInput('query', '营收高于10%');
        await click('study-run');
        expect(study).toHaveBeenCalledTimes(2);
        expect(store.get(historyAtom)).toHaveLength(1);
        store.set(historyAtom, []);
      }
      const baselineCalls = study.mock.calls.length;

      const applyInvalid = async () => {
        if (invalidCase === 'empty-cutoff') await setInput('cutoff', '');
        else if (invalidCase === 'before-period') await setInput('cutoff', '2026-09-29');
        else if (invalidCase === 'future-cutoff') await setInput('cutoff', '2026-11-11');
        else await setSelect('scope', 'SZ');
      };

      // Path 1: direct click on "筛选" after editing query under invalid condition.
      await applyInvalid();
      expect(button('study-run').disabled).toBe(true);
      expect(study).toHaveBeenCalledTimes(baselineCalls);

      const editedQuery = '合同负债降低17%，销售收现增长';
      await setInput('query', editedQuery);
      expect(button('study-run').disabled).toBe(true);
      await click('study-run');
      await click('study-history');
      expect(store.get(historyAtom)).toEqual([]);
      expect(container.querySelectorAll('[data-testid="study-restore"]')).toHaveLength(0);
      expect(study).toHaveBeenCalledTimes(baselineCalls);

      // Path 2: parse query independently while invalid, then fix condition and run.
      await parse();
      expect(store.get(screenAtom).rules).toEqual([
        { key: 'balance', op: '<', limit: -17 },
        { key: 'cash', op: '>', limit: 0 },
      ]);
      expect(button('study-run').disabled).toBe(true);
      expect(store.get(historyAtom)).toEqual([]);
      expect(study).toHaveBeenCalledTimes(baselineCalls);

      if (invalidCase === 'empty-scope') await setSelect('scope', 'SH');
      else await setInput('cutoff', '2026-11-05');

      expect(study).toHaveBeenCalledTimes(baselineCalls + 1);
      expect(button('study-run').disabled).toBe(false);

      await click('study-run');
      expect(study).toHaveBeenCalledTimes(baselineCalls + 2);
      const expectedScope = invalidCase === 'empty-scope' ? 'SH' : 'all';
      expect(store.get(historyAtom)).toEqual([{
        period: '2026-09-30',
        cutoff: '2026-11-05',
        scope: expectedScope,
        query: editedQuery,
        rules: [
          { key: 'balance', op: '<', limit: -17 },
          { key: 'cash', op: '>', limit: 0 },
        ],
      }]);

      await click('study-history');
      const restored = container.querySelectorAll<HTMLButtonElement>('[data-testid="study-restore"]');
      expect(restored).toHaveLength(1);
      expect(restored[0].textContent).toContain(expectedScope);
      expect(restored[0].textContent).toContain('2026-11-05');
      expect(restored[0].textContent).toContain('-17%');
    } finally {
      act(() => root.unmount());
      setSystemTime();
    }
  },
);

it('keeps study-run blocked while loading and allows retry when unavailable', async () => {
  setSystemTime(new Date('2026-11-10T04:00:00Z'));
  const { createRoot } = await import('react-dom/client');
  const { StatementStudy } = await import('./StatementStudy');
  const { screenAtom, historyAtom } = await import('./studyState');
  const store = createStore();
  store.set(historyAtom, []);
  store.set(screenAtom, {
    period: '2026-09-30',
    cutoff: '2026-11-05',
    scope: 'all',
    query: '',
    rules: parseCriteria('合同负债下降、销售收现增长'),
  });
  let resolveStudy!: (v: ReturnType<typeof ok<never[]>>) => void;
  let rejectStudy!: (err: Error) => void;
  const study = mock(() => new Promise<ReturnType<typeof ok<never[]>>>((resolve, reject) => {
    resolveStudy = resolve;
    rejectStudy = reject;
  }));
  const client: FinagentClient = { ...fallbackClient, filings: {
    study,
    command: async () => { throw new Error('Unexpected filing command'); },
    drop: async () => { throw new Error('Unexpected upload'); },
  } };
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<Provider store={store}>
    <FinagentClientProvider client={client}><StatementStudy {...props} toolbar={null} /></FinagentClientProvider>
  </Provider>, 'zh-CN')));
  const button = (key: string) => container.querySelector<HTMLButtonElement>(`[data-testid="${key}"]`)!;
  const query = container.querySelector<HTMLInputElement>('[data-testid="study-query"]')!;
  const fill = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(query, value);
    query.dispatchEvent(new Event('input', { bubbles: true }));
  });
  try {
    expect(study).toHaveBeenCalledTimes(1);
    expect(button('study-run').disabled).toBe(true);
    await fill('营收高于10%');
    expect(button('study-run').disabled).toBe(true);
    await act(async () => button('study-run').click());
    expect(store.get(historyAtom)).toEqual([]);
    expect(study).toHaveBeenCalledTimes(1);

    await act(async () => { rejectStudy(new Error('unavailable')); });
    expect(button('study-run').disabled).toBe(false);
    await act(async () => button('study-run').click());
    expect(study).toHaveBeenCalledTimes(2);
    expect(store.get(historyAtom)).toHaveLength(1);
    expect(store.get(historyAtom)[0].query).toBe('营收高于10%');
    await act(async () => { resolveStudy(ok([])); });
    expect(button('study-run').disabled).toBe(false);
  } finally {
    act(() => root.unmount());
    setSystemTime();
  }
});
