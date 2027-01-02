import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { ResearchReport, ResearchRunSummary } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { activeSymbolAtom, selectedReportAtom } from '../../atoms/workspaceAtoms';
import { researchReportAtom, researchRunsAtom } from '../../atoms/researchAtoms';

let restore: () => void;
let ResearchPanel: typeof import('./ResearchPanel')['ResearchPanel'];
let createRoot: typeof import('react-dom/client')['createRoot'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  // Load react-dom after happy-dom is installed so its event listeners attach to the test DOM.
  ({ createRoot } = await import('react-dom/client'));
  ({ ResearchPanel } = await import('./ResearchPanel'));
});
afterAll(() => restore());

it('accepts dotted US class symbols at the research entry', async () => {
  const { RESEARCH_ENTRY_SYMBOL_REGEX } = await import('./ResearchPanel');
  expect(RESEARCH_ENTRY_SYMBOL_REGEX.test('BRK.B.US')).toBe(true);
  expect(RESEARCH_ENTRY_SYMBOL_REGEX.test('AAPL.US')).toBe(true);
  expect(RESEARCH_ENTRY_SYMBOL_REGEX.test('600519.SH')).toBe(true);
  expect(RESEARCH_ENTRY_SYMBOL_REGEX.test('XYZ')).toBe(false);
  expect(RESEARCH_ENTRY_SYMBOL_REGEX.test('ABC.SH')).toBe(false);
});

it('reopens on a dotted US class symbol from a previous run instead of skipping it', async () => {
  const store = createStore();
  const runs = [
    { id: 'run-brk', symbol: 'BRK.B.US', reportId: 'R-brk', status: 'completed', startedAt: 2, plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [] },
    { id: 'run-aapl', symbol: 'AAPL.US', reportId: 'R-aapl', status: 'completed', startedAt: 1, plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [] },
  ] as unknown as ResearchRunSummary[];
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => ({ ok: true as const, data: runs }),
    listReports: async () => ({ ok: true as const, data: [] }),
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research };
  const client = { ...fallbackClient, research };
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}><FinagentClientProvider client={client}><ResearchPanel /></FinagentClientProvider></Provider></TestI18n>));
    expect(store.get(activeSymbolAtom)).toBe('BRK.B.US');
  } finally { await act(async () => root.unmount()); container.remove(); delete (window as unknown as { electronAPI?: unknown }).electronAPI; }
});

it('rejects an invalid code from the top bar with a visible alert and keeps the selected symbol', async () => {
  const store = createStore(); store.set(activeSymbolAtom, 'NVDA.US');
  const started: unknown[] = [];
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => ({ ok: true as const, data: [] }),
    listReports: async () => ({ ok: true as const, data: [] }),
    start: async (input: unknown) => { started.push(input); return { ok: true as const, data: {} as ResearchRunSummary }; },
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research };
  const client = { ...fallbackClient, research };
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}><FinagentClientProvider client={client}><ResearchPanel /></FinagentClientProvider></Provider></TestI18n>));
    expect(container.querySelector('[role="alert"]')).toBeNull();
    const input = container.querySelector('.trail-research-command-search input') as HTMLInputElement;
    expect(input).toBeTruthy();
    for (const value of ['ABC.SH', 'XYZ']) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      const alert = container.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent?.trim()).toBeTruthy();
      expect(started).toHaveLength(0);
      expect(store.get(activeSymbolAtom)).toBe('NVDA.US');
    }
  } finally { await act(async () => root.unmount()); container.remove(); delete (window as unknown as { electronAPI?: unknown }).electronAPI; }
});

