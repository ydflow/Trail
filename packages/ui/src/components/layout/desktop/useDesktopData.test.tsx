import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { ResearchReport, ResearchRunSummary } from '@finagent/core';
import { installHappyDom } from '../../../test/setupHappyDom';
import { desktopPageAtom, selectedReportAtom, workspaceRefreshAtom } from '../../../atoms';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../../client';
import { useResearchIndex } from './useDesktopData';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

it('keeps the last report when a newer attempt fails, reuses it across pages, and rejects mismatched IPC data', async () => {
  const completed: ResearchRunSummary = {
    id: 'job', startedAt: 1, reportId: 'latest', symbol: 'AAPL.US', status: 'completed',
    completedCapabilities: [], failedCapabilities: [], plannedCapabilities: [],
  };
  const runs: ResearchRunSummary[] = [
    { ...completed, id: 'failed', startedAt: 2, status: 'failed', reportId: undefined },
    { ...completed, id: 'older', startedAt: 0, reportId: 'older' },
    completed,
  ];
  let symbol = completed.symbol;
  const reads: string[] = [];
  const client: FinagentClient = {
    ...fallbackClient,
    research: {
      ...fallbackClient.research!,
      listRuns: async () => ({ ok: true, data: runs }),
      getReport: async ({ reportId }) => {
        reads.push(reportId);
        return { ok: true, data: { symbol, id: reportId, generatedAt: 1 } as ResearchReport };
      },
    },
  };
  function Probe() {
    const index = useResearchIndex();
    return <div>{index.runs?.[0]?.status}/{index.reports?.map(item => item.id).join(',') || 'unavailable'}
      {index.graphReport && '/graph:' + index.graphReport.id}{index.incomplete && '/partial'}</div>;
  }
  const store = createStore();
  const node = document.createElement('div');
  const root = createRoot(node);
  try {
    await act(async () => root.render(<Provider store={store}>
      <FinagentClientProvider client={client}><Probe /></FinagentClientProvider>
    </Provider>));
    expect(node.textContent).toBe('failed/latest');
    await act(async () => { store.set(desktopPageAtom, 'archive'); });
    expect(reads).toEqual(['latest']);
    symbol = 'TSLA.US';
    await act(async () => { store.set(workspaceRefreshAtom, 1); });
    expect(node.textContent).toBe('failed/unavailable/partial');
    symbol = 'AAPL.US';
    await act(async () => { store.set(workspaceRefreshAtom, 2); });
    expect(node.textContent).toBe('failed/latest');
    expect(reads).toEqual(['latest', 'latest', 'latest']);
    await act(async () => {
      store.set(desktopPageAtom, 'graph');
      store.set(selectedReportAtom, { symbol, reportId: 'older' });
    });
    expect(node.textContent).toBe('failed/latest/graph:older');
    expect(reads.at(-1)).toBe('older');
  } finally {
    await act(async () => root.unmount());
  }
});
