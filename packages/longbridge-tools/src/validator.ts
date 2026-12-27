import { LongBridgeError } from './errors.ts';

const SYMBOL_REGEX = /^[A-Z0-9]{1,6}\.(US|HK|SG|SH|SZ|HAS)$/;

export function validateSymbol(symbol: string): boolean {
  return typeof symbol === 'string' && SYMBOL_REGEX.test(symbol);
}

export function validateSymbolOrThrow(symbol: string): void {
  if (!validateSymbol(symbol)) {
    throw new LongBridgeError(
      `INVALID_SYMBOL: ${symbol}. Expected format: 600519.SH, 300750.SZ`,
      'INVALID_SYMBOL'
    );
  }
}
