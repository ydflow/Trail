import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { ResearchRequestV1 } from '@finagent/core';
import { FinagentClientProvider, fallbackClient } from '../../../client';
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

it('distinguishes namesakes, deduplicates listings by ticker and accepts full codes outside the cache', async () => {
  const { searchListings } = await import('./EntryTools');
  const rows = [
    { symbol: '600519.SH', name: '同名示例' },
    { symbol: '300750.SZ', name: '同名示例' },
    { symbol: '300750.SZ', name: '同名示例' },
  ];
  const matches = searchListings('同名示例', ['600519.SH'], {}, rows);
  expect(matches.map(stock => stock.symbol)).toEqual(['600519.SH', '300750.SZ']);
  expect(searchListings('300750', [], {}, rows)).toEqual([rows[1]]);
  expect(searchListings('600519.sh', [], {}, rows)).toEqual([rows[0]]);
  expect(searchListings('600276.sh', [], {}, [])).toEqual([{ symbol: '600276.SH', name: '600276.SH' }]);
  expect(searchListings('INVALID.SH', [], {}, [])).toEqual([]);
  expect(searchListings('', ['600519.SH'], { '600519.SH': '贵州茅台' }, [])[0].name).toBe('贵州茅台');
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
