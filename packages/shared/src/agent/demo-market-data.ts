import type { Holding, Kline, PortfolioAccount, PortfolioSnapshot, Quote } from '@finagent/core';
import type { MarketDataFetchers } from './market-data-service.ts';
import type { CapabilityFetchers, CapabilityFetchResult } from '../capabilities/fetchers.ts';

type DemoFetchers = Partial<MarketDataFetchers> & Pick<CapabilityFetchers, 'getQuoteResult' | 'getKlineResult'>;

function checkCancellation(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
}

/**
 * Built-in sample data for the offline demo path (E2E, README offline
 * promise). `FINAGENT_DEMO_DATA=1` makes provider-unavailable fetchers fall
 * back to these deterministic values so the Copilot can demonstrate typed
 * answer blocks without any vendor credential. Mirrors the renderer demo
 * specs (`packages/ui/src/demo/demoData.ts`); every surface built on it MUST
 * label the content as sample data (block `source: 'demo'` → DemoBadge).
 */

/** Static spec per demo symbol (same values as the renderer demo dataset). */
const DEMO_QUOTE_SPECS: Record<string, { lastPrice: number; changePercent: number; volume: number }> = {
  '600519.SH': { lastPrice: 1439.1, changePercent: 1.26, volume: 3_270_000 },
  '300750.SZ': { lastPrice: 292.56, changePercent: -0.83, volume: 12_600_000 },
  '600276.SH': { lastPrice: 56.09, changePercent: 2.15, volume: 32_100_000 },
  '688981.SH': { lastPrice: 93.38, changePercent: -1.32, volume: 28_700_000 },
  // Existing sample prices remain available for explicitly selected US symbols.
  'AAPL.US': { lastPrice: 189.43, changePercent: 1.2, volume: 52_400_000 },
  'TSLA.US': { lastPrice: 175.22, changePercent: -2.1, volume: 98_100_000 },
  'NVDA.US': { lastPrice: 880.12, changePercent: 4.2, volume: 41_300_000 },
  'MSFT.US': { lastPrice: 412.6, changePercent: 1.8, volume: 22_700_000 },
  'AMZN.US': { lastPrice: 132.45, changePercent: 0.8, volume: 38_900_000 },
  'GOOGL.US': { lastPrice: 138.9, changePercent: -1.2, volume: 26_500_000 },
  'META.US': { lastPrice: 318.65, changePercent: -0.5, volume: 14_800_000 },
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Stable pseudo-random in [0, 1) derived from a string seed. */
function seeded(seed: string, salt: number): number {
  let hash = salt;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 100_000;
  }
  return (hash % 1000) / 1000;
}

function demoQuoteFor(symbol: string): Quote {
  const spec = DEMO_QUOTE_SPECS[symbol.toUpperCase()];
  const lastPrice = spec?.lastPrice ?? round2(40 + seeded(symbol, 7) * 320);
  const changePercent = spec?.changePercent ?? round2((seeded(symbol, 13) - 0.45) * 6);
  const volume = spec?.volume ?? Math.round(1_000_000 + seeded(symbol, 29) * 80_000_000);
  const prevClose = round2(lastPrice / (1 + changePercent / 100));
  const change = round2(lastPrice - prevClose);
  const dayOpen = round2(prevClose * (1 + (seeded(symbol, 41) - 0.5) * 0.01));
  return {
    symbol: symbol.toUpperCase(),
    lastPrice,
    change,
    changePercent,
    volume,
    // Repo convention: Quote timestamps are epoch SECONDS.
    timestamp: Math.floor(Date.now() / 1000),
    high: round2(Math.max(lastPrice, dayOpen) * 1.004),
    low: round2(Math.min(lastPrice, dayOpen) * 0.996),
    open: dayOpen,
    prevClose,
  };
}

function demoQuoteResult(symbol: string): CapabilityFetchResult<Quote> {
  const data = demoQuoteFor(symbol);
  return {
    data,
    provenance: {
      providerId: 'demo',
      providerName: 'Built-in demo data',
      fetchedAt: Date.now(),
      marketTime: data.timestamp * 1000,
      stale: false,
    },
  };
}

type KlineOptions = Parameters<MarketDataFetchers['getKline']>[0];

const PERIOD_SECONDS: Record<NonNullable<KlineOptions['period']>, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3_600,
  '1d': 86_400,
  '1w': 604_800,
};

/** Start (epoch seconds, UTC) of the current bar; weekly bars start on Monday. */
function currentBarStart(period: NonNullable<KlineOptions['period']>): number {
  if (period === '1w') {
    const today = new Date();
    const daysSinceMonday = (today.getUTCDay() + 6) % 7;
    return Math.floor(today.setUTCHours(0, 0, 0, 0) / 1000) - daysSinceMonday * PERIOD_SECONDS['1d'];
  }
  const seconds = PERIOD_SECONDS[period];
  return Math.floor(Date.now() / 1000 / seconds) * seconds;
}

const demoKlineProvider = { providerId: 'demo', providerName: 'Built-in demo data' };

