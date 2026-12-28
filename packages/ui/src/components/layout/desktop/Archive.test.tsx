import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { ArchiveItem } from '@finagent/core';
import type { SupportedLocale } from '@finagent/i18n';
import { FinagentClientProvider, fallbackClient } from '../../../client';
import { withI18n } from '../../../test/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

type Request = { action: string; symbol?: string; group?: string };
type Reply = { ok: true; data: object } | { ok: false; error: { code: string; message: string } };
const ok: Reply = { ok: true, data: {} };
const refused: Reply = { ok: false, error: { code: 'REVIEW_FAILED', message: 'Review' } };

const report = (symbol: string, generatedAt: number, group = '') => ({
  id: 'report-' + symbol, symbol, generatedAt, group, pending: 0,
}) as ArchiveItem;

async function mount(archive: ArchiveItem[], reply: (request: Request) => Promise<Reply> = async () => ok) {
  const { createRoot } = await import('react-dom/client');
  const { Archive } = await import('./Archive');
  const saved: Request[] = [];
  const client = { ...fallbackClient, research: {
    ...fallbackClient.research!,
    review: async (request: Request) => {
      if (request.action !== 'group') return refused;
      saved.push(request);
      return reply(request);
    },
  } } as unknown as typeof fallbackClient;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const store = createStore();
  const render = (items: ArchiveItem[]) => act(async () => root.render(withI18n(<Provider store={store}>
    <FinagentClientProvider client={client}>
      <Archive index={{ versions: items, reports: [], runs: [], archive: items, reviews: 0, loading: false, incomplete: false }}
        names={{}} aside={null} company="000001.SZ"/>
    </FinagentClientProvider>
  </Provider>, 'zh-CN')));
  const find = <T extends HTMLElement>(id: string) => container.querySelector<T>('[data-testid="' + id + '"]')!;
  const set = (node: HTMLElement, value: string, event: string) => act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')!.set!.call(node, value);
    node.dispatchEvent(new Event(event, { bubbles: true }));
  });
  await render(archive);
  return {
    saved, render, find,
    form: () => container.querySelector('form'),
    shown: () => container.querySelector('.ar-card')!.textContent,
    alert: () => container.querySelector('form [role="alert"]'),
    click: (id: string) => act(async () => find(id).click()),
    type: (value: string) => set(find('archive-name'), value, 'input'),
    sort: (value: string) => set(container.querySelector<HTMLElement>('nav select')!, value, 'change'),
    async close() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

const maotai = report('600519.SH', 2);
const catl = report('300750.SZ', 1);

it('saves a group for the company it was opened for after sorting shows another one', async () => {
  const view = await mount([maotai, catl]);
  try {
    expect(view.shown()).toContain('600519.SH');
    await view.click('archive-group');
    await view.type('白酒');
    await view.sort('company');
    expect(view.shown()).toContain('300750.SZ');
    expect(view.form()!.textContent).toContain('600519.SH');
    expect(view.form()!.textContent).not.toContain('300750.SZ');
    await view.click('archive-apply');
    expect(view.saved).toEqual([{ action: 'group', symbol: '600519.SH', group: '白酒' }]);
    expect(view.form()).toBeNull();
  } finally { await view.close(); }
});

it('keeps the edited company when a refresh puts a newer report first', async () => {
  const view = await mount([maotai, catl]);
  try {
    await view.click('archive-group');
    await view.type('白酒');
    await view.render([report('000858.SZ', 3), maotai, catl]);
    expect(view.shown()).toContain('000858.SZ');
    await view.click('archive-apply');
    expect(view.saved).toEqual([{ action: 'group', symbol: '600519.SH', group: '白酒' }]);
  } finally { await view.close(); }
});

it('renames and clears a group, and starts the next company without the cancelled input', async () => {
  const view = await mount([report('600519.SH', 2, '白酒'), report('300750.SZ', 1, '电池')]);
  try {
    await view.click('archive-group');
    expect(view.find<HTMLInputElement>('archive-name').value).toBe('白酒');
    await view.type('消费');
    await view.click('archive-apply');
    await view.click('archive-group');
    await view.type('');
    await view.click('archive-apply');
    await view.click('archive-group');
    await view.type('不保存');
    await view.click('archive-group');
    expect(view.form()).toBeNull();
    await view.sort('company');
    await view.click('archive-group');
    expect(view.find<HTMLInputElement>('archive-name').value).toBe('电池');
    await view.click('archive-apply');
    expect(view.saved.map(({ symbol, group }) => [symbol, group])).toEqual([
      ['600519.SH', '消费'], ['600519.SH', ''], ['300750.SZ', '电池'],
    ]);
  } finally { await view.close(); }
});

it('a late reply neither closes nor marks the edit of another company', async () => {
  for (const reply of [ok, refused]) {
    let answer!: (value: Reply) => void;
    const view = await mount([maotai, catl], () => new Promise(resolve => { answer = resolve; }));
    try {
      await view.click('archive-group');
      await view.type('白酒');
      await view.click('archive-apply');
      await view.click('archive-group');
      await view.sort('company');
      await view.click('archive-group');
      await view.type('电池');
      await act(async () => answer(reply));
      expect(view.form()!.textContent).toContain('300750.SZ');
      expect(view.find<HTMLInputElement>('archive-name').value).toBe('电池');
      expect(view.alert()).toBeNull();
    } finally { await view.close(); }
  }
});

it('shows a refused save and forgets it once another edit starts', async () => {
  const view = await mount([maotai, catl], async () => refused);
  try {
    await view.click('archive-group');
    await view.click('archive-apply');
    expect(view.alert()).toBeTruthy();
    await view.click('archive-group');
    await view.click('archive-group');
    expect(view.alert()).toBeNull();
  } finally { await view.close(); }
});

async function mountIndex(locale: SupportedLocale, archive: ArchiveItem[], events: object[] = []) {
  const { createRoot } = await import('react-dom/client');
  const { Archive } = await import('./Archive');
  const { useResearchIndex } = await import('./useDesktopData');
  const reply = async (data: object) => ({ ok: true, data });
  const client = { ...fallbackClient,
    thesis: { ...fallbackClient.thesis, list: () => reply([{ id: 'thesis', symbol: 'AAPL.US', updatedAt: 2, lastReviewedAt: 1 }]) },
    research: { ...fallbackClient.research!,
      listRuns: () => reply([]),
      listReportVersions: () => reply(archive),
      getReport: ({ reportId }: { reportId: string }) => reply(archive.find(v => v.id === reportId)!),
      review: async ({ action }: Request) => action === 'index' ? reply({ index: archive }) : refused,
      tracking: () => reply({ rules: [], events }),
    },
  } as unknown as typeof fallbackClient;
  function Page() {
    const index = useResearchIndex();
    return <><output>{index.reviews}</output><Archive index={index} names={{}} aside={null} company=""/></>;
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<Provider store={createStore()}>
    <FinagentClientProvider client={client}><Page/></FinagentClientProvider>
  </Provider>, locale)));
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  return {
    find,
    total: () => container.querySelector('output')!.textContent,
    status: () => find('desktop-list-archive')!.querySelector('[role="status"]')?.textContent,
    listed: () => Array.from(find('desktop-list-archive')!.querySelectorAll<HTMLElement>('[data-report-id]'), v => v.dataset.reportId),
    click: (node: HTMLElement) => act(async () => node.click()),
    async close() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

for (const [locale, tab, none, start] of [
  ['zh-CN', '待复核', '当前筛选下没有待复核的报告', '把每次研究留作对照'],
  ['en-US', 'Pending', 'No reports pending review match these filters', 'Keep your research for comparison'],
] as const) {
  it(`leaves thesis reviews out of the pending tab (${locale})`, async () => {
    const view = await mountIndex(locale, [maotai, catl]);
    try {
      expect(view.total()).toBe('1');
      expect(view.find('archive-pending')!.textContent).toBe(tab + ' 0');
      expect(view.listed()).toEqual([maotai.id, catl.id]);
      await view.click(view.find('archive-pending')!);
      expect(view.listed()).toEqual([]);
      expect(view.status()).toBe(none);
      await view.click(view.find('desktop-list-archive')!.querySelector('button')!);
      expect(view.listed()).toEqual([maotai.id, catl.id]);
    } finally { await view.close(); }
  });

  it(`counts report reviews and their open disclosures in the pending tab (${locale})`, async () => {
    const event = { symbol: catl.symbol, reportId: catl.id, next: {} };
    const view = await mountIndex(locale, [report('000858.SZ', 3), { ...maotai, pending: 2 }, catl], [
      { ...event, id: 'open' }, { ...event, id: 'decided', decision: { reportId: catl.id, at: 1 } },
    ]);
    try {
      expect(view.total()).toBe('4');
      expect(view.find('archive-pending')!.textContent).toBe(tab + ' 3');
      await view.click(view.find('archive-pending')!);
      expect(view.listed()).toEqual([maotai.id, catl.id]);
    } finally { await view.close(); }
  });

  it(`keeps the start card without any report (${locale})`, async () => {
    const view = await mountIndex(locale, []);
    try {
      expect(view.total()).toBe('1');
      expect(view.find('archive-pending')).toBeNull();
      expect(view.find('archive-start')!.textContent).toContain(start);
    } finally { await view.close(); }
  });
}
