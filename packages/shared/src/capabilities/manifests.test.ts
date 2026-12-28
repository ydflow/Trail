import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import { parseNewsResponse } from '@finagent/longbridge-tools';
import { createMarketQuoteCapability } from './manifests/market-quote.ts';
import { createMarketKlineCapability } from './manifests/market-kline.ts';
import { createMarketIntradayCapability } from './manifests/market-intraday.ts';
import { createResearchNewsCapability } from './manifests/research-news.ts';
import { createCompanyValuationCapability, formatCalcIndex } from './manifests/company-valuation.ts';
import type { CapabilityFetchers } from './fetchers.ts';

const quote = {
  symbol: 'AAPL.US',
  instrumentId: 'XNAS:AAPL',
  lastPrice: 200,
  change: 3,
  changePercent: 1.5,
  volume: 1234,
  timestamp: 1710000000,
  high: 203,
  low: 198,
  open: 199,
  prevClose: 197,
};

function fetchers(overrides: Partial<CapabilityFetchers> = {}): CapabilityFetchers {
  return {
    getQuote: async () => quote,
    getKline: async () => [],
    getIntraday: async () => [],
    getMarketStatus: async () => [],
    getStaticInfo: async () => ({ symbol: 'AAPL.US', name: 'Apple' }),
    getCalcIndex: async () => ({ symbol: 'AAPL.US' }),
    getNews: async () => [],
    getPortfolio: async () => ({ baseCurrency: 'USD', accounts: [], holdings: [], fetchedAt: 0 }),
    getDepth: async () => ({ symbol: 'AAPL.US', bids: [], asks: [] }),
    getTrades: async () => [],
    getCapitalFlow: async () => ({
      symbol: 'AAPL.US',
      timestamp: 0,
      capitalIn: { large: 0, medium: 0, small: 0 },
      capitalOut: { large: 0, medium: 0, small: 0 },
    }),
    getMarketTemperature: async () => ({
      market: 'US',
      temperature: 50,
      description: '',
      valuation: 50,
      sentiment: 50,
    }),
    getFinancialReport: async () => ({ symbol: 'AAPL.US', report: 'qf', statements: {} }),
    getInstitutionRating: async () => ({ symbol: 'AAPL.US', recommend: 'buy' }),
    getDividends: async () => [],
    getEpsForecasts: async () => [],
    getCalendarEvents: async () => [],
    getAccountPositions: async () => [],
    getAssets: async () => [],
    getCashFlow: async () => [],
    ...overrides,
  };
}

it('market.kline rejects fractional counts before routing and keeps valid windows intact', async () => {
  const counts: (number | undefined)[] = [];
  const cap = createMarketKlineCapability(fetchers({
    getKline: async ({ limit }) => {
      counts.push(limit);
      return [];
    },
  }));
  for (const limit of [2.5, 0, 1001]) {
    await expect(cap.execute({ symbol: 'AAPL.US', limit }, {})).rejects.toMatchObject({
      code: 'CAPABILITY_INPUT_INVALID',
    });
  }
  await cap.execute({ symbol: 'AAPL.US' }, {});
  for (const limit of [1, 253, 500, 1000]) await cap.execute({ symbol: 'AAPL.US', limit }, {});
  expect(counts).toEqual([100, 1, 253, 500, 1000]);
});

describe('market.quote manifest', () => {
  it('marks an unknown source time without emitting a false 1970 market date', async () => {
    const result = await createMarketQuoteCapability(fetchers({ getQuote: async () => ({ ...quote, timestamp: 0 }) })).execute({ symbol: 'AAPL.US' }, {});
    expect(result.provenance.marketTime).toBeUndefined();
    expect(result.provenance.stale).toBe(true);
    expect(result.summary).toContain('Not supplied by the provider');
    expect(result.summary).not.toContain('1970');
  });

  it('validates input via TypeBox and returns provenance + summary', async () => {
    const cap = createMarketQuoteCapability(fetchers());

    await expect(
      cap.execute({ symbol: 123 } as unknown as { symbol: string }, {})
    ).rejects.toMatchObject({ code: 'CAPABILITY_INPUT_INVALID' });

    const result = await cap.execute({ symbol: 'aapl.us' }, { now: () => 12345 });
    expect(result.provenance).toMatchObject({
      provider: 'longbridge',
      fetchedAt: 12345,
      stale: false,
      instrumentId: 'XNAS:AAPL',
    });
    expect(result.data.symbol).toBe('AAPL.US');
    expect(result.summary).toContain('AAPL.US');
  });

  it('registers under the expected id, tool name, auth, and category', () => {
    const cap = createMarketQuoteCapability(fetchers());
    expect(cap.id).toBe('market.quote');
    expect(cap.toolName).toBe('get_quote');
    expect(cap.auth).toBe('public');
    expect(cap.category).toBe('market');
    expect(cap.riskLevel).toBe('read');
  });
});

