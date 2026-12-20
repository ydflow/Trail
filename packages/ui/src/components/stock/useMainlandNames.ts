import { useEffect, useState } from 'react';
import { useAtomValue } from 'jotai';
import { isMainlandStockSymbol, MAINLAND_LISTINGS, type TushareStock } from '@finagent/core';
import { mainlandDirectoryRevisionAtom } from '../../atoms';
import { useFinagentClient } from '../../client';

type Names = Record<string, string>;
const builtIn: Names = Object.fromEntries(MAINLAND_LISTINGS.map(stock => [stock.symbol, stock.name]));
export const hasChinese = (value?: string) => !!value && /\p{Script=Han}/u.test(value);

/** Resolve display labels only. Keep exchange names and statement evidence unchanged. */
export function mainlandNames(stocks: TushareStock[]): Names {
  const names = { ...builtIn };
  for (const { symbol, name, fullName } of stocks) {
    if (!isMainlandStockSymbol(symbol)) continue;
    const abbreviation = name.trim();
    const seed = builtIn[symbol];
    // Ex-dividend names can be truncated, e.g. XD贵州茅. Restore only a matching known short name.
    const shortened = /^(?:XD|XR|DR)(.+)$/i.exec(abbreviation)?.[1];
    if (shortened && seed?.startsWith(shortened)) continue;
    if (hasChinese(abbreviation)) names[symbol] = abbreviation;
    else if (!seed && fullName && hasChinese(fullName)) names[symbol] = fullName.trim();
  }
  return names;
}

/** stocks(false) reads the local directory without requiring credentials or starting a refresh. */
export function useMainlandNames(active: boolean) {
  const { tushare } = useFinagentClient();
  const revision = useAtomValue(mainlandDirectoryRevisionAtom);
  const [directory, setDirectory] = useState<Names>();
  useEffect(() => {
    if (!active || !tushare) return;
    let disposed = false;
    void tushare.stocks(false).then(result => {
      if (disposed) return;
      if (result.ok) setDirectory(mainlandNames(result.data.items));
      else setDirectory(previous => previous ?? builtIn);
    }).catch(() => {
      if (!disposed) setDirectory(previous => previous ?? builtIn);
    });
    return () => { disposed = true; };
  }, [active, tushare, revision]);
  return { names: directory ?? builtIn, loading: !!(active && tushare && !directory) };
}
