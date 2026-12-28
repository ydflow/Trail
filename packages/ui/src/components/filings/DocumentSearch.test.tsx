import { afterAll, beforeAll, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import type { FilingCommand, FilingDocument, KeywordSearch, ResearchReport } from '@finagent/core';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../client';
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

it('keeps the list read error when editing the question and lets the user retry without changing scope', async () => {
  const { createRoot } = await import('react-dom/client');
  const { DocumentSearch } = await import('./DocumentSearch');
  const doc: FilingDocument = {
    id: 'd1', symbol: '600519.SH', name: 'sample.pdf', published: '2025-10-31', hash: 'sample',
    warnings: [], bytes: 1, pageCount: 2, segmentCount: 2, importedAt: 1, source: 'local', access: 'local-only',
  };
  const calls: FilingCommand[] = [];
  let listCalls = 0;
  const client = { ...fallbackClient, filings: {
    command: async (input: FilingCommand) => {
      calls.push(input);
      if (input.action === 'list') {
        listCalls++;
        if (listCalls === 1) return { ok: false as const, error: { code: 'FILING_IO', message: 'read failed' } };
        return { ok: true as const, data: { documents: [doc], jobs: [] } };
      }
      return { ok: false as const, error: { code: 'unsupported' } } as never;
    },
    drop: async () => { throw new Error('Unexpected drop'); },
    search: async () => { throw new Error('Unexpected search'); },
  } };
  const container = document_container();
  const root = createRoot(container);
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const retryButton = () =>
    container.querySelector<HTMLButtonElement>('[role="alert"] button') ??
    Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(btn => /重试|retry/i.test(btn.textContent ?? ''));
  try {
    await act(async () => root.render(withI18n(<FinagentClientProvider client={client}>
      <DocumentSearch symbol="600519.SH" close={() => {}} />
    </FinagentClientProvider>, 'zh-CN')));

    expect(calls).toEqual([{ action: 'list', symbol: '600519.SH', cutoffMs: undefined }]);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(find('lookup-file')).toBeNull();
    expect((find('lookup-submit') as HTMLButtonElement).disabled).toBe(true);

    const input = find('lookup-question') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '合同负债');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect((find('lookup-submit') as HTMLButtonElement).disabled).toBe(true);
    const retry = retryButton();
    expect(retry).toBeTruthy();

    await act(async () => retry!.click());
    expect(calls).toEqual([
      { action: 'list', symbol: '600519.SH', cutoffMs: undefined },
      { action: 'list', symbol: '600519.SH', cutoffMs: undefined },
    ]);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect((find('lookup-question') as HTMLInputElement).value).toBe('合同负债');
    expect(find('lookup-file')).toBeTruthy();
    expect((find('lookup-submit') as HTMLButtonElement).disabled).toBe(true);

    await act(async () => find('lookup-file')!.click());
    expect((find('lookup-submit') as HTMLButtonElement).disabled).toBe(false);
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

const makeDoc = (id: string, symbol = '600519.SH', name = 'sample.pdf'): FilingDocument => ({
  id, symbol, name, published: '2025-10-31', hash: id,
  warnings: [], bytes: 1, pageCount: 2, segmentCount: 2, importedAt: 1, source: 'local', access: 'local-only',
});

async function setInputValue(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function setSelectValue(select: HTMLSelectElement, value: string) {
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function renderSearch(client: FinagentClient, symbol = '600519.SH') {
  const { createRoot } = await import('react-dom/client');
  const { DocumentSearch } = await import('./DocumentSearch');
  const container = document_container();
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<FinagentClientProvider client={client}>
    <DocumentSearch symbol={symbol} close={() => {}} />
  </FinagentClientProvider>, 'zh-CN')));
  return {
    container,
    find: (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]'),
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

it('preserves list error across mode and route changes and distinguishes list error, empty list, and query error', async () => {
  let listCalls = 0;
  let searchCalls = 0;
  const doc = makeDoc('d1');
  const client: FinagentClient = { ...fallbackClient, filings: {
    command: async (input: FilingCommand) => {
      if (input.action === 'list') {
        listCalls++;
        if (listCalls === 1) return { ok: false as const, error: { code: 'FILING_DENIED', message: '/private/storage/secret.pdf' } };
        if (listCalls === 2) return { ok: true as const, data: { documents: [], jobs: [] } };
        return { ok: true as const, data: { documents: [doc], jobs: [] } };
      }
      return { ok: false as const, error: { code: 'unsupported' } } as never;
    },
    drop: async () => { throw new Error('Unexpected drop'); },
    search: async () => {
      searchCalls++;
      return { ok: false as const, error: { code: 'FILING_IO', message: 'search failed' } };
    },
    decisions: async () => ({
      ok: true as const,
      data: {
        preferred: 'keyword',
        local: 'ready' as const,
        percent: 100,
        secure: true,
        routes: [{
          provider: 'openai',
          protocol: 'decisions' as const,
          endpoint: 'https://api.openai.com/v1/decisions',
          model: 'gpt-6-luna',
          origin: 'api.openai.com',
          revision: 'rev-1',
        }],
      },
    }),
  } };
  const view = await renderSearch(client);
  try {
    const listAlert = view.find('lookup-list-error');
    expect(listAlert).not.toBeNull();
    expect(listAlert!.textContent).toContain('请核对证券、披露时点和公司资料授权');
    expect(listAlert!.textContent).not.toContain('/private/storage/secret.pdf');
    const retry = view.find('lookup-retry') as HTMLButtonElement;
    expect(retry.type).toBe('button');

    // Switching mode and decision route keeps the unresolved list error without re-fetching.
    await setSelectValue(view.find('lookup-mode') as HTMLSelectElement, 'multi');
    await setSelectValue(view.find('decision-picker') as HTMLSelectElement, 'rev-1');
    expect(listCalls).toBe(1);
    expect(view.find('lookup-list-error')).not.toBeNull();

    // Retry yields an empty list: alert clears, empty message shows, submit stays disabled.
    await act(async () => retry.click());
    expect(listCalls).toBe(2);
    expect(view.find('lookup-list-error')).toBeNull();
    expect(view.container.querySelector('[role="alert"]')).toBeNull();
    expect(view.container.textContent).toContain('当前范围内没有原件');
    expect((view.find('lookup-submit') as HTMLButtonElement).disabled).toBe(true);

    // Changing date loads a filing; submitting search returns a query error distinct from list error.
    await setInputValue(view.find('lookup-date') as HTMLInputElement, '2025-12-31');
    expect(listCalls).toBe(3);
    expect(view.find('lookup-file')).not.toBeNull();
    await act(async () => view.find('lookup-file')!.click());
    await setInputValue(view.find('lookup-question') as HTMLInputElement, '营业收入');
    await act(async () => view.find('lookup-submit')!.click());
    expect(searchCalls).toBe(1);
    expect(view.find('lookup-list-error')).toBeNull();
    const queryAlert = view.container.querySelector('[role="alert"]');
    expect(queryAlert?.textContent).toContain('无法读取原件');
    expect(queryAlert?.querySelector('button')).toBeNull();

    // Editing the question clears the query error while preserving the loaded filing list.
    await setInputValue(view.find('lookup-question') as HTMLInputElement, '合同负债');
    expect(view.container.querySelector('[role="alert"]')).toBeNull();
    expect(view.find('lookup-file')).not.toBeNull();
  } finally {
    await view.unmount();
  }
});

it('retains cutoffMs and typed query on retry, and clears list error when changing symbol or date', async () => {
  const calls: FilingCommand[] = [];
  let failList = false;
  const doc = makeDoc('d1');
  const client: FinagentClient = { ...fallbackClient, filings: {
    command: async (input: FilingCommand) => {
      calls.push(input);
      if (input.action === 'list') {
        if (failList) return { ok: false as const, error: { code: 'FILING_IO', message: '/tmp/secret' } };
        return { ok: true as const, data: { documents: [doc], jobs: [] } };
      }
      return { ok: false as const, error: { code: 'unsupported' } } as never;
    },
    drop: async () => { throw new Error('Unexpected drop'); },
  } };
  const view = await renderSearch(client);
  try {
    expect(calls).toHaveLength(1);
    failList = true;
    await setInputValue(view.find('lookup-date') as HTMLInputElement, '2025-12-31');
    const expectedCutoff = Date.parse('2025-12-31T23:59:59.999+08:00');
    expect(calls[1]).toEqual({ action: 'list', symbol: '600519.SH', cutoffMs: expectedCutoff });
    expect(view.find('lookup-list-error')).not.toBeNull();

    await setInputValue(view.find('lookup-question') as HTMLInputElement, '合同负债');
    expect(view.find('lookup-list-error')).not.toBeNull();

    failList = false;
    await act(async () => view.find('lookup-retry')!.click());
    expect(calls[2]).toEqual({ action: 'list', symbol: '600519.SH', cutoffMs: expectedCutoff });
    expect(view.find('lookup-list-error')).toBeNull();
    expect((view.find('lookup-question') as HTMLInputElement).value).toBe('合同负债');
    expect((view.find('lookup-file') as HTMLInputElement).checked).toBe(false);
    expect((view.find('lookup-submit') as HTMLButtonElement).disabled).toBe(true);

    // Changing to an invalid symbol clears any active list error without issuing a list request.
    failList = true;
    await setInputValue(view.find('lookup-date') as HTMLInputElement, '2025-11-30');
    expect(view.find('lookup-list-error')).not.toBeNull();
    const callsBeforeInvalid = calls.length;
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '600519');
    expect(calls.length).toBe(callsBeforeInvalid);
    expect(view.find('lookup-list-error')).toBeNull();

    // Recovering via date change clears prior list error on valid symbol.
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '000001.SZ');
    expect(view.find('lookup-list-error')).not.toBeNull();
    failList = false;
    await setInputValue(view.find('lookup-date') as HTMLInputElement, '2025-10-31');
    expect(view.find('lookup-list-error')).toBeNull();
    expect(view.find('lookup-file')).not.toBeNull();
  } finally {
    await view.unmount();
  }
});

it('ignores stale list results and errors after switching symbol', async () => {
  type ListResult = Awaited<ReturnType<NonNullable<FinagentClient['filings']>['command']>>;
  const pending: Array<{ symbol: string; gate: ReturnType<typeof deferred<ListResult>> }> = [];
  const client: FinagentClient = { ...fallbackClient, filings: {
    command: (input: FilingCommand) => {
      if (input.action === 'list') {
        const gate = deferred<ListResult>();
        pending.push({ symbol: input.symbol, gate });
        return gate.promise;
      }
      return Promise.resolve({ ok: false as const, error: { code: 'unsupported' } } as never);
    },
    drop: async () => { throw new Error('Unexpected drop'); },
  } };
  const view = await renderSearch(client, '600519.SH');
  try {
    expect(pending.map(p => p.symbol)).toEqual(['600519.SH']);

    // Switch to 000001.SZ while 600519.SH is still pending, and resolve 000001.SZ first.
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '000001.SZ');
    expect(pending.map(p => p.symbol)).toEqual(['600519.SH', '000001.SZ']);
    await act(async () => {
      pending[1].gate.resolve({ ok: true, data: { documents: [makeDoc('sz-doc', '000001.SZ', 'sz.pdf')], jobs: [] } });
    });
    expect(view.container.textContent).toContain('sz.pdf');

    // Late resolution from 600519.SH must not overwrite 000001.SZ.
    await act(async () => {
      pending[0].gate.resolve({ ok: true, data: { documents: [makeDoc('sh-doc', '600519.SH', 'sh.pdf')], jobs: [] } });
    });
    expect(view.container.textContent).toContain('sz.pdf');
    expect(view.container.textContent).not.toContain('sh.pdf');

    // Switch to 600036.SH (pending), then to 601318.SH (resolved), then fail 600036.SH late.
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '600036.SH');
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '601318.SH');
    expect(pending.map(p => p.symbol)).toEqual(['600519.SH', '000001.SZ', '600036.SH', '601318.SH']);
    await act(async () => {
      pending[3].gate.resolve({ ok: true, data: { documents: [makeDoc('pa-doc', '601318.SH', 'pingan.pdf')], jobs: [] } });
    });
    await act(async () => {
      pending[2].gate.reject(new Error('late network error'));
    });
    expect(view.find('lookup-list-error')).toBeNull();
    expect(view.container.textContent).toContain('pingan.pdf');

    // Switch to 600000.SH (pending), then to an invalid symbol, then resolve 600000.SH late.
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '600000.SH');
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '600000');
    await act(async () => {
      pending[4].gate.resolve({ ok: true, data: { documents: [makeDoc('pf-doc', '600000.SH', 'spdb.pdf')], jobs: [] } });
    });
    expect(view.find('lookup-file')).toBeNull();
    expect(view.find('lookup-list-error')).toBeNull();

    // Switch to 600519.SH (pending), then to 000858.SZ (resolved), then return a stale { ok: false, error } for 600519.SH.
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '600519.SH');
    await setInputValue(view.find('lookup-symbol') as HTMLInputElement, '000858.SZ');
    expect(pending.map(p => p.symbol)).toEqual(['600519.SH', '000001.SZ', '600036.SH', '601318.SH', '600000.SH', '600519.SH', '000858.SZ']);
    await act(async () => {
      pending[6].gate.resolve({ ok: true, data: { documents: [makeDoc('wl-doc', '000858.SZ', 'wuliangye.pdf')], jobs: [] } });
    });
    await act(async () => {
      pending[5].gate.resolve({ ok: false, error: { code: 'FILING_IO', message: 'late io error' } });
    });
    expect(view.find('lookup-list-error')).toBeNull();
    expect(view.container.textContent).toContain('wuliangye.pdf');
  } finally {
    await view.unmount();
  }
});

