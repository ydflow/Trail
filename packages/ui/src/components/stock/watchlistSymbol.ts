import { isMainlandStockSymbol } from '@finagent/core';

export function isValidWatchlistSymbol(symbol: string): boolean {
  return isMainlandStockSymbol(symbol) || /^[A-Z0-9]{1,6}\.(US|HK|SG|HAS)$/.test(symbol);
}
