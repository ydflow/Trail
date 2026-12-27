import { executeLongBridge, type ExecutorOptions } from '../executor.ts';
import { LongBridgeError } from '../errors.ts';
import { validateSymbolOrThrow } from '../validator.ts';
import { parseKlineResponse, parseIntradayResponse } from '../parser.ts';
import type { Kline, IntradayData } from '@finagent/core';

const VALID_PERIODS = ['1m', '5m', '15m', '1h', '1d', '1w'] as const;

export interface GetKlineOptions {
  symbol: string;
  period?: (typeof VALID_PERIODS)[number];
  /** Paired epoch instants, in seconds or milliseconds. The range spans exchange-local dates. */
  start?: number;
  end?: number;
  limit?: number;
}

export async function getKline(options: GetKlineOptions, exec: ExecutorOptions = {}): Promise<Kline[]> {
  const { symbol, period = '1d', start, end, limit = 100 } = options;
  validateSymbolOrThrow(symbol);

  if (!Number.isSafeInteger(limit) || limit <= 0 || !VALID_PERIODS.includes(period)) {
    throw new LongBridgeError('Invalid candle count or period', 'INVALID_ARGUMENT');
  }
  const ranged = (start ?? 0) !== 0 || (end ?? 0) !== 0;
  const args = ['kline', ...(ranged ? ['history'] : []), symbol, '--period', period === '1w' ? 'week' : period];
  if (ranged) {
    const first = instant(start), last = instant(end);
    if (first > last) throw new LongBridgeError('Reversed candle date range', 'INVALID_ARGUMENT');
    const timeZone = symbol.endsWith('.US') ? 'America/New_York' : symbol.endsWith('.SG') ? 'Asia/Singapore'
      : /\.(HK|HAS)$/.test(symbol) ? 'Asia/Hong_Kong' : 'Asia/Shanghai';
    const format = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    args.push('--start', format.format(first), '--end', format.format(last));
  } else {
    args.push('--count', String(limit));
  }
  args.push('--format', 'json');
  const output = await executeLongBridge(args, exec);
  return parseKlineResponse(output, symbol).slice(-limit);
}

function instant(epoch?: number) {
  if (!epoch || epoch < 0 || !Number.isSafeInteger(epoch)) {
    throw new LongBridgeError('Both candle dates are required', 'INVALID_ARGUMENT');
  }
  const time = epoch < 1e11 ? epoch * 1000 : epoch;
  if (time >= 253402300800000) throw new LongBridgeError('Invalid candle date', 'INVALID_ARGUMENT');
  return time;
}

export interface GetIntradayOptions {
  symbol: string;
}

export async function getIntraday(symbol: string, exec: ExecutorOptions = {}): Promise<IntradayData[]> {
  validateSymbolOrThrow(symbol);
  const output = await executeLongBridge(['intraday', symbol, '--format', 'json'], exec);
  return parseIntradayResponse(output, symbol);
}
