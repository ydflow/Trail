import { isMainlandStockSymbol } from '@finagent/core';

/** Amounts are already in the listing currency. Index levels have no monetary unit. */
export function formatMarketPrice(symbol: string, value: number): string {
  const unit = isMainlandStockSymbol(symbol) ? '¥'
    : /^(?!(?:8\d{4}|0?9(?:[0-57]\d|8[0-4])\d)\.)\d{1,5}\.HK$/.test(symbol) ? 'HK$'
    : /^[^.].*\.US$|USD\.HAS$/.test(symbol) ? '$' : '';
  return unit + value.toFixed(2);
}

export function readMarketPrice(summary: string): number | undefined {
  const amount = /[$¥]([0-9]+(?:\.[0-9]+)?)/.exec(summary)
    ?? /(?:\[(?:up|down)\] \S+: |latest @ |\dZ · )([0-9]+(?:\.[0-9]+)?)/.exec(summary);
  return amount ? Number(amount[1]) : undefined;
}
