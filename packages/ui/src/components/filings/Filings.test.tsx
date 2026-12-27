import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { FilingCommand, FilingReference, FilingResponse, ResearchRequestV1 } from '@finagent/core';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const symbol = '600519.SH';
const ref: FilingReference = { documentId: 'original', segmentId: 'first' };
const second = { ...ref, segmentId: 'second' };

it('keeps PDF attachments separate from user text and never reads a file before a native choice', async () => {
  const { createRoot } = await import('react-dom/client');
  const { NewResearch } = await import('../layout/desktop/NewResearch');
  const calls: FilingCommand[] = [];
  const client = { ...fallbackClient, filings: {
    command: async (input: FilingCommand) => {
      calls.push(input);
      return { ok: true as const, data: { documents: [], jobs: [] } };
    },
    drop: async () => { throw new Error('Unexpected drop'); },
  } };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  try {
    await act(async () => root.render(withI18n(<Provider store={createStore()}>
      <FinagentClientProvider client={client}>
        <NewResearch index={{ reports: [], runs: [], versions: [], reviews: 0, loading: false, incomplete: false }}
          names={{}} watchlist={[symbol]} series={{}} />
      </FinagentClientProvider>
    </Provider>, 'zh-CN')));
    await act(async () => find('entry-attachment')!.click());
    expect(find('entry-file')).toBeTruthy();
    expect(find('entry-filings')).toBeTruthy();
    await act(async () => find('entry-filings')!.click());
    expect(find('filing-pick')).toBeTruthy();
    expect(calls.every(call => call.action === 'list')).toBe(true);
    expect(container.textContent).not.toContain('暂不支持 PDF');
    await act(async () => find('filing-close')!.click());
    expect(find('filing-manager')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('distinguishes segments by document, retains a maximum of twelve and permits removal at the limit', async () => {
  const { toggleReference } = await import('./filings');
  const other = { ...ref, documentId: 'revision' };
  expect(toggleReference([ref], second)).toEqual([ref, second]);
  expect(toggleReference([ref], other)).toEqual([ref, other]);
  const full = Array.from({ length: 12 }, (_, i) => ({ ...ref, segmentId: String(i) }));
  expect(toggleReference(full, ref)).toBe(full);
  expect(toggleReference(full, full[0])).toEqual(full.slice(1));
});

it('normalizes a reverse drag, bounds the selection and rejects empty rectangles', async () => {
  const { dragBounds } = await import('./filings');
  expect(dragBounds({ x: 0.75, y: 1.2 }, { x: -0.1, y: 0.25 })).toEqual({ x: 0, y: 0.25, width: 0.75, height: 0.75 });
  expect(dragBounds({ x: 0, y: 0.4 }, { x: 1, y: 0.4 })).toBeUndefined();
});

it('labels an amount using only the first cell from its own page, table and row', async () => {
  const { rowHeading } = await import('./filings');
  const amount = { page: 7, paragraph: 6, table: 2, row: 1, column: 2, kind: 'cell' as const,
    text: '3', id: 'amount', bounds: { x: 0.4, y: 0.2, width: 0.1, height: 0.03 } };
  const name = { ...amount, column: 1, text: '合同负债', id: 'name' };
  const others = [{ ...name, page: 6 }, { ...name, table: 1 }, { ...name, row: 2 }];
  expect(rowHeading(amount, others)).toBeUndefined();
  expect(rowHeading(amount, [...others, name])).toBe('合同负债');
  expect(rowHeading(name, [name])).toBeUndefined();
});

it('clears local references across tickers or if company access is turned off, retaining ordinary edits', async () => {
  const { updateScope } = await import('./filings');
  const request: Pick<ResearchRequestV1, 'allowedSources' | 'filingRefs'> = { allowedSources: ['company'], filingRefs: [ref] };
  expect(updateScope(request, false)).toEqual(request);
  expect(updateScope(request, true)).not.toHaveProperty('filingRefs');
  expect(updateScope({ ...request, allowedSources: ['market'] }, false)).not.toHaveProperty('filingRefs');
});

it('blocks a missing segment even if a revision returned a segment of the same name', async () => {
  const { referencedSegment } = await import('./filings');
  const reply: FilingResponse = {
    document: { id: 'revision', symbol, name: 'same.pdf', hash: 'new', bytes: 1, pageCount: 1, segmentCount: 1,
      warnings: [], importedAt: 10, source: 'local', access: 'local-only', published: '2026-01-01' },
    page: 1,
    segments: [{ id: 'first', text: 'secret', paragraph: 1, kind: 'paragraph', page: 1,
      bounds: { x: 0, y: 0, width: 1, height: 0.2 } }],
  };
  expect(referencedSegment(reply, ref, symbol)).toBeUndefined();
  const exact = { ...ref, documentId: 'revision' };
  expect(referencedSegment(reply, exact, '300750.SZ')).toBeUndefined();
  expect(referencedSegment(reply, exact, symbol)?.text).toBe('secret');
});

it('requires consent per file, keeps date-only precision, and releases unused grants when closing', async () => {
  const { createRoot } = await import('react-dom/client');
  const { FilingManager } = await import('./FilingManager');
  const calls: FilingCommand[] = [];
  const api = {
    command: async (input: FilingCommand) => {
      calls.push(input);
      return { ok: true as const, data: input.action === 'list' ? { unreadableEntries: 2 } : input.action === 'pick' ? { tickets: [
        { ticket: 'grant-a', name: 'same.pdf', bytes: 42 },
        { ticket: 'grant-b', name: 'same.pdf', bytes: 58 },
      ] } : {} };
    },
    drop: async () => { throw new Error('Unexpected drop'); },
  };
  const node = document.createElement('div');
  document.body.appendChild(node);
  const root = createRoot(node);
  const find = (id: string) => node.querySelector<HTMLInputElement>('[data-testid="filing-' + id + '"]')!;
  const click = (id: string) => act(async () => find(id).click());
  const fill = (id: string, value: string) => act(async () => {
    const input = find(id);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  try {
    await act(async () => root.render(withI18n(
      <FilingManager api={api} symbol={symbol} refs={[]} change={() => {}} close={() => {}} company />,
    )));
    expect(find('unreadable').textContent).toContain('2 damaged');
    await click('pick');
    expect(node.querySelectorAll('[data-testid="filing-ticket"]')).toHaveLength(2);
    expect(node.innerHTML).not.toContain('grant-a');
    await fill('disclosure', '2026-08-31');
    await fill('period', '2026-06-30');
    expect(find('import').disabled).toBe(true);
    await click('consent');
    expect(find('import').disabled).toBe(false);
    await click('import');
    expect(calls.filter(call => call.action === 'import')).toEqual([
      { action: 'import', ticket: 'grant-a', symbol, published: '2026-08-31', period: '2026-06-30' },
    ]);
    expect(find('consent').checked).toBe(false);
    expect(find('import').disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    node.remove();
  }
  expect(calls.at(-1)).toEqual({ action: 'release', tickets: ['grant-b'] });
});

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

for (const [locale, remove, confirm, warning] of [
  ['zh-CN', '删除副本', '确认删除', '原始文件保留'],
  ['en-US', 'Delete copy', 'Confirm deletion', 'The original file stays intact'],
] as const) {
  it(`identifies same-name copies and deletes only the confirmed revision (${locale})`, async () => {
    const { createRoot } = await import('react-dom/client');
    const { FilingManager } = await import('./FilingManager');
    const original = { id: 'original', symbol, name: '2024年报.pdf', published: '2025-04-12',
      hash: 'old', bytes: 1, pageCount: 1, segmentCount: 1, warnings: [], importedAt: 10,
      source: 'local' as const, access: 'local-only' as const };
    const revision = { ...original, id: 'revision', previousId: original.id, hash: 'new', published: '2025-04-18' };
    const calls: FilingCommand[] = [];
    const api = {
      command: async (input: FilingCommand) => {
        calls.push(input);
        return { ok: true as const, data: input.action === 'list' ? { documents: [original, revision] } : {} };
      },
      drop: async () => { throw new Error('Unexpected drop'); },
    };
    const node = document.createElement('div');
    document.body.appendChild(node);
    const root = createRoot(node);
    const click = (button: HTMLButtonElement) => act(async () => button.click());
    try {
      await act(async () => root.render(withI18n(
        <FilingManager api={api} symbol={symbol} refs={[]} change={() => {}} close={() => {}} company />, locale,
      )));
      const buttons = node.querySelectorAll<HTMLButtonElement>('[data-testid="filing-delete"]');
      expect(buttons).toHaveLength(2);
      expect(buttons[0].getAttribute('aria-label')).not.toBe(buttons[1].getAttribute('aria-label'));
      [original, revision].forEach((doc, i) => {
        const label = buttons[i].getAttribute('aria-label');
        expect(label).toContain(remove);
        expect(label).toContain(doc.name);
        expect(label).toContain(doc.published);
        expect(label).toBe(buttons[i].title);
      });

      calls.length = 0;
      await click(buttons[0]);
      await click(node.querySelector<HTMLButtonElement>('[role="alert"] button')!);
      expect(node.querySelector('[role="alert"]')).toBeNull();
      await click(buttons[1]);
      expect(calls).toEqual([]);
      const prompt = node.querySelector('[role="alert"] span')!.textContent;
      const action = node.querySelector<HTMLButtonElement>('[data-testid="filing-confirm-delete"]')!;
      expect(prompt).toContain(warning);
      expect(action.textContent).toContain(confirm);
      for (const text of [prompt, action.textContent]) {
        expect(text).toContain(revision.name);
        expect(text).toContain(revision.published);
      }
      await click(action);
      expect(calls.filter(call => call.action === 'delete')).toEqual([
        { action: 'delete', symbol, documentId: revision.id },
      ]);
    } finally {
      await act(async () => root.unmount());
      node.remove();
    }
  });
}

for (const [locale, remove, confirm, warning] of [
  ['zh-CN', '删除副本', '确认删除', '原始文件保留'],
  ['en-US', 'Delete copy', 'Confirm deletion', 'The original file stays intact'],
] as const) {
  it(`distinguishes same-name same-day copies by hash short code (${locale})`, async () => {
    const { createRoot } = await import('react-dom/client');
    const { FilingManager } = await import('./FilingManager');
    const first = { id: 'copy-a', symbol, name: '2024年报.pdf', published: '2025-04-12',
      hash: 'aaaa111122223333444455556666777788889999aaaabbbbccccddddeeeeffff', bytes: 1, pageCount: 1, segmentCount: 1, warnings: [], importedAt: 10,
      source: 'local' as const, access: 'local-only' as const };
    const second = { ...first, id: 'copy-b', hash: 'bbbb111122223333444455556666777788889999aaaabbbbccccddddeeeeffff' };
    const calls: FilingCommand[] = [];
    const api = {
      command: async (input: FilingCommand) => {
        calls.push(input);
        return { ok: true as const, data: input.action === 'list' ? { documents: [first, second] } : {} };
      },
      drop: async () => { throw new Error('Unexpected drop'); },
    };
    const node = document.createElement('div');
    document.body.appendChild(node);
    const root = createRoot(node);
    const click = (button: HTMLButtonElement) => act(async () => button.click());
    try {
      await act(async () => root.render(withI18n(
        <FilingManager api={api} symbol={symbol} refs={[]} change={() => {}} close={() => {}} company />, locale,
      )));
      const buttons = node.querySelectorAll<HTMLButtonElement>('[data-testid="filing-delete"]');
      expect(buttons).toHaveLength(2);
      expect(buttons[0].getAttribute('aria-label')).not.toBe(buttons[1].getAttribute('aria-label'));
      [first, second].forEach((doc, i) => {
        const label = buttons[i].getAttribute('aria-label');
        const short = `SHA-256 ${doc.hash.slice(0, 12)}`;
        expect(label).toContain(remove);
        expect(label).toContain(doc.name);
        expect(label).toContain(doc.published);
        expect(label).toContain(short);
        expect(label).toBe(buttons[i].title);
      });

      calls.length = 0;
      await click(buttons[0]);
      await click(node.querySelector<HTMLButtonElement>('[role="alert"] button')!);
      expect(node.querySelector('[role="alert"]')).toBeNull();
      expect(calls).toEqual([]);

      await click(buttons[1]);
      const shortB = `SHA-256 ${second.hash.slice(0, 12)}`;
      const shortA = `SHA-256 ${first.hash.slice(0, 12)}`;
      const prompt = node.querySelector('[role="alert"] span')!.textContent;
      const action = node.querySelector<HTMLButtonElement>('[data-testid="filing-confirm-delete"]')!;
      expect(prompt).toContain(shortB);
      expect(prompt).not.toContain(shortA);
      expect(action.textContent).toContain(shortB);
      expect(action.textContent).not.toContain(shortA);
      await click(action);
      expect(calls.filter(call => call.action === 'delete')).toEqual([
        { action: 'delete', symbol, documentId: second.id },
      ]);
    } finally {
      await act(async () => root.unmount());
      node.remove();
    }
  });
}
