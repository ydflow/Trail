import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { Kline, ResearchReport, ResearchRunSummary } from '@finagent/core';
import { installHappyDom } from '../../../test/setupHappyDom';
import { desktopPageAtom, selectedReportAtom, watchlistAtom, workspaceRefreshAtom } from '../../../atoms';
import { FinagentClientProvider, fallbackClient, type FinagentClient } from '../../../client';
import { useResearchIndex, useWatchlist } from './useDesktopData';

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
    await act(async () => { store.set(desktopPageAtom, 'tasks'); });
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

it('keeps archive summaries across pages and refreshes, retries unreadable versions, and previews only the latest report', async () => {
  const symbol = '600519.SH';
  const versions = [3, 2, 1].map(n => ({ id: 'r' + n, symbol, generatedAt: n }));
  const reads: string[] = [];
  const client: FinagentClient = {
    ...fallbackClient,
    research: {
      ...fallbackClient.research!,
      listReportVersions: async () => ({ ok: true, data: versions }),
      getReport: async ({ reportId }) => {
        reads.push(reportId);
        const id = reportId === 'r1' ? 'r2' : reportId;
        return { ok: true, data: { symbol, id, generatedAt: 1, summary: 'summary ' + id } as ResearchReport };
      },
    },
  };
  let index!: ReturnType<typeof useResearchIndex>;
  function Probe() {
    index = useResearchIndex();
    return null;
  }
  const store = createStore();
  store.set(desktopPageAtom, 'tasks');
  const root = createRoot(document.createElement('div'));
  try {
    await act(async () => root.render(<Provider store={store}>
      <FinagentClientProvider client={client}><Probe /></FinagentClientProvider>
    </Provider>));
    expect(reads).toEqual(['r3']);
    await act(async () => { store.set(desktopPageAtom, 'archive'); });
    expect(reads).toEqual(['r3', 'r2', 'r1']);
    expect(versions.map(item => index.summaries?.get(item.id))).toEqual(['summary r3', 'summary r2', undefined]);
    expect(index.reports?.map(item => item.id)).toEqual(['r3']);
    expect(index.incomplete).toBe(false);
    reads.length = 0;
    await act(async () => { store.set(desktopPageAtom, 'tasks'); });
    expect(reads).toEqual([]);
    await act(async () => { store.set(desktopPageAtom, 'archive'); });
    expect(reads).toEqual(['r1']);
    reads.length = 0;
    await act(async () => { store.set(workspaceRefreshAtom, 1); });
    expect(reads).toEqual(['r3', 'r1']);
    expect(index.summaries?.get('r2')).toBe('summary r2');
  } finally {
    await act(async () => root.unmount());
  }
});

const day = (n: number) => 1_750_000_000 + n * 86_400;
function bar(symbol: string, timestamp: number, close: number, extra: Partial<Kline> = {}): Kline {
  return { symbol, timestamp, open: close, high: close, low: close, close, volume: 1, ...extra };
}

for (const [name, bars, expected] of [
  ['keeps only verified bars of the requested symbol, oldest first', [
    bar('AAPL.US', day(4), 102),
    bar('MSFT.US', day(2), 999),
    bar('AAPL.US', day(1), 100),
    bar('AAPL.US', day(3), 800, { timestampUnverified: true }),
  ], [100, 102]],
  ['drops bars without a usable time or price', [
    bar('AAPL.US', day(3), 103),
    bar('AAPL.US', Number.NaN, 500),
    bar('AAPL.US', 0, 501),
    bar('AAPL.US', day(2), Number.NaN),
    bar('AAPL.US', day(2), 0),
    bar('AAPL.US', day(1), 101),
  ], [101, 103]],
  ['stays empty when no bar is usable', [
    bar('MSFT.US', day(1), 999),
    bar('AAPL.US', day(2), 800, { timestampUnverified: true }),
  ], []],
] satisfies [string, Kline[], number[]][]) {
  it(`watchlist sparkline ${name}`, async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      market: { ...fallbackClient.market, getKline: async () => ({ ok: true, data: bars }) },
    };
    let series: Record<string, number[]> = {};
    function Probe() {
      series = useWatchlist().series;
      return null;
    }
    const store = createStore();
    store.set(watchlistAtom, ['AAPL.US']);
    const root = createRoot(document.createElement('div'));
    try {
      await act(async () => root.render(<Provider store={store}>
        <FinagentClientProvider client={client}><Probe /></FinagentClientProvider>
      </Provider>));
      expect(series['AAPL.US']).toEqual(expected);
    } finally {
      await act(async () => root.unmount());
    }
  });
}
