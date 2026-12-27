import { executeLongBridge, type ExecutorOptions } from '../executor.ts';
import { LongBridgeError } from '../errors.ts';
import { validateSymbolOrThrow } from '../validator.ts';
import { parseTradesResponse } from '../parser.ts';
import type { TradeTick } from '../types.ts';

/** Recent tick-by-tick trades for a symbol. */
export async function getTrades(symbol: string, count = 20, exec: ExecutorOptions = {}): Promise<TradeTick[]> {
  validateSymbolOrThrow(symbol);
  if (!Number.isInteger(count) || count < 1 || count > 1000) {
    throw new LongBridgeError('Trade count must be an integer from 1 through 1000', 'INVALID_ARGUMENT');
  }
  const output = await executeLongBridge([
    'trades',
    symbol,
    '--count',
    String(count),
    '--format',
    'json',
  ], exec);
  return parseTradesResponse(output);
}
