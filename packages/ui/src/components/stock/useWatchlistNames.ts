import { useEffect, useMemo, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { isMainlandStockSymbol } from '@finagent/core';
import { mainlandDirectoryRevisionAtom, mainlandSourceRevisionAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { hasChinese, useMainlandNames } from './useMainlandNames';

function clearMainlandRequests<T>(requests: Map<string, Promise<T>>) {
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
  const info = useRef(new Map<string, Promise<{ name: string; currency?: string } | undefined>>());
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
      if (!info.current.has(symbol)) {
        info.current.set(symbol, client.market.getStaticInfo(symbol)
          .then(result => result.ok && result.data.symbol === symbol ? result.data : undefined).catch(() => undefined));
      }
      void info.current.get(symbol)?.then(result => {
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
  }, [client, watchlist, sourceRevision, directoryRevision, local.loading, local.names]);
  const labels = useMemo(() => includeDirectory ? { ...names, ...local.names } : names,
    [includeDirectory, local.names, names]);
  return { names: labels, currencies };
}

export function useWatchlistNames(watchlist: string[], includeDirectory?: boolean) {
  return useWatchlistInfo(watchlist, includeDirectory).names;
}
