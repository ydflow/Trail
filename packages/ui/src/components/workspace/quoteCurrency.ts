import { isMainlandStockSymbol } from '@finagent/core';

/** Display fallback only. Prefer the provider's currency and never convert a quote. */
export function quoteCurrency(symbol: string | null): string | undefined {
  if (!symbol) return;
  switch (symbol.split('.').pop()) {
    case 'HK': return 'HKD';
    case 'SG': return 'SGD';
    case 'US': return 'USD';
    default: return isMainlandStockSymbol(symbol) ? 'CNY' : undefined;
  }
}
