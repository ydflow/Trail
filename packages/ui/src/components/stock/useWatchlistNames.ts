import { useEffect, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { isMainlandStockSymbol } from '@finagent/core';
import { mainlandDirectoryRevisionAtom, mainlandSourceRevisionAtom } from '../../atoms';
import { useFinagentClient } from '../../client';

function clearMainlandRequests<T>(requests: Map<string, Promise<T>>) {
  for (const symbol of requests.keys()) if (isMainlandStockSymbol(symbol)) requests.delete(symbol);
}

function withoutMainland<T>(data: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(data).filter(([symbol]) => !isMainlandStockSymbol(symbol)));
}

/** Reload mainland names when the active provider or the local directory changes. */
export function useWatchlistNames(watchlist: string[]) {
  const client = useFinagentClient();
  const sourceRevision = useAtomValue(mainlandSourceRevisionAtom);
  const directoryRevision = useAtomValue(mainlandDirectoryRevisionAtom);
  const info = useRef(new Map<string, Promise<string>>());
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!sourceRevision && !directoryRevision) return;
    clearMainlandRequests(info.current);
    setNames(withoutMainland);
  }, [sourceRevision, directoryRevision]);
  useEffect(() => {
    let disposed = false;
    for (const symbol of watchlist) {
      if (!info.current.has(symbol)) {
        info.current.set(symbol, client.market.getStaticInfo(symbol)
          .then(result => result.ok ? result.data.name : '').catch(() => ''));
      }
      void info.current.get(symbol)?.then(name => {
        if (name && !disposed) setNames(current => current[symbol] === name ? current : { ...current, [symbol]: name });
      });
    }
    return () => { disposed = true; };
  }, [client, watchlist, sourceRevision, directoryRevision]);
  return names;
}
