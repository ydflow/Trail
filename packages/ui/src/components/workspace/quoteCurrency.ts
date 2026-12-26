import { isMainlandStockSymbol } from '@finagent/core';

/** Display fallback only. Prefer the provider's currency and never convert a quote. */
export function quoteCurrency(symbol: string | null): string | undefined {
  if (!symbol) return;
  switch (symbol.split('.').pop()?.toUpperCase()) {
    case 'HK': return 'HKD';
    case 'SG': return 'SGD';
    case 'US': return 'USD';
    default: return isMainlandStockSymbol(symbol) ? 'CNY' : undefined;
  }
}

export function quotePriceUnit(symbol: string | null, currency?: string): string {
  const code = currency?.trim().toUpperCase();
  const unit = code && /^[A-Z]{3}$/.test(code) ? code : quoteCurrency(symbol);
  switch (unit) {
    case 'CNY': return '¥';
    case 'HKD': return 'HK$';
    case 'SGD': return 'S$';
    case 'USD': return '$';
    default: return unit ? unit + ' ' : '';
  }
}
