import { formatMarketPrice } from '../format-price.ts';
import { Type } from '@sinclair/typebox';
import {
  DEFAULT_INSTRUMENT_CATALOG,
  InstrumentResolver,
  readInstrumentId,
} from '@finagent/core';
import type {
  FinanceCapability,
  Quote,
} from '@finagent/core';
import { defineCapability } from '../define.ts';
import { normalizeSymbol } from '../validate.ts';
import type { CapabilityFetchers } from '../fetchers.ts';
import { defaultCapabilityFetchers } from '../fetchers.ts';

const DEFAULT_INSTRUMENT_RESOLVER = new InstrumentResolver(DEFAULT_INSTRUMENT_CATALOG);

export function createMarketQuoteCapability(
  fetchers: CapabilityFetchers = defaultCapabilityFetchers
): FinanceCapability<{ symbol: string }, Quote> {
  return defineCapability<{ symbol: string }, Quote>({
    id: 'market.quote',
    name: 'Quote',
    toolName: 'get_quote',
    category: 'market',
    riskLevel: 'read',
    auth: 'public',
    description:
      'Get a quote for a single symbol (as of the reported timestamp, end-of-day for Tushare Pro): last price, change, volume, and the day high/low/open/prev-close. Use this whenever the user asks for the current price or the day move of a specific stock.',
    inputSchema: Type.Object({
      symbol: Type.String({
        description: 'Stock symbol, e.g. 600519.SH or 300750.SZ',
        examples: ['600519.SH', '300750.SZ'],
      }),
    }),
    async execute(input, ctx, reportProvider) {
      const symbol = normalizeSymbol(input.symbol);
      const fetched = fetchers.getQuoteResult
        ? await fetchers.getQuoteResult(symbol, ctx?.signal)
        : undefined;
      const quote = fetched?.data ?? await fetchers.getQuote(symbol);
      if (fetched) reportProvider?.(fetched.provenance);
      const instrumentId = readInstrumentId(quote) ?? resolveCanonicalInstrumentId(symbol);
      return {
        data: quote,
        provenance: {
          provider: 'longbridge',
          providerName: 'Longbridge',
          ...(instrumentId ? { instrumentId } : {}),
          fetchedAt: (ctx?.now ?? Date.now)(),
          ...(quote.timestamp > 0 ? { marketTime: quote.timestamp * 1000 } : {}),
          stale: quote.timestamp <= 0,
        },
        summary: quote.source === 'tushare'
          ? `Tushare Pro · close ${new Date(quote.timestamp * 1000).toISOString().slice(0, 10)} (not live)\n${formatQuote(quote)}`
          : formatQuote(quote),
      };
    },
  });
}

function resolveCanonicalInstrumentId(symbol: string): string | undefined {
  const resolution = DEFAULT_INSTRUMENT_RESOLVER.resolve(symbol, { providerId: 'longbridge' });
  return resolution.status === 'resolved' ? resolution.instrument.instrumentId : undefined;
}

function formatQuote(quote: Quote) {
  const changeIcon = quote.change >= 0 ? '[up]' : '[down]';
  const changeStr = quote.change >= 0
    ? `+${quote.change.toFixed(2)} (+${quote.changePercent.toFixed(2)}%)`
    : `${quote.change.toFixed(2)} (${quote.changePercent.toFixed(2)}%)`;
  const asOf = quote.timestamp > 0 ? new Date(quote.timestamp * 1000).toLocaleString() : 'Not supplied by the provider';

  return [
    `${changeIcon} ${quote.symbol}: ${formatMarketPrice(quote.symbol, quote.lastPrice)}`,
    `Change: ${changeStr}`,
    `Volume: ${quote.volume.toLocaleString()}`,
    `High: ${formatMarketPrice(quote.symbol, quote.high)} | Low: ${formatMarketPrice(quote.symbol, quote.low)}`,
    `Open: ${formatMarketPrice(quote.symbol, quote.open)} | Prev Close: ${formatMarketPrice(quote.symbol, quote.prevClose)}`,
    `As of: ${asOf}`,
  ].join('\n');
}
