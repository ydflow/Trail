import { useEffect, useRef, useState } from 'react';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { isMainlandStockSymbol, type ResearchReport, type ResearchRunSummary } from '@finagent/core';
import {
  desktopPageAtom, fetchQuoteAtom, isQuoteStaleAtom, quoteCacheAtomFamily,
  mainlandSourceRevisionAtom,
  watchlistAtom, workspaceRefreshAtom,
} from '../../../atoms';
import { TERMINAL_RUN_STATUSES } from '../../../atoms/researchAtoms';
import { thesesNeedingReview } from '../../../atoms/todayAtoms';
import { useWatchlistNames } from '../../stock/useWatchlistNames';
import { useFinagentClient } from '../../../client';

export const SYMBOL_REGEX = /^[A-Z0-9]{1,6}\.(US|HK|SG|SH|SZ|HAS)$/;

// The shared research panel opens the latest result for a symbol. Do not
// present older versions as individually addressable until it supports IDs.
export function latestBySymbol<T extends { symbol: string }>(items: T[], time: (item: T) => number): T[] {
  const latest = new Map<string, T>();
  for (const item of items) {
    const previous = latest.get(item.symbol);
    if (!previous || time(previous) < time(item)) latest.set(item.symbol, item);
  }
  return [...latest.values()].sort((a, b) => time(b) - time(a));
}

interface ResearchIndex {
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
  const reportCache = useRef(new Map<string, ResearchReport>());
  useEffect(() => { reportCache.current.clear(); }, [research, revision]);
  const [index, setIndex] = useState<ResearchIndex>({ reports: null, runs: null, reviews: null, loading: true, incomplete: false });
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      const [runs, theses] = await Promise.all([
        research?.listRuns().catch(() => null),
        thesis?.list().catch(() => null),
      ]);
      if (disposed) return;
      // Match the existing panel's latest report-bearing run, even after a
      // more recent attempt failed. Avoid reading every historical report.
      const latest = latestBySymbol(runs?.ok ? runs.data.filter(run => run.reportId) : [], run => run.startedAt);
      const records = await Promise.all(latest.map(async run => {
        const reportId = run.reportId!;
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
        runs: runs?.ok ? latestBySymbol(runs.data, run => run.startedAt) : null,
        reports: runs?.ok ? reports.sort((a, b) => b.generatedAt - a.generatedAt) : null,
        incomplete: reports.length !== records.length,
        reviews: theses?.ok ? thesesNeedingReview(theses.data).length : null,
        loading: false,
      });
      if (runs?.ok && runs.data.some(run => !(run.status in TERMINAL_RUN_STATUSES))) {
        timer = setTimeout(load, 3000);
      }
    }
    void load();
    return () => { disposed = true; clearTimeout(timer); };
  }, [page, research, thesis, revision]);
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
