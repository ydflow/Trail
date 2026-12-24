import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { ResearchReport } from '@finagent/core';
import { activeSymbolAtom, desktopPageAtom, selectedReportAtom, workspaceRefreshAtom } from '../../../atoms';
import { withI18n } from '../../../test/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';
import { GraphStart } from './GraphStart';
import type { DesktopIndex } from './useDesktopData';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const empty: DesktopIndex = {
  reports: [], runs: [], versions: [], reviews: 0, loading: false, incomplete: false,
};

it('distinguishes loading, an incomplete archive, a missing pinned report and a failed comparison', async () => {
  const node = document.createElement('div');
  const root = createRoot(node);
  const store = createStore();
  let comparisonRetries = 0;
  const render = (index: DesktopIndex, failed = false) => act(async () => {
    root.render(withI18n(<Provider store={store}>
      <GraphStart index={index} failed={failed} retry={() => comparisonRetries++}/>
    </Provider>, 'zh-CN'));
  });
  try {
    await render({ ...empty, loading: true });
    expect(node.querySelector('[role=status]')?.textContent).toContain('读取');
    expect(node.querySelector('[data-testid=graph-start]')).toBeNull();
    await render({ ...empty, incomplete: true });
    expect(node.querySelector('[role=alert]')?.textContent).toContain('无法读取研究档案');
    await act(async () => node.querySelector('button')!.click());
    expect(store.get(workspaceRefreshAtom)).toBe(1);
    await act(async () => {
      store.set(activeSymbolAtom, '600519.SH');
      store.set(selectedReportAtom, { symbol: '600519.SH', reportId: 'missing' });
    });
    await render(empty);
    expect(node.textContent).toContain('所选报告版本暂不可用');
    expect(node.querySelector('[data-testid=graph-start-research]')).toBeNull();
    await render(empty, true);
    await act(async () => node.querySelector('button')!.click());
    expect(comparisonRetries).toBe(1);
    expect(store.get(workspaceRefreshAtom)).toBe(1);
  } finally { await act(async () => root.unmount()); }
});

it('keeps the current company until the user chooses a specific saved graph', async () => {
  const node = document.createElement('div');
  const root = createRoot(node);
  const store = createStore();
  const saved = { id: 'saved', symbol: '300750.SZ', generatedAt: 1, summary: 'prior' } as ResearchReport;
  store.set(activeSymbolAtom, '600519.SH');
  store.set(desktopPageAtom, 'graph');
  try {
    await act(async () => root.render(withI18n(<Provider store={store}>
      <GraphStart index={{ ...empty, reports: [saved] }} failed={false} retry={() => {}}/>
    </Provider>, 'zh-CN')));
    expect(node.textContent).toContain('600519.SH 还没有研究报告');
    const other = node.querySelector<HTMLButtonElement>('[data-testid=graph-recent] button')!;
    expect(other.textContent).toContain('300750.SZ');
    expect(store.get(activeSymbolAtom)).toBe('600519.SH');
    await act(async () => other.click());
    expect(store.get(activeSymbolAtom)).toBe(saved.symbol);
    expect(store.get(selectedReportAtom)).toEqual({ symbol: saved.symbol, reportId: saved.id });
    expect(store.get(desktopPageAtom)).toBe('graph');
  } finally { await act(async () => root.unmount()); }
});
