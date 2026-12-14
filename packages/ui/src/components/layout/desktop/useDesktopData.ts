import { useEffect, useRef, useState } from 'react';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { isMainlandStockSymbol, type ResearchReport, type ResearchReportVersion, type ResearchRunSummary } from '@finagent/core';
import {
  desktopPageAtom, selectedReportAtom, fetchQuoteAtom, isQuoteStaleAtom, quoteCacheAtomFamily,
  mainlandSourceRevisionAtom,
  watchlistAtom, workspaceRefreshAtom,
} from '../../../atoms';
import { TERMINAL_RUN_STATUSES } from '../../../atoms/researchAtoms';
import { thesesNeedingReview } from '../../../atoms/todayAtoms';
import { useWatchlistNames } from '../../stock/useWatchlistNames';
import { useFinagentClient } from '../../../client';

export const SYMBOL_REGEX = /^[A-Z0-9]{1,6}\.(US|HK|SG|SH|SZ|HAS)$/;

// Keep the desk preview light. The archive uses the version index, not these previews.
export function latestBySymbol<T extends { symbol: string }>(items: T[], time: (item: T) => number): T[] {
  const latest = new Map<string, T>();
  for (const item of items) {
    const previous = latest.get(item.symbol);
    if (!previous || time(previous) < time(item)) latest.set(item.symbol, item);
  }
  return [...latest.values()].sort((a, b) => time(b) - time(a));
}

interface ResearchIndex {
  versions: ResearchReportVersion[] | null;
  reports: ResearchReport[] | null;
  runs: ResearchRunSummary[] | null;
  reviews: number | null;
  loading: boolean;
  incomplete: boolean;
}

export function useResearchIndex(): ResearchIndex {
  const { research, thesis } = useFinagentClient();
  const page = useAtomValue(desktopPageAtom);
  const revision = useAtomValue(workspaceRefreshAtom);
  const selection = useAtomValue(selectedReportAtom);
  const graphId = page === 'graph' ? selection?.reportId : undefined;
  const reportCache = useRef(new Map<string, ResearchReport>());
  useEffect(() => { reportCache.current.clear(); }, [research, revision]);
  const [index, setIndex] = useState<ResearchIndex>({ versions: null, reports: null, runs: null, reviews: null, loading: true, incomplete: false });
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      const [runs, theses, catalog] = await Promise.all([
        research?.listRuns().catch(() => null),
        thesis?.list().catch(() => null),
        research?.listReportVersions?.({}).catch(() => null),
      ]);
      if (disposed) return;
      const versions = catalog?.ok ? catalog.data : runs?.ok ? runs.data.flatMap(run => run.reportId
        ? [{ id: run.reportId, symbol: run.symbol, generatedAt: run.finishedAt ?? run.startedAt }] : []) : null;
      const latest = latestBySymbol(versions ?? [], item => item.generatedAt);
      const pinned = versions?.find(v => v.id === graphId);
      if (pinned && !latest.includes(pinned)) latest.push(pinned);
      const records = await Promise.all(latest.map(async run => {
        const reportId = run.id;
        const cached = reportCache.current.get(reportId);
        if (cached?.symbol === run.symbol) return cached;
        const response = await research?.getReport({ reportId }).catch(() => null);
        const report = response?.ok && response.data;
        return report && report.id === reportId && report.symbol === run.symbol ? report : null;
      }));
      if (disposed) return;
      const reports = records.filter((item): item is ResearchReport => !!item);
      reportCache.current = new Map(reports.map(report => [report.id, report]));
      setIndex({
        versions,
        runs: runs?.ok ? runs.data : null,
        reports: versions ? reports.sort((a, b) => b.generatedAt - a.generatedAt) : null,
        incomplete: reports.length !== records.length || (!!research?.listReportVersions && !catalog?.ok),
        reviews: theses?.ok ? thesesNeedingReview(theses.data).length : null,
        loading: false,
      });
      if (runs?.ok && runs.data.some(run => !(run.status in TERMINAL_RUN_STATUSES))) {
        timer = setTimeout(load, 3000);
      }
    }
    void load();
    return () => { disposed = true; clearTimeout(timer); };
  }, [page, research, thesis, revision, graphId]);
  return index;
}

export type DesktopIndex = ReturnType<typeof useResearchIndex>;

export function useWatchlist() {
  const client = useFinagentClient();
  const store = useStore();
  const watchlist = useAtomValue(watchlistAtom);
  const names = useWatchlistNames(watchlist);
  const fetchQuote = useSetAtom(fetchQuoteAtom);
  const revision = useAtomValue(workspaceRefreshAtom);
  const sourceRevision = useAtomValue(mainlandSourceRevisionAtom);
  const daily = useRef(new Map<string, Promise<number[]>>());
  const [series, setSeries] = useState<Record<string, number[]>>({});

  useEffect(() => {
    for (const symbol of watchlist) {
      if (store.get(isQuoteStaleAtom(symbol))) void fetchQuote({ client, symbol });
    }
    const interval = setInterval(() => {
      for (const symbol of watchlist) void fetchQuote({ client, symbol });
    }, 30_000);
    return () => clearInterval(interval);
  }, [client, fetchQuote, store, watchlist]);

  // One short daily series per visible ticker, shared by the rail and desk.
  useEffect(() => { daily.current.clear(); }, [revision]);
  useEffect(() => {
    if (!sourceRevision) return;
    for (const key of daily.current.keys()) if (isMainlandStockSymbol(key)) daily.current.delete(key);
    setSeries(current => Object.fromEntries(Object.entries(current).filter(([key]) => !isMainlandStockSymbol(key))));
  }, [sourceRevision]);
  useEffect(() => {
    let disposed = false;
    for (const symbol of watchlist.slice(0, 5)) {
      if (!daily.current.has(symbol)) {
        daily.current.set(symbol, client.market.getKline({ symbol, period: '1d', limit: 30 })
          .then(result => result.ok ? result.data.slice().sort((a, b) => a.timestamp - b.timestamp)
            .map(bar => bar.close).filter(Number.isFinite) : [])
          .catch(() => []));
      }
      void daily.current.get(symbol)?.then(closes => {
        if (!disposed) setSeries(current => current[symbol] === closes ? current : { ...current, [symbol]: closes });
      });
    }
    return () => { disposed = true; };
  }, [client, watchlist, revision, sourceRevision]);
  return { watchlist, names, series };
}

export function useQuote(symbol: string) {
  const cache = useAtomValue(quoteCacheAtomFamily(symbol));
  const quote = cache.isDemo ? null : cache.data;
  const value = quote?.changePercent;
  const change = value != null && Number.isFinite(value)
    ? (value > 0 ? '+' : '') + value.toFixed(2) + '%' : '—';
  const direction = !value ? 'flat' : value > 0 ? 'up' : 'down';
  return { quote, change, direction, loading: cache.loading, stale: !!cache.error && !!quote };
}