it('waits for the selected run’s report and keeps a late save receipt with its original report', async () => {
  const old: ResearchReport = {
    id: 'R1', symbol: 'AAPL.US', generatedAt: 1, summary: 'First report', stance: 'bearish',
    confidence: 0.31, bullCase: [], bearCase: [], catalysts: [], risks: [], sections: [], capabilityRuns: [], runStatus: 'completed',
  };
  const latest: ResearchReport = { ...old, id: 'R2', summary: 'Second report', stance: 'bullish', confidence: 0.82 };
  const other: ResearchReport = { ...old, id: 'R3', symbol: 'NVDA.US' };
  const runs: ResearchRunSummary[] = [latest, other].map((report) => ({
    id: 'run-' + report.id, symbol: report.symbol, reportId: report.id, status: 'completed',
    startedAt: 1, plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [],
  }));
  let finishLoad!: (report?: ResearchReport) => void;
  let finishSave!: () => void;
  const saved: Array<{ symbol: string; reportId: string }> = [];
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => ({ ok: true as const, data: runs }),
    getReport: async ({ reportId }: { reportId: string }) => {
      const data = reportId === other.id ? other : await new Promise<ResearchReport | undefined>((resolve) => { finishLoad = resolve; });
      return { ok: true as const, data };
    },
  };
  const thesis = { saveFromReport: async (source: { symbol: string; reportId: string }) => {
    saved.push(source);
    await new Promise<void>((resolve) => { finishSave = resolve; });
    return { ok: true, data: { id: 'saved', symbol: source.symbol } };
  } };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research, thesis };
  const store = createStore();
  store.set(activeSymbolAtom, old.symbol);
  store.set(researchReportAtom, old);
  const container = document.createElement('div');
  const root = createRoot(container);
  const rail = () => container.querySelector('#research-decision')!;
  const saveButton = () => container.querySelector<HTMLButtonElement>('[data-testid="research-next-action"] button:last-child');
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}>
      <FinagentClientProvider client={fallbackClient}><ResearchPanel /></FinagentClientProvider>
    </Provider></TestI18n>));
    expect(rail().textContent).toContain('Loading the latest report');
    expect(rail().textContent).not.toContain('31%');
    expect(container.textContent).toContain('Previous report');
    expect(saveButton()).toBeNull();
    await act(async () => finishLoad());
    expect(rail().textContent).toContain('Couldn’t load the latest report');
    await act(async () => { rail().querySelector('button')!.click(); });
    await act(async () => finishLoad(latest));
    expect(rail().textContent).toContain('82%');
    await act(async () => saveButton()!.click());
    expect(saved).toEqual([{ symbol: latest.symbol, reportId: latest.id }]);
    await act(async () => store.set(activeSymbolAtom, other.symbol));
    await act(async () => finishSave());
    expect(container.querySelector('[data-testid="thesis-saved-banner"]')).toBeNull();
    expect(saveButton()).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  }
});

it('only measures known data collection and shows the actual phase before and after it', async () => {
  const run: ResearchRunSummary = {
    id: 'run', symbol: 'NVDA.US', status: 'queued', startedAt: 1,
    plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [],
  };
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => ({ ok: true as const, data: [run] }),
    listReports: async () => ({ ok: true as const, data: [] }),
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research };
  const store = createStore();
  const container = document.createElement('div');
  const root = createRoot(container);
  const progress = () => container.querySelector('[role="progressbar"]');
  const status = () => container.querySelector('.trail-pilot-progress [role="status"]')?.textContent;
  try {
    await act(async () => root.render(
      <TestI18n><Provider store={store}><FinagentClientProvider client={{ ...fallbackClient, research }}>
        <ResearchPanel />
      </FinagentClientProvider></Provider></TestI18n>
    ));
    expect(status()).toBe('Queued');
    expect(progress()).toBeNull();
    await act(async () => { store.set(researchRunsAtom, [{ ...run, status: 'fetching' }]); });
    expect(status()).toBe('Collecting data');
    expect(progress()).toBeNull();
    const fetching: ResearchRunSummary = {
      ...run, status: 'fetching', plannedCapabilities: ['market.quote', 'company.profile', 'research.news'],
      completedCapabilities: ['market.quote'], failedCapabilities: ['company.profile'],
    };
    await act(async () => { store.set(researchRunsAtom, [fetching]); });
    expect(progress()?.getAttribute('aria-valuenow')).toBe('2');
    expect(progress()?.getAttribute('aria-valuemax')).toBe('3');
    expect(progress()?.getAttribute('aria-valuetext')).toContain('1 failed');
    expect(container.querySelector('.trail-pilot-stage-list')?.textContent).not.toContain('Analyze valuation');
    await act(async () => { store.set(researchRunsAtom, [{ ...fetching, status: 'synthesizing' }]); });
    expect(status()).toBe('Writing the report');
    expect(progress()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  }
});

