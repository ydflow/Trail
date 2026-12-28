import { useEffect, useMemo, useRef, useState } from 'react';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { isMainlandStockSymbol, type Kline, type ResearchReport, type ResearchReportVersion, type ResearchRunSummary } from '@finagent/core';
import {
  desktopPageAtom, selectedReportAtom, fetchQuoteAtom, isQuoteStaleAtom, quoteCacheAtomFamily,
  deskPreview, mainlandSourceRevisionAtom,
  watchlistAtom, workspaceRefreshAtom,
} from '../../../atoms';
import { TERMINAL_RUN_STATUSES } from '../../../atoms/researchAtoms';
import { thesesNeedingReview } from '../../../atoms/todayAtoms';
import { isDeskQuote } from './deskFeed';
import { useWatchlistNames } from '../../stock/useWatchlistNames';
import { useFinagentClient } from '../../../client';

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
  allVersions?: ResearchReportVersion[] | null;
  versions: ResearchReportVersion[] | null;
  reports: ResearchReport[] | null;
  summaries?: Map<string, string | undefined>;
  runs: ResearchRunSummary[] | null;
  tracking?: import('@finagent/core').TrackingResult;
  archive?: import('@finagent/core').ArchiveItem[];
  reviews: number | null;
  firstReviewSymbol?: string;
  graphReport?: ResearchReport;
  requestedGraphId?: string;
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
  const summaries = useMemo(() => new Map<string, string | undefined>(), [research]);
  const [index, setIndex] = useState<ResearchIndex>({ versions: null, reports: null, runs: null, reviews: null, loading: true, incomplete: false });
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let sequence = 0;
    const updates = new Map<string, ResearchRunSummary>();
    async function load() {
      const request = ++sequence;
      const [runs, theses, catalog, queue, inbox] = await Promise.all([
        research?.listRuns().catch(() => null),
        thesis?.list().catch(() => null),
        research?.listReportVersions?.({}).catch(() => null),
        research?.review?.({ action: 'index' }).catch(() => null),
        research?.tracking?.({ action: 'list' }).catch(() => null),
      ]);
      if (disposed || request !== sequence) return;
      const versions = catalog?.ok ? catalog.data : runs?.ok ? runs.data.flatMap(run => run.reportId
        ? [{ id: run.reportId, symbol: run.symbol, generatedAt: run.finishedAt ?? run.startedAt }] : []) : null;
      const latest = latestBySymbol(versions ?? [], item => item.generatedAt);
      const pinned = versions?.find(v => v.id === graphId);
      const requested = pinned && !latest.includes(pinned) ? [...latest, pinned] : latest;
      const read = async (run: ResearchReportVersion) => {
        const reportId = run.id;
        const cached = reportCache.current.get(reportId);
        if (cached?.symbol === run.symbol) return cached;
        const response = await research?.getReport({ reportId }).catch(() => null);
        const report = response?.ok && response.data;
        return report && report.id === reportId && report.symbol === run.symbol ? report : null;
      };
      const records = await Promise.all(requested.map(read));
      if (disposed || request !== sequence) return;
      const byId = new Map(records.filter((item): item is ResearchReport => !!item).map(report => [report.id, report]));
      reportCache.current = byId;
      for (const { id } of requested) summaries.set(id, byId.get(id)?.summary);
      const reviews = theses?.ok ? thesesNeedingReview(theses.data) : null;
      const tracking = inbox?.ok ? inbox.data : undefined;
      const archive = queue?.ok ? queue.data.index?.map(v => ({ ...v,
        pending: v.pending + (tracking?.events.filter(e => e.reportId === v.id && !e.decision && e.next).length ?? 0),
      })) : undefined;
      setIndex({
        versions, archive, tracking,
        requestedGraphId: graphId,
        graphReport: graphId ? byId.get(graphId) : undefined,
        runs: runs?.ok ? [...updates.values(), ...runs.data.filter(run => !updates.has(run.id))] : null,
        summaries: new Map(summaries),
        reports: versions ? latest.flatMap(entry => byId.get(entry.id) ?? []) : null,
        incomplete: records.includes(null) || (!!research?.tracking && !tracking) || (!!research?.review && !archive) || (!!research?.listReportVersions && !catalog?.ok),
        reviews: archive ? archive.reduce((n,v) => n+v.pending, reviews?.length ?? 0) : reviews?.length ?? null,
        firstReviewSymbol: archive?.find(v => v.pending)?.symbol ?? reviews?.[0]?.symbol,
        loading: false,
      });
      if (!research?.onProgress && runs?.ok && runs.data.some(run => !(run.status in TERMINAL_RUN_STATUSES))) {
        timer = setTimeout(load, 3000);
      }
      if (page !== 'archive') return;
      const older = versions?.filter(item => !requested.includes(item) && summaries.get(item.id) === undefined) ?? [];
      for (const version of older) {
        summaries.set(version.id, (await read(version))?.summary);
        if (disposed || request !== sequence) return;
      }
      if (older.length) setIndex(last => ({ ...last, summaries: new Map(summaries) }));
    }
    void load();
    const unsubscribe = research?.onProgress?.(run => {
      // Read published reports and counts on settlement, and update active rows immediately.
      if (run.status in TERMINAL_RUN_STATUSES) {
        updates.delete(run.id);
        clearTimeout(timer);
        void load();
      } else {
        updates.set(run.id, run);
        setIndex(last => ({ ...last, runs: [run, ...(last.runs ?? []).filter(item => item.id !== run.id)] }));
      }
    });
    return () => { disposed = true; clearTimeout(timer); unsubscribe?.(); };
  }, [page, research, thesis, revision, graphId, summaries]);
  return graphId && index.requestedGraphId !== graphId ? { ...index, loading: true } : index;
}