/** Deterministic close series, one bar per period, ending at the demo quote's last price. */
function demoKlinesFor({ symbol, period = '1d', limit }: KlineOptions): Kline[] {
  const count = Math.max(2, Math.min(limit ?? 30, 400));
  const quote = demoQuoteFor(symbol);
  const klines: Kline[] = [];
  const periodSeconds = PERIOD_SECONDS[period];
  const latestStart = currentBarStart(period);
  for (let index = count - 1; index >= 0; index -= 1) {
    // Bars are appended oldest → newest, so the exponent must equal the bar's
    // distance from the latest bar (`index`), not the distance from the first bar.
    const step = index;
    const drift = (seeded(symbol, index + 3) - 0.5) * 0.02;
    const close = round2(quote.lastPrice / Math.pow(1 + drift, step));
    const open = round2(close * (1 + (seeded(symbol, index + 61) - 0.5) * 0.008));
    klines.push({
      symbol: quote.symbol,
      provider: demoKlineProvider,
      timestamp: latestStart - index * periodSeconds,
      open,
      high: round2(Math.max(open, close) * 1.006),
      low: round2(Math.min(open, close) * 0.994),
      close,
      volume: Math.round(10_000_000 + seeded(symbol, index + 97) * 60_000_000),
    });
  }
  return klines;
}

function demoPortfolioSnapshot(): PortfolioSnapshot {
  const positions = [
    { symbol: '600519.SH', name: '贵州茅台', quantity: 100, costPrice: 1350.2 },
    { symbol: '300750.SZ', name: '宁德时代', quantity: 400, costPrice: 305.33 },
    { symbol: '600276.SH', name: '恒瑞医药', quantity: 1800, costPrice: 48.12 },
    { symbol: '688981.SH', name: '中芯国际', quantity: 800, costPrice: 98.18 },
  ];
  const holdings: Holding[] = positions.map(({ symbol, name, quantity, costPrice }) => {
    const quote = demoQuoteFor(symbol);
    const marketValue = round2(quote.lastPrice * quantity);
    const cost = round2(costPrice * quantity);
    const unrealizedPnL = round2(marketValue - cost);
    return {
      symbol,
      name,
      currency: 'CNY',
      quantity,
      availableQuantity: quantity,
      marketPrice: quote.lastPrice,
      marketValue,
      marketValueBase: marketValue,
      unrealizedPnL,
      unrealizedPnLPercent: round2(unrealizedPnL / cost * 100),
      prevClose: quote.prevClose,
      costPrice,
    };
  });
  const cash = 23_500;
  const marketValue = round2(holdings.reduce((sum, holding) => sum + (holding.marketValue ?? 0), 0));
  const accounts: PortfolioAccount[] = [
    { id: 'demo', name: 'Demo Account', market: 'CN', currency: 'CNY', netAssets: round2(marketValue + cash), marketValue, cash },
  ];
  return {
    baseCurrency: 'CNY',
    totalAssets: round2(marketValue + cash),
    marketValue,
    cash,
    accounts,
    holdings,
    // PortfolioSnapshot.fetchedAt is epoch ms (account.ts).
    fetchedAt: Date.now(),
  };
}

/**
 * Wrap capability fetchers so that when every real provider is unavailable the
 * demo dataset answers instead. Only the surfaces typed blocks demo are
 * wrapped; everything else keeps failing honestly.
 */
export function withDemoDataFallback<F extends DemoFetchers>(
  fetchers: F
): F {
  const quoteResult = fetchers.getQuoteResult;
  const klineResult = fetchers.getKlineResult;
  return {
    ...fetchers,
    getQuote: async (symbol) => {
      const real = fetchers.getQuote;
      if (real) {
        try {
          return await real(symbol);
        } catch {
          return demoQuoteFor(symbol);
        }
      }
      return demoQuoteFor(symbol);
    },
    ...(quoteResult
      ? {
        getQuoteResult: async (symbol: string, signal?: AbortSignal) => {
          try {
            return await quoteResult(symbol, signal);
          } catch (error) {
            checkCancellation(error, signal);
            return demoQuoteResult(symbol);
          }
        },
      }
      : {}),
    ...(klineResult
      ? {
        getKlineResult: async (options: KlineOptions, signal?: AbortSignal): Promise<CapabilityFetchResult<Kline[]>> => {
          try {
            return await klineResult(options, signal);
          } catch (error) {
            checkCancellation(error, signal);
            if (options.start !== undefined || options.end !== undefined) throw error;
            const data = demoKlinesFor(options);
            return {
              data,
              provenance: {
                ...demoKlineProvider,
                fetchedAt: Date.now(),
                marketTime: data[data.length - 1]!.timestamp * 1000,
                stale: false,
              },
            };
          }
        },
      }
      : {}),
    getKline: async (options) => {
      const real = fetchers.getKline;
      if (real) {
        try {
          return await real(options);
        } catch {
          return demoKlinesFor(options);
        }
      }
      return demoKlinesFor(options);
    },
    getPortfolio: async () => {
      const real = fetchers.getPortfolio;
      if (real) {
        try {
          return await real();
        } catch {
          return demoPortfolioSnapshot();
        }
      }
      return demoPortfolioSnapshot();
    },
    getAccountPositions: async () => {
      const real = fetchers.getAccountPositions;
      if (real) {
        try {
          return await real();
        } catch {
          return demoPortfolioSnapshot().holdings;
        }
      }
      return demoPortfolioSnapshot().holdings;
    },
  } as F;
}
