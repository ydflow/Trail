import { expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import { FinagentClientProvider, fallbackClient } from '../../../client';
import { withI18n } from '../../../test/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';

it('keeps a draft while asking a suggestion, then sends it with clickable local evidence', async () => {
  const { restore } = installHappyDom();
  const { createRoot } = await import('react-dom/client');
  const { SampleAssistant } = await import('./SampleAssistant');
  const { sampleDetail } = await import('./SampleDesk');
  const store = createStore();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const click = (selector: string) => act(async () => container.querySelector<HTMLButtonElement>(selector)!.click());
  const replies = () => container.querySelectorAll('[data-testid="sample-answer"]');
  try {
    await act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={fallbackClient}><SampleAssistant /></FinagentClientProvider>
    </Provider>, 'zh-CN')));
    const input = container.querySelector('textarea')!;
    const fill = (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const enter = (options?: KeyboardEventInit) => act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...options }));
    });
    const draft = '最大的风险是什么？';
    await fill(draft);
    await click('.ds-question');
    expect(replies().length).toBe(1);
    expect(input.value).toBe(draft);
    await enter({ shiftKey: true });
    await enter({ isComposing: true });
    expect(replies().length).toBe(1);
    await enter();
    expect(input.value).toBe('');
    expect(replies()[1].textContent).toContain('风险');
    await act(async () => replies()[1].querySelector<HTMLButtonElement>('[data-citation-id="receipts"]')!.click());
    expect(store.get(sampleDetail)).toBe('receipts');
    await fill('为什么？');
    await click('[aria-label="发送"]');
    expect(replies().length).toBe(3);
    expect(input.value).toBe('');
    await fill(draft);
    await click('[aria-label="新对话"]');
    expect(input.value).toBe('');
    expect(replies().length).toBe(0);
    await click('.ds-question');
    expect(input.value).toBe('');
    expect(replies().length).toBe(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    restore();
  }
});
