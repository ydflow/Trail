import { isMainlandStockSymbol } from '@finagent/core';

/** `600519.SH`, `AAPL.US`, `0700.HK`… — a ticker with a market suffix and no dots inside. */
const SUFFIXED_SYMBOL = /^[A-Z0-9]{1,6}\.(US|HK|SG|HAS)$/;

/** US tickers may carry one share-class letter, e.g. `BRK.B.US` (same rule as the alert form). */
const US_SHARE_CLASS_SYMBOL = /^[A-Z]{1,6}\.[A-Z]\.US$/;

export function isValidWatchlistSymbol(symbol: string): boolean {
  return (
    isMainlandStockSymbol(symbol) ||
    SUFFIXED_SYMBOL.test(symbol) ||
    US_SHARE_CLASS_SYMBOL.test(symbol)
  );
}
