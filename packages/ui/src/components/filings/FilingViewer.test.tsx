import { afterAll, beforeAll, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import type { FilingCommand, FilingReference, FilingResponse } from '@finagent/core';
import { fallbackClient, FinagentClientProvider } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';

mock.module('./PdfPage', () => ({ PdfPage: () => null }));
let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

async function mountViewer(segmentId?: string, close = () => {}, dialog = false) {
  const { createRoot } = await import('react-dom/client');
  const { FilingViewer } = await import('./FilingViewer');
  const symbol = '600519.SH', documentId = 'quarter';
  const cutoffMs = Date.UTC(2026, 0, 1);
  const calls: FilingCommand[] = [];
  const reply: FilingResponse = {
    document: { id: documentId, symbol, name: 'sample.pdf', published: '2025-10-31', hash: 'sample',
      warnings: [], bytes: 1, pageCount: 2, segmentCount: 3, importedAt: 1, source: 'local', access: 'local-only' },
    page: 1, bytes: new Uint8Array([1]),
    segments: ['营业收入', '合同负债'].map((text, i) => ({
      id: String(i), text, paragraph: i + 1, kind: 'paragraph', page: 1,
      bounds: { x: 0, y: i / 2, width: 1, height: .2 },
    })),
  };
  const client = { ...fallbackClient, filings: {
    command: async (input: FilingCommand) => {
      calls.push(input);
      const data: FilingResponse = input.action === 'open' && input.page === 2
        ? { ...reply, page: 2, segments: [{ id: '2', text: '附注', paragraph: 1, kind: 'paragraph', page: 2,
          bounds: { x: 0, y: 0, width: 1, height: .2 } }] }
        : reply;
      return { ok: true as const, data };
    },
    drop: async () => { throw Error('Unexpected drop'); },
  } };
  const changes: FilingReference[] = [];
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const button = (key: string) => container.querySelector<HTMLButtonElement>('[data-testid="filing-' + key + '"]');
  const search = (value: string) => act(async () => {
    const input = container.querySelector<HTMLInputElement>('[data-testid="filing-search"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const first = { documentId, segmentId: '0' };
  const { Dialog } = await import('../primitives/Dialog');
  const viewer = <FilingViewer documentId={documentId} symbol={symbol} cutoffMs={cutoffMs} close={close} segmentId={segmentId}
    inspect={!!segmentId} editing={segmentId ? undefined : { refs: [first], toggle: ref => changes.push(ref) }} />;
  await act(async () => root.render(withI18n(<FinagentClientProvider client={client}>
    {dialog ? <Dialog open onClose={close}>{viewer}</Dialog> : viewer}
  </FinagentClientProvider>, 'zh-CN')));
  return { container, documentId, symbol, cutoffMs, calls, button, search, changes, close: async () => {
    await act(async () => root.unmount());
    container.remove();
  } };
}

for (const dialog of [false, true]) {
  it('clears the search on the first Escape and closes on the next' + (dialog ? ' inside a dialog' : ''), async () => {
    let closed = 0;
    const view = await mountViewer('1', () => { closed += 1; }, dialog);
    // A dialog renders into a portal, outside the mount container.
    const find = <T extends Element = HTMLElement>(id: string) => document.querySelector<T>('[data-testid="filing-' + id + '"]');
    const input = () => find<HTMLInputElement>('search')!;
    const escape = (init: KeyboardEventInit = {}) => act(async () => {
      input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }));
    });
    try {
      await act(async () => { input().focus(); });
      await escape({ isComposing: true });
      expect(closed).toBe(0);
      expect(input().value).toBe('');

      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), '营业');
        input().dispatchEvent(new Event('input', { bubbles: true }));
        input().focus();
      });
      expect(document.querySelectorAll('[data-testid="filing-segment"]')).toHaveLength(1);
      await escape({ isComposing: true });
      expect(closed).toBe(0);
      expect(input().value).toBe('营业');

      await escape();
      expect(closed).toBe(0);
      expect(input().value).toBe('');
      expect(document.activeElement).toBe(input());
      expect(document.querySelectorAll('[data-testid="filing-segment"]')).toHaveLength(2);
      expect(find<HTMLInputElement>('page')?.value).toBe('1');
      expect(find('viewer')?.getAttribute('data-segment-id')).toBe('1');
      expect(find('location')?.textContent).toContain('合同负债');

      await escape();
      expect(closed).toBe(1);
    } finally { await view.close(); }
  });
}

it('only allows adding or removing a citation when the selected segment is visible', async () => {
  const { documentId, button, search, changes, close } = await mountViewer();
  try {
    await search('营业');
    expect(button('toggle')?.getAttribute('aria-pressed')).toBe('true');
    await search('合同');
    expect(button('segment')?.textContent).toContain('合同负债');
    expect(!!button('toggle')).toBe(false);
    expect(!!button('location')).toBe(false);
    await act(async () => button('segment')!.click());
    await act(async () => button('toggle')!.click());
    expect(changes).toEqual([{ documentId, segmentId: '1' }]);
    await search('无匹配项');
    expect(!!button('toggle')).toBe(false);
    await search('');
    expect(button('location')?.textContent).toContain('合同负债');
    expect(button('segment')?.getAttribute('aria-pressed')).toBe('false');
  } finally { await close(); }
});

it('can return to an original citation hidden by the filter without changing pages', async () => {
  const { container, button, search, close } = await mountViewer('1');
  try {
    expect(button('location')?.textContent).toContain('合同负债');
    await search('营业');
    expect(!!button('location')).toBe(false);
    const back = Array.from(container.querySelectorAll('button')).find(b => b.textContent === '回到引用');
    expect(!!back).toBe(true);
    await act(async () => back!.click());
    expect(button('viewer')?.getAttribute('data-segment-id')).toBe('1');
    expect(button('location')?.textContent).toContain('合同负债');
    expect(!!button('toggle')).toBe(false);
  } finally { await close(); }
});

it('returns to the exact cited segment after selecting another segment on either page', async () => {
  const { container, button, documentId, symbol, cutoffMs, calls, close } = await mountViewer('0');
  const back = () => Array.from(container.querySelectorAll('button')).find(b => b.textContent === '回到引用');
  const segment = (id: string) => container.querySelector<HTMLElement>('[data-testid="filing-segment"][data-segment-id="' + id + '"]');
  const page = () => container.querySelector<HTMLInputElement>('[data-testid=filing-page]')?.value;
  try {
    expect(back()).toBeUndefined();
    await act(async () => segment('1')!.click());
    expect(button('viewer')?.getAttribute('data-segment-id')).toBe('1');
    expect(page()).toBe('1');
    expect(back()).toBeDefined();
    await act(async () => back()!.click());
    expect(button('viewer')?.getAttribute('data-segment-id')).toBe('0');
    expect(segment('0')?.getAttribute('aria-pressed')).toBe('true');
    expect(back()).toBeUndefined();

    await act(async () => button('next')!.click());
    expect(page()).toBe('2');
    expect(back()).toBeDefined();
    await act(async () => segment('2')!.click());
    expect(button('viewer')?.getAttribute('data-segment-id')).toBe('2');
    expect(back()).toBeDefined();
    await act(async () => back()!.click());
    expect(page()).toBe('1');
    expect(button('viewer')?.getAttribute('data-segment-id')).toBe('0');
    expect(segment('0')?.getAttribute('aria-pressed')).toBe('true');
    expect(back()).toBeUndefined();
    expect(calls.every(call => call.action === 'open' && call.symbol === symbol &&
      call.documentId === documentId && call.cutoffMs === cutoffMs)).toBe(true);
  } finally { await close(); }
});
