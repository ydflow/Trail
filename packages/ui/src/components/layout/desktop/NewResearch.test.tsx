import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { ResearchRequestV1, ResearchStartInput } from '@finagent/core';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../../client';
import { withI18n } from '../../../test/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

it('resumes an existing time-limited draft without replacing its ticker, question or cutoff with the example', async () => {
  const { createRoot } = await import('react-dom/client');
  const { NewResearch, sampleResearchAtom, supplementAtom } = await import('./NewResearch');
  const store = createStore();
  const cutoff = '2025-11-06T15:00';
  const question = '核对当时已经披露的原文';
  expect(store.set(supplementAtom, '600519.SH', question, { cutoff })).toBe(true);
  expect(store.get(sampleResearchAtom)).toBe(true);
  store.set(sampleResearchAtom, '示例问题');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const field = (id: string) => container.querySelector<HTMLInputElement>('[data-testid="entry-' + id + '"]')!;
  try {
    await act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={fallbackClient}>
        <NewResearch index={{ reports: [], runs: [], versions: [], reviews: 0, loading: false, incomplete: false }}
          names={{}} watchlist={[]} series={{}} />
      </FinagentClientProvider>
    </Provider>, 'zh-CN')));
    expect(!!field('guide')).toBe(false);
    expect(field('ticker').value).toBe('600519.SH');
    expect(field('question').value).toBe(question);
    await act(async () => field('date').click());
    expect(field('cutoff').value).toBe(cutoff);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('opens offline input tools, refuses an empty ticker and previews the suggested mode without starting a run', async () => {
  const { createRoot } = await import('react-dom/client');
  const { NewResearch } = await import('./NewResearch');
  const previews: ResearchRequestV1[] = [];
  const client = { ...fallbackClient, research: {
    ...fallbackClient.research!,
    preview: async (input: ResearchRequestV1) => {
      previews.push(input);
      return { ok: false as const, error: { code: 'RESEARCH_REQUEST_INVALID', message: 'Review' } };
    },
  } };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const element = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]')!;
  const fill = (id: string, value: string) => act(async () => {
    const node = element(id);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')!.set!.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  try {
    const store = createStore();
    await act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={client}>
        <NewResearch index={{ reports: [], runs: [], versions: [], reviews: 0, loading: false, incomplete: false }}
          names={{ '600519.SH': '贵州茅台' }} watchlist={['600519.SH']} series={{}} />
      </FinagentClientProvider>
    </Provider>, 'zh-CN')));
    expect(element('entry-mic')).toBeTruthy();
    expect(element('entry-attachment')).toBeTruthy();
    await act(async () => element('entry-mic').click());
    expect(element('entry-voice-status').textContent).toContain('键盘');
    await fill('entry-ticker', '');
    await fill('entry-question', '合同负债下降，能说明终端需求走弱吗？');
    await act(async () => element('entry-submit').click());
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    expect(previews).toHaveLength(0);
    await fill('entry-ticker', '600519.sh');
    await act(async () => element('entry-preview').click());
    expect(previews).toHaveLength(1);
    expect(previews[0]).toMatchObject({
      symbol: '600519.SH', question: '合同负债下降，能说明终端需求走弱吗？',
      mode: 'debate', permissions: { personalNotes: false, externalModel: false, portfolio: false },
    });
    await fill('entry-ticker', '300750');
    await act(async () => element('entry-submit').click());
    expect(previews[1].symbol).toBe('300750.SZ');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('finds a company by Chinese name with an empty watchlist and starts only the reviewed plan', async () => {
  const { createRoot } = await import('react-dom/client');
  const { NewResearch } = await import('./NewResearch');
  const { desktopEnabledAtom, desktopPageAtom, watchlistAtom } = await import('../../../atoms');
  const store = createStore();
  store.set(desktopEnabledAtom, true);
  store.set(desktopPageAtom, 'entry');
  store.set(watchlistAtom, []);
  const requests: boolean[] = [];
  const starts: ResearchStartInput[] = [];
  const stock = { symbol: '600519.SH', name: 'XD贵州茅', fullName: '贵州茅台酒股份有限公司' };
  const ok = <T,>(data: T) => ({ ok: true as const, data });
  const unused = async () => { throw new Error('Unexpected operation'); };
  let enabled = true;
  let cached = false;
  const client: FinagentClient = {
    ...fallbackClient,
    tushare: {
      setToken: unused, setEnabled: unused, test: unused, testAndEnable: unused, financials: unused, moneyflow: unused,
      status: async () => ok({ enabled, configured: true }),
      stocks: async refresh => {
        requests.push(refresh);
        if (refresh && requests.length === 2) {
          return { ok: false, error: { code: 'RATE_LIMITED', message: 'private diagnostic' } };
        }
        if (refresh) cached = true;
        return ok({ items: cached ? [stock] : [], updatedAt: cached ? 123 : null });
      },
    },
    research: {
      ...fallbackClient.research!,
      preview: async request => ok({
        request, id: 'reviewed', version: 1 as const, strategyVersion: '1', snapshotId: 'test',
        model: { provider: 'local', model: 'local', config: 'test' }, capabilityIds: ['market.quote'],
      }),
      start: async input => {
        starts.push(input);
        return ok({ id: 'run', symbol: stock.symbol, status: 'queued' as const, startedAt: 1,
          plannedCapabilities: ['market.quote'], completedCapabilities: [], failedCapabilities: [] });
      },
    },
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const field = (id: string) => container.querySelector<HTMLInputElement>('[data-testid="' + id + '"]')!;
  const click = (id: string) => act(async () => field(id).click());
  const fill = (id: string, value: string) => act(async () => {
    const node = field(id);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')!.set!.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  try {
    await act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={client}>
        <NewResearch index={{ reports: [], runs: [], versions: [], reviews: 0, loading: false, incomplete: false }}
          names={{}} watchlist={[]} series={{}} />
      </FinagentClientProvider>
    </Provider>, 'zh-CN')));
    await fill('entry-ticker', '茅台');
    await fill('entry-question', '最近收盘行情');
    expect(requests).toEqual([]);
    await click('entry-submit');
    expect(field('entry-search').value).toBe('茅台');
    expect(field('entry-directory').textContent).toContain('Tushare Pro');
    expect(requests).toEqual([false]);
    await click('entry-directory-refresh');
    expect(field('entry-directory-error').textContent).toContain('RATE_LIMITED');
    expect(container.textContent).not.toContain('private diagnostic');
    expect(field('entry-directory-refresh').textContent).toContain('重试');
    await click('entry-directory-refresh');
    expect(field('entry-search').value).toBe('茅台');
    expect(field('entry-pick-' + stock.symbol).textContent).toContain(stock.name);
    expect(field('entry-pick-' + stock.symbol).textContent).toContain(stock.fullName);
    await click('entry-pick-' + stock.symbol);
    expect(field('entry-ticker').value).toBe(stock.symbol);
    expect(field('entry-question').value).toBe('最近收盘行情');
    enabled = false;
    await click('entry-picker');
    expect(field('entry-directory-refresh')).toBeNull();
    await fill('entry-search', '600519');
    await click('entry-pick-' + stock.symbol);
    expect(requests).toEqual([false, true, true, false]);
    await click('entry-preview');
    expect(starts).toHaveLength(0);
    await click('plan-start');
    expect(starts).toHaveLength(1);
    expect(starts[0]).toMatchObject({ planId: 'reviewed', request: { symbol: stock.symbol, question: '最近收盘行情' } });
    expect(store.get(desktopPageAtom)).toBe('research');
    expect(store.get(watchlistAtom)).toEqual([]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('keeps focus on the question and avoids the unsupported speech interface in Electron', async () => {
  const { createRoot } = await import('react-dom/client');
  const { VoiceInput } = await import('./EntryTools');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const bridge = window as unknown as { electronAPI?: unknown };
  const speech = Object.getOwnPropertyDescriptor(globalThis, 'SpeechRecognition');
  const agent = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
  let reads = 0;
  try {
    bridge.electronAPI = {};
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Windows NT 10.0' });
    Object.defineProperty(globalThis, 'SpeechRecognition', {
      configurable: true,
      get() { reads++; return undefined; },
    });
    await act(async () => root.render(withI18n(<>
      <textarea defaultValue="股价" />
      <VoiceInput append={() => { throw new Error('Unexpected transcript'); }} disabled={false}
        focus={() => container.querySelector('textarea')!.focus()} />
    </>, 'zh-CN')));
    await act(async () => container.querySelector('button')!.click());
    expect(reads).toBe(0);
    expect(document.activeElement).toBe(container.querySelector('textarea'));
    expect(container.querySelector('textarea')!.value).toBe('股价');
    expect(container.querySelector('[role="status"]')?.textContent).toContain('键盘');
    expect(container.querySelector('[role="status"]')?.textContent).toContain('粘贴');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete bridge.electronAPI;
    if (speech) Object.defineProperty(globalThis, 'SpeechRecognition', speech);
    else Reflect.deleteProperty(globalThis, 'SpeechRecognition');
    if (agent) Object.defineProperty(navigator, 'userAgent', agent);
    else Reflect.deleteProperty(navigator, 'userAgent');
  }
});

it('does not enter the native dictation bridge before confirmation and discards cancelled replies', async () => {
  const { createRoot } = await import('react-dom/client');
  const { VoiceInput } = await import('./EntryTools');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const clicked = (name: string) => act(async () => container.querySelector<HTMLButtonElement>('[data-testid="' + name + '"]')!.click());
  const replies: string[] = [];
  const calls: string[] = [];
  const pending: ((value: {status: 'ok'; text: string}) => void)[] = [];
  try {
    await act(async () => root.render(withI18n(<FinagentClientProvider client={{ ...fallbackClient, dictation: {
      start: async language => {
        calls.push(language);
        return new Promise<{ status: 'ok'; text: string }>(resolve => pending.push(resolve));
      },
      cancel: async () => { calls.push('cancel'); },
    } }}>
      <VoiceInput disabled={false} append={text => replies.push(text)} focus={() => {}} />
    </FinagentClientProvider>, 'zh-CN')));
    await clicked('entry-mic');
    await clicked('entry-mic-cancel');
    expect(calls).toEqual([]);
    await clicked('entry-mic');
    await clicked('entry-mic-check');
    await clicked('entry-mic');
    expect(calls).toEqual(['zh-CN', 'cancel']);
    await clicked('entry-mic');
    await clicked('entry-mic-check');
    await act(async () => pending[0]({ status: 'ok', text: '已取消' }));
    expect(replies).toEqual([]);
    await act(async () => pending[1]({ status: 'ok', text: '估值' }));
    expect(replies).toEqual(['估值']);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

async function openDictationDraft() {
  const { createRoot } = await import('react-dom/client');
  const { NewResearch } = await import('./NewResearch');
  const store = createStore();
  const previews: ResearchRequestV1[] = [];
  const pending: ((text: string) => void)[] = [];
  const cancelled: number[] = [];
  const client: FinagentClient = {
    ...fallbackClient,
    dictation: {
      start: () => new Promise(resolve => pending.push(text => resolve({ status: 'ok', text }))),
      cancel: async () => { cancelled.push(pending.length); },
    },
    research: {
      ...fallbackClient.research!,
      preview: async request => {
        previews.push(request);
        return { ok: true, data: {
          request: { ...request, permissions: { ...request.permissions, personalNotes: true },
            options: { ...request.options, tools: ['company.valuation'] } },
          id: 'reviewed', version: 1, strategyVersion: '1', snapshotId: 'test',
          model: { provider: 'local', model: 'local', config: 'test' }, capabilityIds: ['company.valuation'],
        } };
      },
    },
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const field = (id: string) => container.querySelector<HTMLInputElement>('[data-testid="' + id + '"]')!;
  const click = (id: string) => act(async () => field(id).click());
  const fill = (id: string, value: string) => act(async () => {
    const node = field(id);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')!.set!.call(node, value);
    node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
  const show = () => act(async () => root.render(withI18n(<Provider store={store}>
    <FinagentClientProvider client={client}>
      <NewResearch index={{ reports: [], runs: [], versions: [], reviews: 0, loading: false, incomplete: false }}
        names={{}} watchlist={[]} series={{}} />
    </FinagentClientProvider>
  </Provider>, 'zh-CN')));
  await show();
  await fill('entry-ticker', '600519.SH');
  await fill('entry-question', '核对');
  return {
    container, previews, cancelled, field, click, fill, show,
    leave: () => act(async () => root.render(null)),
    listen: async () => { await click('entry-mic'); await click('entry-mic-check'); },
    reply: (index: number, text: string) => act(async () => pending[index](text)),
    close: async () => { await act(async () => root.unmount()); container.remove(); },
  };
}

it('adds a dictated question to the draft without undoing the cutoff, budget and sources changed meanwhile', async () => {
  const entry = await openDictationDraft();
  const { container, previews, field, click, fill, listen, reply } = entry;
  try {
    await click('entry-preview');
    await click('plan-back');
    await click('entry-date');
    expect(field('entry-budget').value).toBe('16');
    await listen();
    await fill('entry-cutoff', '2025-11-06T15:00');
    await fill('entry-budget', '3');
    await click('entry-source-market');
    await reply(0, '合同负债');
    expect(field('entry-question').value).toBe('核对合同负债');
    expect(field('entry-cutoff').value).toBe('2025-11-06T15:00');
    expect(field('entry-budget').value).toBe('3');
    expect(field('entry-source-market').checked).toBe(false);
    expect(field('entry-source-company').checked).toBe(true);

    await listen();
    await fill('entry-budget', '4');
    await reply(1, '长'.repeat(995));
    expect(field('entry-question').value).toBe('核对合同负债');
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    expect(field('entry-budget').value).toBe('4');

    await click('entry-preview');
    await click('plan-back');
    await listen();
    await fill('entry-budget', '5');
    await reply(2, '变化');
    await click('entry-preview');
    expect(previews).toHaveLength(3);
    expect(previews[2]).toMatchObject({
      symbol: '600519.SH', question: '核对合同负债变化', cutoff: '2025-11-06T15:00',
      allowedSources: ['company', 'research'], budget: { toolCalls: 5, modelCalls: 1 },
      permissions: { personalNotes: false, portfolio: false, externalModel: false },
    });
    expect(previews[2].options?.tools).toBeUndefined();
  } finally {
    await entry.close();
  }
});

it('drops a dictated reply that arrives after cancelling, switching the ticker or leaving the draft', async () => {
  const entry = await openDictationDraft();
  const { cancelled, field, click, fill, listen, reply } = entry;
  try {
    await click('entry-date');
    await listen();
    await fill('entry-cutoff', '2025-11-06T15:00');
    await fill('entry-budget', '3');
    await click('entry-mic');
    expect(cancelled).toEqual([1]);
    await reply(0, '已取消');
    expect(field('entry-question').value).toBe('核对');
    expect(field('entry-cutoff').value).toBe('2025-11-06T15:00');
    expect(field('entry-budget').value).toBe('3');

    await listen();
    await fill('entry-ticker', '300750.SZ');
    expect(cancelled).toEqual([1, 2]);
    await reply(1, '旧标的');
    expect(field('entry-ticker').value).toBe('300750.SZ');
    expect(field('entry-question').value).toBe('核对');

    await listen();
    await entry.leave();
    expect(cancelled).toEqual([1, 2, 3]);
    await reply(2, '已离开');
    await entry.show();
    await click('entry-date');
    expect(field('entry-ticker').value).toBe('300750.SZ');
    expect(field('entry-question').value).toBe('核对');
    expect(field('entry-cutoff').value).toBe('2025-11-06T15:00');
    expect(field('entry-budget').value).toBe('3');
  } finally {
    await entry.close();
  }
});

it('distinguishes namesakes, deduplicates listings by ticker and accepts full codes outside the cache', async () => {
  const { searchListings } = await import('./EntryTools');
  const rows = [
    { symbol: '600519.SH', name: '同名示例' },
    { symbol: '300750.SZ', name: '同名示例' },
    { symbol: '300750.SZ', name: '同名示例' },
  ];
  const matches = searchListings('同名示例', ['600519.SH'], {}, rows);
  expect(matches.map(stock => stock.symbol)).toEqual(['600519.SH', '300750.SZ']);
  const listing = { symbol: '600123.SH', name: 'XD示例科', fullName: '示例科技股份有限公司' };
  for (const query of [listing.name, listing.fullName, '示例科技', '例科技']) {
    expect(searchListings(query, [listing.symbol], {}, [listing])).toEqual([listing]);
  }
  expect(searchListings('300750', [], {}, rows)).toEqual([rows[1]]);
  expect(searchListings(' 600519 ', [], {}, [])).toEqual([{ symbol: '600519.SH', name: '600519.SH' }]);
  expect(searchListings('000001', [], {}, [])).toEqual([{ symbol: '000001.SZ', name: '000001.SZ' }]);
  expect(searchListings('920001', [], {}, [])).toEqual([]);
  expect(searchListings('123456', [], {}, [])).toEqual([]);
  expect(searchListings('600519.sh', [], {}, rows)).toEqual([rows[0]]);
  expect(searchListings('600276.sh', [], {}, [])).toEqual([{ symbol: '600276.SH', name: '600276.SH' }]);
  expect(searchListings('INVALID.SH', [], {}, [])).toEqual([]);
  expect(searchListings('', ['600519.SH'], { '600519.SH': '贵州茅台' }, [])[0].name).toBe('贵州茅台');
});

it('leaves out other markets before the first 20 matches are taken when only mainland stocks can be picked', async () => {
  const { createRoot } = await import('react-dom/client');
  const { ListingPicker, searchListings } = await import('./EntryTools');
  const mainland = ['600519.SH', '300750.SZ'];
  const directory = [...Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(4, '0') + '.HK'), ...mainland]
    .map(symbol => ({ symbol, name: '研究' + symbol.slice(0, -3) }));
  for (const query of ['', '研究']) {
    expect(searchListings(query, [], {}, directory, true).map(stock => stock.symbol)).toEqual(mainland);
    expect(searchListings(query, [], {}, directory)).toEqual(directory.slice(0, 20));
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const picks = () => Array.from(container.querySelectorAll('[data-testid^="entry-pick-"]'))
    .map(node => node.getAttribute('data-testid')!.slice('entry-pick-'.length));
  async function open(others: number, mainlandOnly: boolean, run: (picked: string[], search: (value: string) => Promise<void>, enter: () => Promise<void>) => Promise<void>) {
    const watchlist = [...Array.from({ length: others }, (_, i) => String(i + 1).padStart(4, '0') + '.HK'), ...mainland];
    const names = Object.fromEntries(watchlist.map(symbol => [symbol, '研究' + symbol.slice(0, -3)]));
    const picked: string[] = [];
    const root = createRoot(container);
    const input = () => container.querySelector<HTMLInputElement>('[data-testid="entry-search"]')!;
    try {
      await act(async () => root.render(withI18n(<Provider store={createStore()}>
        <FinagentClientProvider client={fallbackClient}>
          <ListingPicker watchlist={watchlist} names={names} mainlandOnly={mainlandOnly} close={() => {}}
            onPick={stock => picked.push(stock.symbol)} />
        </FinagentClientProvider>
      </Provider>, 'zh-CN')));
      await run(picked, value => act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
        input().dispatchEvent(new Event('input', { bubbles: true }));
      }), () => act(async () => {
        input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      }));
    } finally {
      await act(async () => root.unmount());
      // The dialog gives the focus back in a timer, which needs the DOM of this file.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  try {
    for (const others of [19, 20]) {
      await open(others, true, async (picked, search, enter) => {
        expect(picks()).toEqual(mainland);
        await search('研究');
        expect(picks()).toEqual(mainland);
        await enter();
        expect(picked).toEqual([]);
        await search('0001.HK');
        expect(picks()).toEqual([]);
        await enter();
        expect(picked).toEqual([]);
        await search('300750.SZ');
        await enter();
        expect(picked).toEqual(['300750.SZ']);
      });
    }
    await open(20, false, async (_, search) => {
      expect(picks()).toHaveLength(20);
      expect(picks()[0]).toBe('0001.HK');
      await search('研究');
      expect(picks()).toHaveLength(20);
      expect(picks()[0]).toBe('0001.HK');
    });
  } finally {
    container.remove();
  }
});

it('ignores Enter while an input method is composing in the stock picker and picks once on the plain Enter after it', async () => {
  const { createRoot } = await import('react-dom/client');
  const { ListingPicker } = await import('./EntryTools');
  const watchlist = ['600519.SH', '300750.SZ'];
  const names = { '600519.SH': '贵州茅台', '300750.SZ': '宁德时代' };
  const picked: string[] = [];
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const input = () => container.querySelector<HTMLInputElement>('[data-testid="entry-search"]')!;
  const picks = () => container.querySelectorAll('[data-testid^="entry-pick-"]').length;
  const search = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
  const enter = (options?: KeyboardEventInit) => act(async () => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...options }));
  });
  try {
    await act(async () => root.render(withI18n(<Provider store={createStore()}>
      <FinagentClientProvider client={fallbackClient}>
        <ListingPicker watchlist={watchlist} names={names} close={() => {}}
          onPick={stock => picked.push(stock.symbol)} />
      </FinagentClientProvider>
    </Provider>, 'zh-CN')));
    await search('300750.SZ');
    expect(picks()).toBe(1);
    // Enter that confirms a candidate word: some browsers only mark it with keyCode 229.
    for (const options of [{ isComposing: true }, { keyCode: 229, isComposing: false }]) {
      await enter(options);
      expect(picked).toEqual([]);
      expect(input().value).toBe('300750.SZ');
    }
    await enter();
    expect(picked).toEqual(['300750.SZ']);
    // Several results are still not picked by Enter.
    await search('');
    expect(picks()).toBe(2);
    await enter();
    expect(picked).toEqual(['300750.SZ']);
  } finally {
    await act(async () => root.unmount());
    // The dialog gives the focus back in a timer, which needs the DOM of this file.
    await new Promise(resolve => setTimeout(resolve, 0));
    container.remove();
  }
});

it('keeps a quote with trend context in standard mode and suggests a deeper review for disputed explanations', async () => {
  const { suggestedMode } = await import('./NewResearch');
  expect(suggestedMode('贵州茅台现价多少？')).toBe('quick');
  expect(suggestedMode('截至当时，股价和日线趋势如何？')).toBe('standard');
  expect(suggestedMode('日线走势是否有行情支持？')).toBe('standard');
  expect(suggestedMode('合同负债下降能说明需求走弱吗？')).toBe('debate');
  expect(suggestedMode('Does a fall in contract liabilities imply weaker demand?')).toBe('debate');
  expect(suggestedMode('What is the latest price?')).toBe('quick');
});

it('drops grants and external roles on new drafts but preserves a narrower tool selection on history resume', async () => {
  const { resetAccess } = await import('./NewResearch');
  const original: ResearchRequestV1 = {
    version: 1, symbol: '600519.SH', question: '估值？', mode: 'standard', timeZone: 'UTC',
    allowedSources: ['company'], strategyId: 'value', model: 'local',
    permissions: { externalModel: true, personalNotes: true, portfolio: false },
    budget: { toolCalls: 1, modelCalls: 2 },
    options: { maxMinutes: 3, roles: { report: 'configured' }, tools: ['company.valuation'] },
  };
  for (const sameQuestion of [true, false]) {
    const edited = resetAccess(original, sameQuestion);
    expect(edited.permissions).toEqual({ externalModel: false, personalNotes: false, portfolio: false });
    expect(edited.budget).toEqual({ toolCalls: 1, modelCalls: 1 });
    expect(edited.options?.maxMinutes).toBe(3);
    expect(edited.options?.roles).toBeUndefined();
    expect(edited.options?.tools).toEqual(sameQuestion ? original.options?.tools : undefined);
  }
  expect(original.permissions.personalNotes).toBe(true);
});

it('rejects PDFs, malformed UTF-8, hidden control bytes and overflow without truncating a question', async () => {
  const { readQuestionFile } = await import('./EntryTools');
  const read = (content: string | Uint8Array<ArrayBuffer>, name = 'note.txt', room = 1000) =>
    readQuestionFile(new File([content], name), room);
  expect(await read('  比较营收与现金流  ', 'note.MD')).toBe('比较营收与现金流');
  await expect(read('x', 'filing.pdf')).rejects.toThrow('entry.fileType');
  await expect(read('A\x00B')).rejects.toThrow('entry.fileRead');
  await expect(read('A\u202eB')).rejects.toThrow('entry.fileRead');
  await expect(read(new Uint8Array([0xc3, 0x28]))).rejects.toThrow('entry.fileRead');
  await expect(read('1234', 'note.txt', 3)).rejects.toThrow('entry.fileSize');
  await expect(read('x'.repeat(4001))).rejects.toThrow('entry.fileSize');
});
