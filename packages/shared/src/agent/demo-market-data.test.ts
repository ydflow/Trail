import { describe, expect, it } from 'bun:test';
import { createMarketKlineCapability } from '../capabilities/manifests/market-kline.ts';
import { type CapabilityFetchers, defaultCapabilityFetchers } from '../capabilities/fetchers.ts';
import { MarketDataService, type MarketDataFetchers } from './market-data-service.ts';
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

describe('router-backed demo K-lines', () => {
  const symbol = '600519.SH';
  const unavailable = async (): Promise<never> => { throw new Error('no service'); };
  const source: CapabilityFetchers = {
    ...defaultCapabilityFetchers,
    getKline: unavailable,
    getKlineResult: unavailable,
    getQuoteResult: unavailable,
  };

  it('keeps the chart with demo provenance when routing fails', async () => {
    const fetchers = withDemoDataFallback(source);
    const result = await createMarketKlineCapability(fetchers).execute({ symbol, period: '5m', limit: 18 }, {});
    expect(result.data).toHaveLength(18);
    const last = result.data.at(-1)!;
    expect(last.close).toBe((await fetchers.getQuoteResult!(symbol)).data.lastPrice);
    expect(last.timestamp - result.data[16]!.timestamp).toBe(300);
    expect(result.provenance).toMatchObject({
      provider: 'demo', providerId: 'demo', marketTime: last.timestamp * 1000,
    });
    expect(demoFetchers()).not.toHaveProperty('getKlineResult');
  });

  it('caches the answering provider with each chart series, including offline fallback', async () => {
    const calls: string[] = [];
    const realBar = { symbol, timestamp: 100, open: 1, high: 2, low: 1, close: 2, volume: 5 };
    const provenance = { providerId: 'massive', providerName: 'Massive', fetchedAt: 1, stale: false };
    const fetchers = withDemoDataFallback<CapabilityFetchers>({
      ...source,
      getKlineResult: async request => {
        calls.push(request.period!);
        if (request.period === '1w') throw new Error('offline');
        return { data: [realBar], provenance };
      },
    });
    const service = new MarketDataService({ fetchers });
    const daily = await service.getKline({ symbol, period: '1d' });
    expect(daily).toEqual([{ ...realBar, provider: { providerId: 'massive', providerName: 'Massive' } }]);
    const weekly = await service.getKline({ symbol, period: '1w' });
    expect(weekly.length).toBeGreaterThan(0);
    expect(weekly.every(bar => bar.provider?.providerId === 'demo')).toBe(true);
    expect(await service.getKline({ symbol, period: '1d' })).toBe(daily);
    expect(calls).toEqual(['1d', '1w']);
  });

  it('passes real results, including empty bars and stale flags, through untouched', async () => {
    const result = { data: [], provenance: { providerId: 'cached', providerName: 'cache', fetchedAt: 1, stale: true } };
    const fetchers = withDemoDataFallback<CapabilityFetchers>({ ...source, getKlineResult: async () => result });
    expect(await fetchers.getKlineResult!({ symbol })).toBe(result);
  });

  it('does not simulate an arbitrary historical range or replace a cancelled request', async () => {
    const fetchers = withDemoDataFallback(source);
    for (const range of [{ start: 1 }, { end: 2 }]) {
      await expect(fetchers.getKlineResult!({ symbol, ...range })).rejects.toThrow('no service');
    }
    const signal = AbortSignal.abort();
    await expect(fetchers.getKlineResult!({ symbol }, signal)).rejects.toThrow();
    await expect(fetchers.getQuoteResult!(symbol, signal)).rejects.toThrow();
    const aborted = withDemoDataFallback<CapabilityFetchers>({
      ...source, getKlineResult: async () => { throw new DOMException('cancelled', 'AbortError'); },
    });
    await expect(aborted.getKlineResult!({ symbol })).rejects.toThrow('cancelled');
  });
});