const makeReport = (id: string, symbol: string, question: string): ResearchReport => ({
  id,
  symbol,
  generatedAt: cutoffMs,
  summary: '',
  stance: 'neutral',
  confidence: 0.5,
  sections: [],
  bullCase: [],
  bearCase: [],
  catalysts: [],
  risks: [],
  capabilityRuns: [],
  runStatus: 'completed',
  plan: {
    version: 1,
    id: 'plan-' + id,
    cutoffMs,
    strategyVersion: 'v1',
    model: { provider: 'local', model: 'local', config: 'local' },
    snapshotId: 'snap-' + id,
    capabilityIds: [],
    request: {
      version: 1,
      symbol,
      question,
      timeZone: 'Asia/Shanghai',
      mode: 'quick',
      allowedSources: ['company'],
      strategyId: 'value',
      model: 'local',
      permissions: { personalNotes: false, portfolio: false, externalModel: false },
      budget: { toolCalls: 1, modelCalls: 1 },
    },
  },
});

it('runs a new search and clears busy state when report.id changes mid-flight', async () => {
  type SearchResult = Awaited<ReturnType<NonNullable<NonNullable<FinagentClient['filings']>['search']>>>;
  const { createRoot } = await import('react-dom/client');
  const { DocumentSearch } = await import('./DocumentSearch');
  const pending: Array<{ reportId?: string; gate: ReturnType<typeof deferred<SearchResult>> }> = [];
  const client: FinagentClient = { ...fallbackClient, filings: {
    command: async () => { throw new Error('Unexpected command'); },
    drop: async () => { throw new Error('Unexpected drop'); },
    search: async input => {
      const gate = deferred<SearchResult>();
      pending.push({ reportId: 'reportId' in input ? input.reportId : undefined, gate });
      return gate.promise;
    },
  } };
  const report1 = makeReport('r1', '600519.SH', '营业收入');
  const report2 = makeReport('r2', '600519.SH', '营业收入');
  const container = document_container();
  const root = createRoot(container);
  const render = (report: ResearchReport) => act(async () => root.render(withI18n(<FinagentClientProvider client={client}>
    <DocumentSearch symbol="600519.SH" report={report} close={() => {}} />
  </FinagentClientProvider>, 'zh-CN')));
  try {
    await render(report1);
    expect(pending.map(p => p.reportId)).toEqual(['r1']);
    expect(container.querySelector('[role="status"]')).not.toBeNull();

    // Switching report.id while r1 search is still pending must start r2 and not stay stuck in busy.
    await render(report2);
    expect(pending.map(p => p.reportId)).toEqual(['r1', 'r2']);
    expect(container.querySelector('[role="status"]')).not.toBeNull();

    const hit2 = hit('s2', '报告二命中内容');
    await act(async () => {
      pending[1].gate.resolve({
        ok: true,
        data: { terms: ['营业收入'], expanded: [], documents: 1, hits: [hit2], stop: 'located', elapsedMs: 1, cutoffMs },
      });
    });
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.textContent).toContain('报告二命中内容');

    // Late resolution from r1 must be ignored.
    const hit1 = hit('s1', '报告一过期内容');
    await act(async () => {
      pending[0].gate.resolve({
        ok: true,
        data: { terms: ['营业收入'], expanded: [], documents: 1, hits: [hit1], stop: 'located', elapsedMs: 1, cutoffMs },
      });
    });
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.textContent).toContain('报告二命中内容');
    expect(container.textContent).not.toContain('报告一过期内容');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
