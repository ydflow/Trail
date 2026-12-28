import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Message } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { I18nextProvider, makeTestI18n } from '../../test/i18nTest';
import { TurnCard } from './TurnCard';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

const assistantMessage: Message = {
  id: 'assistant-1',
  role: 'assistant',
  content: 'The quote is current.',
  timestamp: 1_700_000_000_000,
  toolCalls: [
    {
      id: 'quote-1',
      toolName: 'get_quote',
      args: { symbol: 'AAPL.US' },
      startedAt: 1_700_000_000_000,
      completedAt: 1_700_000_000_500,
      status: 'success',
    },
  ],
};

describe('TurnCard', () => {
  it('explains live and saved model balance failures without exposing provider identifiers', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const failure = '402 Insufficient Balance (request_id: synthetic-request-123)';
    async function show(content: string, role: Message['role'] = 'assistant', locale: 'en-US' | 'zh-CN' = 'zh-CN') {
      await act(async () => {
        root.render(<I18nextProvider i18n={makeTestI18n(locale)}>
          <TurnCard message={{ id: 'turn', role, timestamp: 1, content }} />
        </I18nextProvider>);
      });
      return container.textContent;
    }
    try {
      for (const raw of [failure, 'Error: ' + failure, '402 Insufficient Balance']) {
        const text = await show(raw);
        expect(text).toContain('余额不足');
        expect(text).toContain('切换');
        expect(text).toContain('重新发送');
        expect(text).not.toMatch(/402|Insufficient Balance|request_id|synthetic-request/);
      }
      expect(await show(failure, 'assistant', 'en-US')).toContain('another model');
      expect(await show(failure, 'user')).toContain(failure);
      expect(await show(failure, 'tool')).toContain(failure);
      expect(await show('402 Insufficient Balance 是什么？')).toContain('402 Insufficient Balance 是什么？');
    } finally {
      await act(async () => root.unmount());
    }
  });

  it('shows one assistant identity above a full multi-section answer, and none on user turns', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(<I18nextProvider i18n={makeTestI18n('zh-CN')}><TurnCard message={{ ...assistantMessage, content: '## 市场变化\n第一段。\n\n## 判断依据\n第二段。' }} /></I18nextProvider>);
    });
    expect(container.querySelectorAll('[data-testid="assistant-identity"]').length).toBe(1);
    expect(container.querySelector('.trail-answer-name')?.textContent).toBe('研迹');
    expect(container.querySelector('.trail-answer-body')?.querySelectorAll('h2').length).toBe(2);
    await act(async () => {
      root.render(<I18nextProvider i18n={makeTestI18n('zh-CN')}><TurnCard message={{ ...assistantMessage, role: 'user' }} /></I18nextProvider>);
    });
    expect(container.querySelector('[data-testid="assistant-identity"]')).toBeNull();
    await act(async () => root.unmount());
  });
  it('renders persisted tool calls with the shared expandable activity timeline', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <I18nextProvider i18n={makeTestI18n('en-US')}>
          <TurnCard message={assistantMessage} />
        </I18nextProvider>
      );
    });

    expect(container.querySelector('[data-testid="tool-activity-toggle"]')).not.toBeNull();
    expect(container.textContent).toContain('Analyzed 1 source');
    expect(container.textContent).not.toContain('get_quote');
  });
});

it('keeps legacy text, preserves emphasis across a marker, and opens the cited row from the answer', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = async (message: Message) => {
    await act(async () => root.render(<I18nextProvider i18n={makeTestI18n('zh-CN')}>
      <TurnCard message={message} />
    </I18nextProvider>));
  };
  try {
    await render({ ...assistantMessage, toolCalls: undefined });
    expect(container.textContent).toContain(assistantMessage.content);
    expect(container.querySelector('[data-testid="open-source-inspector"]')).toBeNull();
    await render({ ...assistantMessage, content: '**比较⟦cite:news-2⟧新闻** 和价格⟦cite:quote-1⟧',
      toolCalls: [...assistantMessage.toolCalls!, {
        id: 'news-2', args: {}, startedAt: 3, toolName: 'get_news', status: 'success',
      }] });
    expect(container.querySelector('[data-testid="open-source-inspector"]')?.textContent).toContain('2');
    const chip = container.querySelector<HTMLButtonElement>('strong button[data-citation-id="news-2"]');
    expect(chip?.textContent).toBe('1');
    expect(chip?.closest('strong')?.textContent).toBe('比较1新闻');
    await act(async () => chip!.click());
    expect(document.querySelector('[data-source-id="news-2"]')?.getAttribute('aria-current')).toBe('true');
    expect(document.querySelector('[data-source-id="quote-1"]')?.getAttribute('aria-current')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
