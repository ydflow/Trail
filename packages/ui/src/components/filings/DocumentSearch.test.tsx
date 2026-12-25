import { afterAll, beforeAll, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import type { FilingCommand, FilingDocument, KeywordSearch } from '@finagent/core';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';

mock.module('./PdfPage', () => ({ PdfPage: () => null }));
let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const cutoffMs = Date.UTC(2026, 0, 1);
const hit = (segmentId: string, excerpt: string) => ({
  ref: { documentId: 'd1', segmentId }, version: 'v1', period: '2025', published: '2025-10-31',
  page: 1, excerpt, score: 1, related: false,
});

it('keeps round-only hit numbers tied to the original rank after the response is copied', async () => {
  const { createRoot } = await import('react-dom/client');
  const { DocumentSearch } = await import('./DocumentSearch');
  const first = hit('s1', '营业收入');
  const second = hit('s2', '合同负债');
  const result: KeywordSearch = {
    path: { method: 'multi', stop: 'limit', calls: 2, rounds: [
      { query: '营业收入', terms: ['营业收入'], expanded: [], elapsedMs: 1, choices: [{ hit: first, score: 1, reason: 'keep' }] },
      { query: '合同负债', terms: ['合同负债'], expanded: [], elapsedMs: 1, choices: [{ hit: second, score: 1, reason: 'keep' }] },
    ] },
    terms: ['营业收入'], expanded: [], documents: 1, hits: [first, second], stop: 'located', elapsedMs: 2, cutoffMs,
  };
  // Deserialize the response so the round entries and the list hold equal but distinct objects.
  const reply: KeywordSearch = JSON.parse(JSON.stringify(result));
  const doc: FilingDocument = {
    id: 'd1', symbol: '600519.SH', name: 'sample.pdf', published: '2025-10-31', hash: 'sample',
    warnings: [], bytes: 1, pageCount: 2, segmentCount: 2, importedAt: 1, source: 'local', access: 'local-only',
  };
  const calls: FilingCommand[] = [];
  const client = { ...fallbackClient, filings: {
    command: async (input: FilingCommand) => {
      calls.push(input);
      if (input.action === 'list') return { ok: true as const, data: { documents: [doc], jobs: [] } };
      return { ok: false as const, error: { code: 'unsupported' } } as never;
    },
    drop: async () => { throw new Error('Unexpected drop'); },
    search: async () => ({ ok: true as const, data: reply }),
  } };
  const container = document_container();
  const root = createRoot(container);
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const rows = () => Array.from(container.querySelectorAll<HTMLElement>('[data-testid="lookup-hit"]'));
  const numbers = () => rows().map(row => row.querySelector('span')?.textContent);
  try {
    await act(async () => root.render(withI18n(<FinagentClientProvider client={client}>
      <DocumentSearch symbol="600519.SH" close={() => {}} />
    </FinagentClientProvider>, 'zh-CN')));
    await act(async () => find('lookup-file')!.click());
    const mode = find('lookup-mode') as HTMLSelectElement;
    await act(async () => {
      mode.value = 'multi';
      mode.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const input = find('lookup-question') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '营业收入');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => find('lookup-submit')!.click());
    expect(numbers()).toEqual(['01', '02']);

    // Open the second round, then return to the list with only that round selected.
    await act(async () => container.querySelectorAll<HTMLButtonElement>('[data-testid="decision-round"]')[1].click());
    await act(async () => container.querySelector<HTMLButtonElement>('.tv-aside .td-link, .tk-assistant .td-link')!.click());
    await act(async () => find('lookup-round-only')!.click());
    expect(rows().map(row => row.dataset.ref)).toEqual(['d1/s2']);
    expect(numbers()).toEqual(['02']);

    await act(async () => find('lookup-round-only')!.click());
    expect(numbers()).toEqual(['01', '02']);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

function document_container() {
  const container = globalThis.document.createElement('div');
  globalThis.document.body.append(container);
  return container;
}