it('shows the actual security currency as information without a fake dropdown', async () => {
  const store = createStore(); store.set(activeSymbolAtom, '0700.HK');
  const research = { ...fallbackClient.research!, listRuns: async () => ({ ok: true as const, data: [] }), listReports: async () => ({ ok: true as const, data: [] }) };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research };
  const client = { ...fallbackClient, research, market: { ...fallbackClient.market, getStaticInfo: async () => ({ ok: true as const, data: { symbol: '0700.HK', name: 'Tencent', currency: 'HKD' } }) } };
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}><FinagentClientProvider client={client}><ResearchPanel /></FinagentClientProvider></Provider></TestI18n>));
    const label = container.querySelector('[data-testid="research-quote-currency"]');
    expect(label?.textContent).toContain('HKD');
    expect(label?.textContent).not.toContain('USD');
    expect(label?.textContent).not.toContain('⌄');
    expect(label?.getAttribute('title')).toContain('Informational');
  } finally { await act(async () => root.unmount()); container.remove(); delete (window as unknown as { electronAPI?: unknown }).electronAPI; }
});

it('hydrates an interrupted run, exposes recovery actions, and shows a resume error', async () => {
  const run: ResearchRunSummary = {
    id: 'saved-run', symbol: 'NVDA.US', status: 'interrupted', startedAt: 1,
    plannedCapabilities: ['research.news'], completedCapabilities: ['research.news'],
    failedCapabilities: [], recoverable: true,
  };
  let resumed = '';
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => ({ ok: true as const, data: [run] }),
    listReports: async () => ({ ok: true as const, data: [] }),
    resume: async ({ runId }: { runId: string }) => {
      resumed = runId;
      return { ok: false as const, error: { code: 'RESEARCH_IDENTITY_CHANGED', message: 'Restore the original model.' } };
    },
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research };
  const store = createStore();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<TestI18n><Provider store={store}>
        <FinagentClientProvider client={{ ...fallbackClient, research }}><ResearchPanel /></FinagentClientProvider>
      </Provider></TestI18n>);
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(store.get(activeSymbolAtom)).toBe('NVDA.US');
    const card = container.querySelector('[data-testid="research-recovery"]')!;
    expect(card.textContent).toContain('1 completed results saved');
    const buttons = Array.from(card.querySelectorAll('button'));
    expect(buttons.map((b) => b.textContent)).toEqual(['Resume', 'Restart from scratch', 'Discard run']);
    await act(async () => { buttons[0].click(); await new Promise((r) => setTimeout(r, 5)); });
    expect(resumed).toBe(run.id);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Restore the original model.');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  }
});

it('pins B across a late C response, binds A → B, and never substitutes C for a missing selection', async () => {
  const symbol = 'AAPL.US';
  const reports = ['C', 'B', 'A'].map((id, i): ResearchReport => ({
    id, symbol, generatedAt: 3 - i, summary: 'Only ' + id, stance: 'neutral', confidence: .5,
    bullCase: [], bearCase: [], catalysts: [], risks: [], sections: [], capabilityRuns: [], runStatus: 'completed',
  }));
  const runs = reports.map(({ id, generatedAt }): ResearchRunSummary => ({
    id: 'run-' + id, symbol, reportId: id, status: 'completed', startedAt: generatedAt,
    plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [],
  }));
  const pairs: unknown[] = [];
  let resolveLatest!: (value: ResearchReport) => void;
  const latest = new Promise<ResearchReport>(resolve => { resolveLatest = resolve; });
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => ({ ok: true as const, data: runs }),
    listReports: async () => ({ ok: true as const, data: reports }),
    getReport: async ({ reportId }: { reportId: string }) => ({
      ok: true as const, data: reportId === 'C' ? await latest : reports.find(r => r.id === reportId),
    }),
    getDiff: async (input: { symbol: string }) => {
      pairs.push(input);
      return { ok: true as const, data: {
        symbol, id: 'AB', previousReportId: 'A', currentReportId: 'B', generatedAt: 2, changes: [], material: false,
      } };
    },
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research };
  const store = createStore();
  store.set(activeSymbolAtom, symbol);
  const node = document.createElement('div');
  const root = createRoot(node);
  const select = (id: string) => {
    const control = node.querySelector<HTMLSelectElement>('[data-testid="report-version"]')!;
    expect(control).not.toBeNull();
    control.value = id;
    control.dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}>
      <FinagentClientProvider client={{ ...fallbackClient, research }}><ResearchPanel /></FinagentClientProvider>
    </Provider></TestI18n>));
    await act(async () => select('B'));
    await act(async () => resolveLatest(reports[0]!));
    expect(node.textContent).toContain('Only B');
    expect(node.textContent).not.toContain('Only C');
    expect(pairs).toEqual([{ symbol, previousReportId: 'A', currentReportId: 'B' }]);
    expect(node.querySelector('[data-testid="what-changed"]')).not.toBeNull();
    await act(async () => select('C'));
    expect(pairs.at(-1)).toEqual({ symbol, previousReportId: 'B', currentReportId: 'C' });
    // A stale AB response to the BC request must be discarded.
    expect(node.querySelector('[data-testid="what-changed"]')).toBeNull();
    reports.splice(1, 1);
    await act(async () => select('B'));
    expect(node.querySelector('[data-testid="report-unavailable"]')).not.toBeNull();
    expect(node.querySelector('[data-testid="research-report"]')).toBeNull();
    expect(node.querySelector('[data-testid="research-next-action"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  }
});

