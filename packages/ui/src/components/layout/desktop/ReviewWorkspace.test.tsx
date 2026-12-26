import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { JudgmentChange, ReviewChoice, ReviewCommand, ReviewPair } from '@finagent/core';
import { FinagentClientProvider, fallbackClient } from '../../../client';
import { withI18n } from '../../../test/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';
import type { DesktopIndex } from './useDesktopData';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const graph = (reportId: string) => ({ reportId, symbol: '600519.SH', generatedAt: 1_700_000_000_000,
  blocked: false, rows: [] });
const row: JudgmentChange = { key: 'cash', state: 'verified', title: '回款', text: '回款放缓', links: [],
  changed: true, previous: { key: 'cash', state: 'verified', title: '回款', text: '回款放缓前', links: [] } };
function pairWith(revision: string, draft: ReviewChoice[] = []): ReviewPair {
  return { current: graph('new'), previous: graph('old'), rows: [row], superseded: [], canonical: true,
    origin: 'manual', revision, draft, history: [], pending: 1 };
}

it('locks the edit inputs while a draft is saving and saves the next draft against the returned revision', async () => {
  const { createRoot } = await import('react-dom/client');
  const { ReviewWorkspace } = await import('./ReviewWorkspace');
  const calls: ReviewCommand[] = [];
  const pending: Array<(value: unknown) => void> = [];
  const client = { ...fallbackClient, research: {
    ...fallbackClient.research!,
    review: (input: ReviewCommand) => {
      calls.push(input);
      if (input.action === 'read') return Promise.resolve({ ok: true as const, data: { pair: pairWith('r1') } });
      return new Promise<unknown>(resolve => pending.push(resolve)) as Promise<never>;
    },
  } };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const field = (id: string) => container.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-testid="' + id + '"]')!;
  const setValue = (id: string, value: string) => act(async () => {
    const node = field(id);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')!.set!.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const click = (id: string) => act(async () => field(id).click());
  try {
    await act(async () => root.render(withI18n(<Provider store={createStore()}>
      <FinagentClientProvider client={client}>
        <ReviewWorkspace route={{ symbol: '600519.SH', reportId: 'new', previousId: 'old', key: 'cash' }}
          index={{ versions: [], archive: [], reviews: 1, loading: false, incomplete: false } as unknown as DesktopIndex}
          aside={null} />
      </FinagentClientProvider>
    </Provider>, 'zh-CN')));
    await click('review-edit');
    await setValue('review-text', '回款放缓');
    await setValue('review-reason', '第一版');
    await click('review-draft');
    expect(calls.at(-1)?.action).toBe('draft');
    expect(field('review-text').disabled).toBe(true);
    expect(field('review-reason').disabled).toBe(true);
    const first = calls.at(-1) as Extract<ReviewCommand, { choices: ReviewChoice[] }>;
    expect(first.revision).toBe('r1');
    expect(first.choices[0]).toMatchObject({ key: 'cash', choice: 'edit', text: '回款放缓', reason: '第一版' });
    await act(async () => pending[0]({ ok: true, data: { pair: pairWith('r2', first.choices) } }));
    expect(field('review-text').value).toBe('回款放缓');
    expect(field('review-reason').value).toBe('第一版');
    expect(field('review-text').disabled).toBe(false);
    await setValue('review-reason', '补充核对');
    await click('review-draft');
    const next = calls.at(-1) as Extract<ReviewCommand, { choices: ReviewChoice[] }>;
    expect(next.action).toBe('draft');
    expect(next.revision).toBe('r2');
    expect(next.choices[0]).toMatchObject({ key: 'cash', choice: 'edit', text: '回款放缓', reason: '补充核对' });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
