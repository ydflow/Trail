import { describe, expect, it } from 'bun:test';
import type { MarketDataFetchers } from './market-data-service.ts';
import { withDemoDataFallback } from './demo-market-data.ts';

/**
 * Regression coverage for the offline demo market data (`FINAGENT_DEMO_DATA=1`).
 *
 * `demoKlinesFor` documents itself as a "deterministic daily close series
 * **ending at** the demo quote's last price", and the real provider path it
 * stands in for returns bars oldest→newest with the newest bar at `slice(-limit)`
 * (see `@finagent/longbridge-tools` `getKline`). The series must therefore walk
 * backwards **from** the current quote: the last element is "today".
 */

type DemoFetchers = Partial<MarketDataFetchers>;

function demoFetchers() {
  return withDemoDataFallback<DemoFetchers>({});
}

async function series(symbol: string, limit: number) {
  const fetchers = demoFetchers();
  const quote = await fetchers.getQuote!(symbol);
  const klines = await fetchers.getKline!({ symbol, period: '1d', limit });
  return { quote, klines };
}

describe('demo market data portfolio', () => {
  it('prices the CNY sample positions using the corresponding A-share quotes', async () => {
    const fetchers = demoFetchers();
    const portfolio = await fetchers.getPortfolio!();
    expect(portfolio.baseCurrency).toBe('CNY');
    expect(portfolio.accounts[0]).toMatchObject({ market: 'CN', currency: 'CNY' });
    expect(portfolio.holdings.map(position => position.symbol)).toEqual(['600519.SH', '300750.SZ', '600276.SH', '688981.SH']);
    expect(await fetchers.getAccountPositions!()).toEqual(portfolio.holdings);
    for (const holding of portfolio.holdings) {
      const quote = await fetchers.getQuote!(holding.symbol);
      expect(holding.currency).toBe('CNY');
      expect(holding.marketPrice).toBe(quote.lastPrice);
      expect(holding.marketValue).toBeCloseTo(quote.lastPrice * holding.quantity!, 2);
      expect(holding.unrealizedPnL).toBeCloseTo((quote.lastPrice - holding.costPrice!) * holding.quantity!, 2);
    }
    expect(portfolio.totalAssets).toBeCloseTo(portfolio.marketValue! + portfolio.cash!, 2);
  });

  it('preserves explicit foreign requests and successful provider results', async () => {
    const demo = demoFetchers();
    expect(await demo.getQuote!('AAPL.US')).toMatchObject({ symbol: 'AAPL.US', lastPrice: 189.43 });
    expect((await demo.getQuote!('0700.HK')).symbol).toBe('0700.HK');
    const supplied = { ...await demo.getQuote!('600519.SH'), lastPrice: 1532 };
    const provider = withDemoDataFallback({ getQuote: async (_symbol: string) => supplied });
    expect(await provider.getQuote('600519.SH')).toBe(supplied);
  });
});

describe('demo market data kline series', () => {
  it('ends the series at the demo quote last price', async () => {
    for (const symbol of ['600519.SH', '300750.SZ', '600276.SH', '688981.SH', 'AAPL.US', 'TSLA.US', 'NVDA.US', 'MSFT.US']) {
      for (const limit of [2, 30, 120]) {
        const { quote, klines } = await series(symbol, limit);
        expect(klines).toHaveLength(limit);
        expect(klines[klines.length - 1]!.close).toBe(quote.lastPrice);
      }
    }
  });

  it('does not place the current quote price on the oldest bar', async () => {
    const { quote, klines } = await series('AAPL.US', 30);

    // The series walks back from today, so the oldest bar must have drifted away.
    expect(klines[0]!.close).not.toBe(quote.lastPrice);
    expect(Math.abs(klines[0]!.close - quote.lastPrice)).toBeGreaterThan(0);
  });

  it('keeps the series ordered oldest to newest on a one-day grid', async () => {
    const { klines } = await series('AAPL.US', 30);

    const timestamps = klines.map((kline) => kline.timestamp);
    expect(timestamps).toEqual([...timestamps].sort((a, b) => a - b));
    for (let index = 1; index < timestamps.length; index += 1) {
      expect(timestamps[index]! - timestamps[index - 1]!).toBe(86_400);
    }
  });

  it('spaces bars by the requested period and still ends at the quote', async () => {
    const periods = [
      ['1m', 60],
      ['5m', 300],
      ['15m', 900],
      ['1h', 3_600],
      ['1d', 86_400],
      ['1w', 604_800],
    ] as const;
    const fetchers = demoFetchers();
    const quote = await fetchers.getQuote!('AAPL.US');

    for (const [period, seconds] of periods) {
      const klines = await fetchers.getKline!({ symbol: 'AAPL.US', period, limit: 30 });

      expect(klines).toHaveLength(30);
      for (let index = 1; index < klines.length; index += 1) {
        expect(klines[index]!.timestamp - klines[index - 1]!.timestamp).toBe(seconds);
      }
      expect(klines[klines.length - 1]!.close).toBe(quote.lastPrice);
      // The newest bar belongs to the current period.
      const age = Date.now() / 1000 - klines[klines.length - 1]!.timestamp;
      expect(age).toBeGreaterThanOrEqual(0);
      expect(age).toBeLessThan(seconds + 1);
    }
  });

  it('keeps the requested period when the real provider fails', async () => {
    const fetchers = withDemoDataFallback<DemoFetchers>({
      getKline: async () => {
        throw new Error('provider unavailable');
      },
    });

    const klines = await fetchers.getKline!({ symbol: 'AAPL.US', period: '1h', limit: 2 });

    expect(klines[1]!.timestamp - klines[0]!.timestamp).toBe(3_600);
  });

  it('keeps every bar internally consistent', async () => {
    const { klines } = await series('NVDA.US', 60);

    for (const kline of klines) {
      expect(kline.high).toBeGreaterThanOrEqual(Math.max(kline.open, kline.close));
      expect(kline.low).toBeLessThanOrEqual(Math.min(kline.open, kline.close));
      expect(kline.volume).toBeGreaterThan(0);
    }
  });

  it('clamps the requested limit to the documented 2..400 window', async () => {
    const low = await series('AAPL.US', 1);
    expect(low.klines).toHaveLength(2);

    const high = await series('AAPL.US', 9_999);
    expect(high.klines).toHaveLength(400);
  });
});
