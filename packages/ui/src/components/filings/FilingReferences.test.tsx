import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import type { FilingCommand, FilingReference, FilingResponse } from '@finagent/core';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';

// Dialog teardown restores focus asynchronously. Give citation activation its own document.
let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const symbol = '600519.SH';
const ref: FilingReference = { documentId: 'original', segmentId: 'first' };
const second = { ...ref, segmentId: 'second' };

const source: FilingResponse = {
  document: { id: ref.documentId, symbol, name: 'Private.pdf', hash: 'hash', bytes: 3, pageCount: 1,
    segmentCount: 1, warnings: [], importedAt: 0, source: 'local', access: 'local-only', published: '2026-01-01' },
  page: 1,
  segments: [{ id: ref.segmentId, text: 'Private quote', paragraph: 1, kind: 'paragraph', page: 1,
    bounds: { x: 0, y: 0, width: 1, height: 0.2 } }],
};

for (const outcome of ['ready', 'blur', 'Escape', 'wrong page', 'rejected', 'revoked']) {
  it('handles activation during a pending citation read — ' + outcome, async () => {
    const { createRoot } = await import('react-dom/client');
    const { FilingReferences } = await import('./FilingReferences');
    const read = Promise.withResolvers<FilingResponse>();
    const api = {
      command: async () => ({ ok: true as const, data: await read.promise }),
      drop: async () => { throw new Error('Unexpected drop'); },
    };
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    const opened: number[] = [];
    const render = (filings?: typeof api) => act(async () => root.render(withI18n(
      <FinagentClientProvider client={{ ...fallbackClient, filings }}>
        <FilingReferences symbol={symbol} context="report" refs={[ref]} open={index => opened.push(index)} />
      </FinagentClientProvider>,
    )));
    try {
      await render(api);
      const button = container.querySelector('button')!;
      expect(button.disabled).toBe(false);
      expect(button.getAttribute('aria-busy')).toBe('true');
      await act(async () => { button.focus(); button.click(); button.click(); });
      expect(opened).toEqual([]);
      expect(document.activeElement).toBe(button);
      if (outcome === 'blur') button.blur();
      if (outcome === 'Escape') button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      if (outcome === 'revoked') await render(undefined);
      await act(async () => {
        if (outcome === 'rejected') read.reject(new Error('Private path'));
        else read.resolve(outcome === 'wrong page' ? { ...source, page: 2 } : source);
      });
      expect(opened).toEqual(outcome === 'ready' ? [0] : []);
      expect(button.getAttribute('aria-busy')).toBe('false');
      if (outcome === 'wrong page' || outcome === 'rejected' || outcome === 'revoked') {
        expect(button.disabled).toBe(true);
        expect(button.textContent).not.toContain('Private');
      } else {
        expect(button.textContent).toContain('Private quote');
        await act(async () => button.click());
        expect(opened).toEqual(outcome === 'ready' ? [0, 0] : [0]);
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
}

it('checks the report cutoff, discards late reads and suppresses inaccessible source text', async () => {
  const { createRoot } = await import('react-dom/client');
  const { FilingReferences } = await import('./FilingReferences');
  const calls: FilingCommand[] = [];
  let resolveLate!: (value: FilingResponse) => void;
  const first = new Promise<FilingResponse>(resolve => { resolveLate = resolve; });
  const api = {
    command: async (input: FilingCommand) => {
      calls.push(input);
      if (calls.length === 1) return { ok: true as const, data: await first };
      return { ok: false as const, error: { code: 'FILING_NOT_FOUND', message: 'Private path' } };
    },
    drop: async () => { throw new Error('Unexpected drop'); },
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const opened: number[] = [];
  const render = (item: FilingReference) => act(async () => root.render(withI18n(
    <FinagentClientProvider client={{ ...fallbackClient, filings: api }}>
      <FilingReferences symbol={symbol} context="report" refs={[item]} cutoffMs={100} open={index => opened.push(index)} />
    </FinagentClientProvider>,
  )));
  try {
    await render(ref);
    await act(async () => container.querySelector('button')!.click());
    await render(second);
    expect(calls).toEqual([ref, second].map(item => ({ action: 'open', ...item, symbol, cutoffMs: 100 })));
    await act(async () => resolveLate(source));
    expect(opened).toEqual([]);
    expect(container.querySelector('button')?.disabled).toBe(true);
    expect(container.querySelector('[data-testid="filing-unavailable"]')).toBeTruthy();
    expect(container.innerHTML).not.toContain('Private');
  } finally { await act(async () => root.unmount()); }
});
