import { useEffect, useMemo, useRef, useState } from 'react';
import { atom, useAtomValue } from 'jotai';
import { isMainlandStockSymbol } from '@finagent/core';
import { mainlandDirectoryRevisionAtom, mainlandSourceRevisionAtom, quoteCacheAtomFamily } from '../../atoms';
import { useFinagentClient } from '../../client';
import { hasChinese, useMainlandNames } from './useMainlandNames';

type StaticInfo = { name: string; currency?: string };
type NameRequest = {
  result: Promise<StaticInfo | undefined>;
  retry: boolean;
  retryAt?: number;
};
const RETRY_MS = 30_000;

function clearMainlandRequests(requests: Map<string, NameRequest>) {
  for (const symbol of requests.keys()) if (isMainlandStockSymbol(symbol)) requests.delete(symbol);
}

function keepChineseLabels(data: Record<string, string>) {
  return Object.fromEntries(Object.entries(data).filter(([symbol, name]) =>
    !isMainlandStockSymbol(symbol) || hasChinese(name)));
}

/** Only look up provider names for symbols absent from the local Chinese directory. */
export function useWatchlistInfo(watchlist: string[], includeDirectory = watchlist.some(isMainlandStockSymbol)) {
  const client = useFinagentClient();
  const local = useMainlandNames(includeDirectory);
  const sourceRevision = useAtomValue(mainlandSourceRevisionAtom);
  const directoryRevision = useAtomValue(mainlandDirectoryRevisionAtom);
  // Quote-cache completion time still advances when the provider omits market time.
  const refreshAtom = useMemo(() => atom(get => watchlist.reduce((last, symbol) =>
    Math.max(last, get(quoteCacheAtomFamily(symbol)).timestamp), 0)), [watchlist]);
  const refreshedAt = useAtomValue(refreshAtom);
  const info = useRef(new Map<string, NameRequest>());
  const [currencies, setCurrencies] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!sourceRevision && !directoryRevision) return;
    clearMainlandRequests(info.current);
    setNames(keepChineseLabels);
  }, [sourceRevision, directoryRevision]);
  useEffect(() => {
    let disposed = false;
    for (const symbol of watchlist) {
      if (isMainlandStockSymbol(symbol) && (local.loading || local.names[symbol])) continue;
      let entry = info.current.get(symbol);
      if (!entry || (entry.retry && entry.retryAt !== undefined && Date.now() >= entry.retryAt)) {
        const request: NameRequest = {
          retry: false,
          result: client.market.getStaticInfo(symbol).then(result => {
            if (result.ok && result.data.symbol === symbol) return result.data;
            request.retry = true;
            request.retryAt = Date.now() + RETRY_MS;
            return undefined;
          }).catch(() => {
            request.retry = true;
            request.retryAt = Date.now() + RETRY_MS;
            return undefined;
          }),
        };
        info.current.set(symbol, request);
        entry = request;
      }
      void entry.result.then(result => {
        if (disposed || !result) return;
        const { name, currency } = result;
        if (currency && !isMainlandStockSymbol(symbol)) {
          setCurrencies(current => current[symbol] === currency ? current : { ...current, [symbol]: currency });
        }
        if (!name) return;
        setNames(current => {
          const previous = current[symbol];
          if (previous === name || (isMainlandStockSymbol(symbol) && hasChinese(previous) && !hasChinese(name))) return current;
          return { ...current, [symbol]: name };
        });
      });
    }
    return () => { disposed = true; };
  }, [client, watchlist, refreshedAt, sourceRevision, directoryRevision, local.loading, local.names]);
  const labels = useMemo(() => includeDirectory ? { ...names, ...local.names } : names,
    [includeDirectory, local.names, names]);
  return { names: labels, currencies };
}

export function useWatchlistNames(watchlist: string[], includeDirectory?: boolean) {
  return useWatchlistInfo(watchlist, includeDirectory).names;
}