// Kline / intraday / news timestamps are epoch SECONDS (each manifest's own
// formatter does `timestamp * 1000`), but `provenance.marketTime` is epoch MS
// everywhere else — `market.quote` writes `quote.timestamp * 1000` and the
// longbridge adapter's `marketTimeMsFrom()` multiplies by 1000.
const SECOND_TS = 1710000000;

describe('provenance.marketTime is epoch milliseconds', () => {
  it('market.kline converts the last bar timestamp from seconds', async () => {
    const cap = createMarketKlineCapability(
      fetchers({
        getKline: async () => [
          { symbol: 'AAPL.US', timestamp: SECOND_TS - 86400, open: 1, high: 1, low: 1, close: 1, volume: 1 },
          { symbol: 'AAPL.US', timestamp: SECOND_TS, open: 2, high: 2, low: 2, close: 2, volume: 2 },
        ],
      })
    );
    const result = await cap.execute({ symbol: 'AAPL.US' }, { now: () => 12345 });
    expect(result.provenance.marketTime).toBe(SECOND_TS * 1000);
  });

  it('market.intraday converts the last tick timestamp from seconds', async () => {
    const cap = createMarketIntradayCapability(
      fetchers({
        getIntraday: async () => [
          { symbol: 'AAPL.US', timestamp: SECOND_TS - 60, price: 199, volume: 10 },
          { symbol: 'AAPL.US', timestamp: SECOND_TS, price: 200, volume: 20 },
        ],
      })
    );
    const result = await cap.execute({ symbol: 'AAPL.US' }, { now: () => 12345 });
    expect(result.provenance.marketTime).toBe(SECOND_TS * 1000);
  });

  it('research.news converts the latest item timestamp from seconds', async () => {
    const cap = createResearchNewsCapability(
      fetchers({
        getNews: async () => [
          {
            id: 'n-1',
            title: 'Apple ships',
            summary: 'A summary.',
            url: 'https://example.com/n1',
            timestamp: SECOND_TS,
            symbols: ['AAPL.US'],
          },
        ],
      })
    );
    const result = await cap.execute({ symbol: 'AAPL.US' }, { now: () => 12345 });
    expect(result.provenance.marketTime).toBe(SECOND_TS * 1000);
  });

  it('leaves marketTime undefined when the series is empty', async () => {
    const cap = createMarketKlineCapability(fetchers({ getKline: async () => [] }));
    const result = await cap.execute({ symbol: 'AAPL.US' }, { now: () => 12345 });
    expect(result.provenance.marketTime).toBeUndefined();
  });

  it('company.valuation formats metrics with fixed decimals and skips non-finite or missing values', async () => {
    const cap = createCompanyValuationCapability(
      fetchers({
        getCalcIndex: async () => ({
          symbol: 'AAPL.US',
          pe: 28.456789,
          pb: Number.NaN,
          dpsRate: 1.2345678901234567,
          totalMarketValue: 3_123_456_789_012,
          turnoverRate: -0,
          ytdChangeRate: Number.POSITIVE_INFINITY,
          amplitude: 3.5,
        }),
      })
    );
    const result = await cap.execute({ symbol: 'AAPL.US' }, { now: () => 12345 });
    expect(result.summary).toContain('Symbol: AAPL.US');
    expect(result.summary).toContain('PE: 28.46');
    expect(result.summary).toContain('Dividend yield: 1.23%');
    expect(result.summary).toContain('Market value: 3,123,456,789,012');
    expect(result.summary).toContain('Turnover: 0.00%');
    expect(result.summary).toContain('Amplitude: 3.50%');
    expect(result.summary).not.toContain('NaN');
    expect(result.summary).not.toContain('Infinity');
    expect(result.summary).not.toContain('PB:');
    expect(result.summary).not.toContain('YTD change:');
    expect(result.summary).not.toContain('Volume ratio:');
  });

  it('rounds negative valuation metrics and preserves the full P/E in the summary', () => {
    const lines = formatCalcIndex({
      symbol: 'AAPL.US',
      pe: 1234.567,
      ytdChangeRate: -0.005,
      turnoverRate: -0.004,
    }).split('\n');
    expect(lines).toContain('PE: 1234.57');
    expect(lines).toContain('YTD change: -0.01%');
    expect(lines).toContain('Turnover: 0.00%');
  });
});

