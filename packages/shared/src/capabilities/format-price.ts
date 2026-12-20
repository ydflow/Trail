import { isMainlandStockSymbol } from '@finagent/core';

/** Amounts are already in the listing currency. Index levels have no monetary unit. */
export function formatMarketPrice(symbol: string, value: number): string {
  const unit = isMainlandStockSymbol(symbol) ? '¥' : /\.(SH|SZ)$/.test(symbol) ? '' : '$';
  return unit + value.toFixed(2);
}