export type DesktopIndex = ReturnType<typeof useResearchIndex>;

// The sparkline has no dates or labels, so drop any bar that cannot be placed on this symbol's timeline.
function sparklineCloses(symbol: string, bars: Kline[]): number[] {
  return bars
    .filter(bar => bar.symbol === symbol && !bar.timestampUnverified
      && Number.isFinite(bar.timestamp) && bar.timestamp > 0
      && Number.isFinite(bar.close) && bar.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp)
    .map(bar => bar.close);
}

const noSymbols: string[] = [];
export function useWatchlist(paused = false) {
  const client = useFinagentClient();
  const store = useStore();
  const saved = useAtomValue(watchlistAtom);
  const watchlist = paused ? noSymbols : saved;
  // The desktop also labels research and holdings outside the watchlist.
  const names = useWatchlistNames(watchlist, !paused);
  const fetchQuote = useSetAtom(fetchQuoteAtom);
  const revision = useAtomValue(workspaceRefreshAtom);
  const sourceRevision = useAtomValue(mainlandSourceRevisionAtom);
  const daily = useRef(new Map<string, Promise<number[]>>());
  const [series, setSeries] = useState<Record<string, number[]>>({});

  useEffect(() => {
    for (const symbol of watchlist) {
      if (store.get(isQuoteStaleAtom(symbol))) void fetchQuote({ client, symbol });
    }
    const refresh = () => {
      for (const symbol of watchlist) void fetchQuote({ client, symbol });
    };
    const interval = setInterval(refresh, 30_000);
    const unsubscribe = deskPreview ? client.connections?.onChanged(refresh) : undefined;
    return () => { clearInterval(interval); unsubscribe?.(); };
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
          .then(result => result.ok ? sparklineCloses(symbol, result.data) : [])
          .catch(() => []));
      }
      void daily.current.get(symbol)?.then(closes => {
        if (!disposed) setSeries(current => current[symbol] === closes ? current : { ...current, [symbol]: closes });
      });
    }
    return () => { disposed = true; };
  }, [client, watchlist, revision, sourceRevision]);
  return { watchlist: saved, names, series };
}

export function useQuote(symbol: string) {
  const cache = useAtomValue(quoteCacheAtomFamily(symbol));
  const quote = cache.isDemo || (deskPreview && !isDeskQuote(cache.data, symbol)) ? null : cache.data;
  const value = quote?.changePercent;
  const change = value != null && Number.isFinite(value)
    ? (value > 0 ? '+' : '') + value.toFixed(2) + '%' : '—';
  const direction = !value ? 'flat' : value > 0 ? 'up' : 'down';
  return { quote, change, direction, loading: cache.loading, stale: !!cache.error && !!quote };
}
