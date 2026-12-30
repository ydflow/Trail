import { isMainlandStockSymbol } from '@finagent/core';

/** `600519.SH`, `AAPL.US`, `0700.HK`… — a ticker with a market suffix and no dots inside. */
const SUFFIXED_SYMBOL = /^[A-Z0-9]{1,6}\.(US|HK|SG|HAS)$/;

/** US tickers may carry one share-class letter, e.g. `BRK.B.US` (same rule as the alert form). */
const US_SHARE_CLASS_SYMBOL = /^[A-Z]{1,6}\.[A-Z]\.US$/;

/** A Chinese IME in full-width mode types `６００５１９．ＳＨ`; fold the width so the code matches and is
 * stored the way the rest of the app writes it (#771). */
export function normalizeWatchlistSymbol(typed: string): string {
  return typed.trim().normalize('NFKC').toUpperCase();
}

export function isValidWatchlistSymbol(symbol: string): boolean {
  const folded = normalizeWatchlistSymbol(symbol);
  return (
    isMainlandStockSymbol(folded) ||
    SUFFIXED_SYMBOL.test(folded) ||
    US_SHARE_CLASS_SYMBOL.test(folded)
  );
}