describe('research.news with unverified publication times', () => {
  const FETCHED_S = 1_700_000_060;
  const PUBLISHED_S = 1_699_990_000;

  afterEach(() => {
    setSystemTime();
  });

  const run = (entries: object[]) => {
    setSystemTime(new Date(FETCHED_S * 1000));
    const news = parseNewsResponse(JSON.stringify(entries));
    return createResearchNewsCapability(fetchers({ getNews: async () => news })).execute({ symbol: 'AAPL.US' }, {});
  };

  it.each([undefined, null, '', 'not-a-date'])(
    'keeps the title and link but reports no publication time for %p',
    async (published_at) => {
      const result = await run([{ id: 'n-1', title: 'Undated fixture', url: 'https://example.com/n-1', published_at }]);
      expect(result.data[0]).toMatchObject({ title: 'Undated fixture', url: 'https://example.com/n-1' });
      expect(result.summary).toContain('- Undated fixture (Publication time unknown)');
      expect(result.provenance.marketTime).toBeUndefined();
      expect(result.provenance.fetchedAt).toBe(FETCHED_S * 1000);
    }
  );

  it('takes the source time of a mixed list from the first item with a real date', async () => {
    const result = await run([
      { id: 'undated', title: 'Undated' },
      { id: 'dated', title: 'Dated', published_at: String(PUBLISHED_S) },
      { id: 'invalid', title: 'Invalid', published_at: 'not-a-date' },
      { id: 'older', title: 'Older', published_at: String(PUBLISHED_S - 60) },
    ]);
    expect(result.data.map((item) => item.id)).toEqual(['undated', 'dated', 'invalid', 'older']);
    expect(result.summary?.split('\n').slice(2)).toEqual([
      '- Undated (Publication time unknown)',
      `- Dated (${new Date(PUBLISHED_S * 1000).toLocaleString()})`,
      '- Invalid (Publication time unknown)',
      `- Older (${new Date((PUBLISHED_S - 60) * 1000).toLocaleString()})`,
    ]);
    expect(result.provenance.marketTime).toBe(PUBLISHED_S * 1000);
  });
});

it('labels mainland quotes and bars in yuan while keeping numeric prices unchanged', async () => {
  const symbol = '600519.SH';
  const { instrumentId, ...values } = quote;
  const source = fetchers({
    getQuote: async () => ({ ...values, symbol }),
    getKline: async () => [{ ...values, symbol, close: 200 }],
  });
  const tick = await createMarketQuoteCapability(source).execute({ symbol }, {});
  const bars = await createMarketKlineCapability(source).execute({ symbol }, {});
  expect(tick.data.lastPrice).toBe(200);
  expect(tick.summary).toContain('¥200.00');
  expect(tick.summary).not.toContain('$');
  expect(bars.summary).toContain('C¥200.00');
  expect(bars.summary).not.toContain('$');
});

it('labels every quoted price in its listing currency and leaves unknown currencies unmarked', async () => {
  const prices = { lastPrice: 414.2, change: 4.2, changePercent: 1.02, open: 411.5, high: 418, low: 409.4, prevClose: 410 };
  for (const [symbol, unit] of [
    ['600519.SH', '¥'], ['0700.HK', 'HK$'], ['9988.HK', 'HK$'], ['8083.HK', 'HK$'], ['AAPL.US', '$'], ['BTCUSD.HAS', '$'],
    ['D05.SG', ''], ['H78.SG', ''], ['80700.HK', ''], ['9834.HK', ''], ['09067.HK', ''], ['HSI.HK', ''], ['.SPX.US', ''], ['000001.SH', ''], ['BABA.HAS', ''],
  ]) {
    const listing = { symbol, volume: 1234, timestamp: 1710000000, ...prices };
    const result = await createMarketQuoteCapability(fetchers({ getQuote: async () => ({ ...listing }) })).execute({ symbol }, {});
    expect(result.data).toEqual(listing);
    expect(result.summary?.split('\n')).toEqual([
      `[up] ${symbol}: ${unit}414.20`,
      'Change: +4.20 (+1.02%)',
      'Volume: 1,234',
      `High: ${unit}418.00 | Low: ${unit}409.40`,
      `Open: ${unit}411.50 | Prev Close: ${unit}410.00`,
      expect.stringMatching(/^As of: /),
    ]);
  }
});