it('does not rewind progress when the initial snapshot arrives late and unsubscribes on exit', async () => {
  const symbol = '600519.SH';
  const queued: ResearchRunSummary = {
    id: 'current', symbol, status: 'queued', startedAt: 1,
    plannedCapabilities: ['company.profile'], completedCapabilities: [], failedCapabilities: [],
  };
  let snapshot!: (runs: ResearchRunSummary[]) => void;
  let notify!: (run: ResearchRunSummary) => void;
  let stopped = false;
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => ({ ok: true as const, data: await new Promise<ResearchRunSummary[]>(resolve => { snapshot = resolve; }) }),
    onProgress: (listener: typeof notify) => { notify = listener; return () => { stopped = true; }; },
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research };
  const store = createStore();
  store.set(activeSymbolAtom, symbol);
  const root = createRoot(document.createElement('div'));
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}>
      <FinagentClientProvider client={{ ...fallbackClient, research }}><ResearchPanel /></FinagentClientProvider>
    </Provider></TestI18n>));
    await act(async () => notify({ ...queued, status: 'fetching' }));
    await act(async () => snapshot([queued]));
    expect(store.get(researchRunsAtom)[0]?.status).toBe('fetching');
    await act(async () => notify({ ...queued, status: 'cancelled' }));
    await act(async () => notify(queued));
    expect(store.get(researchRunsAtom)[0]?.status).toBe('cancelled');
  } finally {
    await act(async () => root.unmount());
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  }
  expect(stopped).toBe(true);
});

it('keeps a new selection and progress when a recovery command returns out of order', async () => {
  const interrupted: ResearchRunSummary = {
    id: 'previous', symbol: 'NVDA.US', status: 'interrupted', startedAt: 1, recoverable: true,
    plannedCapabilities: ['company.profile'], completedCapabilities: [], failedCapabilities: [],
  };
  let finish!: () => void;
  let snapshot!: () => void;
  let notify!: (run: ResearchRunSummary) => void;
  let firstRead = true;
  const research = {
    ...fallbackClient.research!,
    listRuns: async () => {
      if (!firstRead) await new Promise<void>(resolve => { snapshot = resolve; });
      firstRead = false;
      return { ok: true as const, data: [interrupted] };
    },
    resume: async () => {
      await new Promise<void>(resolve => { finish = resolve; });
      return { ok: true as const, data: { ...interrupted, status: 'recovering' as const } };
    },
    onProgress: (listener: typeof notify) => { notify = listener; return () => {}; },
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { research };
  const store = createStore();
  store.set(activeSymbolAtom, interrupted.symbol);
  const node = document.createElement('div');
  const root = createRoot(node);
  try {
    await act(async () => root.render(<TestI18n><Provider store={store}>
      <FinagentClientProvider client={{ ...fallbackClient, research }}><ResearchPanel /></FinagentClientProvider>
    </Provider></TestI18n>));
    await act(async () => node.querySelector<HTMLButtonElement>('[data-testid="research-recovery"] button')!.click());
    const selection = { symbol: 'AAPL.US', reportId: 'B' };
    await act(async () => {
      store.set(activeSymbolAtom, selection.symbol);
      store.set(selectedReportAtom, selection);
      finish();
    });
    await act(async () => {
      notify({ ...interrupted, status: 'fetching' });
      snapshot();
    });
    expect(store.get(activeSymbolAtom)).toEqual(selection.symbol);
    expect(store.get(selectedReportAtom)).toEqual(selection);
    expect(store.get(researchRunsAtom)[0]?.status).toEqual('fetching');
  } finally {
    await act(async () => root.unmount());
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  }
});
