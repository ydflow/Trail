import { describe, expect, it } from 'bun:test';
import { ANSWER_BLOCK_FENCE_LANG, parseAnswerBlock, type ComparisonTableBlock, type Kline, type PortfolioSnapshot, type Quote } from '@finagent/core';
import { LocalFinanceAgentBackend } from './local-finance-agent-backend.ts';
import { MarketDataService } from './market-data-service.ts';
import { routeFinanceIntent } from './intent-router.ts';

const quote: Quote = {
  symbol: 'AAPL.US',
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

const kline: Kline = {
  symbol: 'AAPL.US',
  timestamp: 1710000000,
  open: 198,
  high: 203,
  low: 197,
  close: 200,
  volume: 4567,
};

const klineDown: Kline = {
  ...kline,
  timestamp: 1710086400,
  close: 194,
};

const klineUp: Kline = {
  ...kline,
  timestamp: 1710172800,
  close: 202,
};

const portfolio: PortfolioSnapshot = {
  baseCurrency: 'USD',
  totalAssets: 10000,
  cash: 1500,
  accounts: [],
  holdings: [
    {
      symbol: 'AAPL.US',
      name: 'Apple',
      currency: 'USD',
      quantity: 10,
      costPrice: 180,
      marketPrice: 200,
      marketValue: 2000,
      marketValueBase: 2000,
      unrealizedPnL: 200,
      unrealizedPnLPercent: 11.11,
    },
  ],
  fetchedAt: 0,
};

describe('routeFinanceIntent', () => {
  it('routes explicit quote requests', () => {
    expect(routeFinanceIntent('AAPL.US quote')).toMatchObject({
      intent: 'quote',
      symbol: 'AAPL.US',
    });
  });

  it('uses recent session symbol for follow-up chart requests', () => {
    expect(routeFinanceIntent('看下走势', {
      id: 's1',
      recentSymbols: ['TSLA.US'],
      toolCalls: [],
    })).toMatchObject({
      intent: 'kline',
      symbol: 'TSLA.US',
    });
  });

  it('keeps the class-share dot in BRK.B.US for quote and kline routes', () => {
    expect(routeFinanceIntent('BRK.B.US 行情')).toMatchObject({
      intent: 'quote',
      symbol: 'BRK.B.US',
    });
    expect(routeFinanceIntent('BRK.B.US K线')).toMatchObject({
      intent: 'kline',
      symbol: 'BRK.B.US',
    });
  });

  it('extracts ordinary symbols followed by punctuation and normalizes case', () => {
    expect(routeFinanceIntent('AAPL.US 行情。')).toMatchObject({
      intent: 'quote',
      symbol: 'AAPL.US',
    });
    expect(routeFinanceIntent('0700.HK K线?')).toMatchObject({
      intent: 'kline',
      symbol: '0700.HK',
    });
    expect(routeFinanceIntent('brk.b.us quote, please')).toMatchObject({
      intent: 'quote',
      symbol: 'BRK.B.US',
    });
  });

  it('prefers an explicit full symbol over recent session symbols', () => {
    expect(routeFinanceIntent('BRK.B.US 行情', {
      id: 's1',
      recentSymbols: ['TSLA.US'],
      toolCalls: [],
    })).toMatchObject({
      intent: 'quote',
      symbol: 'BRK.B.US',
    });
  });

  it('routes unsupported input to a friendly boundary', () => {
    expect(routeFinanceIntent('hello')).toMatchObject({
      intent: 'unsupported',
    });
  });

  it('routes portfolio risk requests to multi-step analysis', () => {
    expect(routeFinanceIntent('分析我的组合风险')).toMatchObject({
      intent: 'portfolio_risk',
    });
  });
});

describe('MarketDataService', () => {
  it('caches quote results within the TTL', async () => {
    let calls = 0;
    let now = 1_000;
    const service = new MarketDataService({
      quoteTTL: 1_000,
      now: () => now,
      fetchers: {
        getQuote: async () => {
          calls += 1;
          return quote;
        },
      },
    });

    await service.getQuote('AAPL.US');
    await service.getQuote('AAPL.US');
    now = 2_001;
    await service.getQuote('AAPL.US');

    expect(calls).toBe(2);
  });

  it('coalesces concurrent quote requests for the same symbol', async () => {
    let calls = 0;
    const service = new MarketDataService({
      fetchers: {
        getQuote: async () => {
          calls += 1;
          await new Promise((resolve) => setTimeout(resolve, 5));
          return quote;
        },
      },
    });

    const [first, second] = await Promise.all([
      service.getQuote('AAPL.US'),
      service.getQuote('AAPL.US'),
    ]);

    expect(first).toEqual(second);
    expect(calls).toBe(1);
  });

  function createRangeKlineService() {
    const requests: Array<{ start?: number; end?: number }> = [];
    const service = new MarketDataService({
      fetchers: {
        getKline: async (options) => {
          requests.push({ start: options.start, end: options.end });
          await new Promise((resolve) => setTimeout(resolve, 5));
          return [{ ...kline, timestamp: options.start ?? 0 }];
        },
      },
    });
    return { service, requests };
  }

  const firstRange = {
    symbol: 'AAPL.US',
    period: '1d',
    limit: 30,
    start: 1_700_000_000,
    end: 1_702_592_000,
  } as const;
  const secondRange = {
    symbol: 'AAPL.US',
    period: '1d',
    limit: 30,
    start: 1_710_000_000,
    end: 1_712_592_000,
  } as const;

  it('fetches kline separately for different date ranges called sequentially', async () => {
    const { service, requests } = createRangeKlineService();

    const first = await service.getKline(firstRange);
    const second = await service.getKline(secondRange);

    expect(requests).toHaveLength(2);
    expect(first[0]?.timestamp).toBe(firstRange.start);
    expect(second[0]?.timestamp).toBe(secondRange.start);
  });

  it('does not coalesce concurrent kline requests for different date ranges', async () => {
    const { service, requests } = createRangeKlineService();

    const [first, second] = await Promise.all([
      service.getKline(firstRange),
      service.getKline(secondRange),
    ]);

    expect(requests).toHaveLength(2);
    expect(first[0]?.timestamp).toBe(firstRange.start);
    expect(second[0]?.timestamp).toBe(secondRange.start);
  });

  it('fetches kline separately when only the range end differs', async () => {
    const { service, requests } = createRangeKlineService();

    await service.getKline(firstRange);
    await service.getKline({ ...firstRange, end: firstRange.end + 86_400 });

    expect(requests).toHaveLength(2);
  });

  it('reuses cached and in-flight kline results for the same date range', async () => {
    const { service, requests } = createRangeKlineService();

    const [first, second] = await Promise.all([
      service.getKline(firstRange),
      service.getKline({ ...firstRange }),
    ]);
    const third = await service.getKline({ ...firstRange });

    expect(requests).toHaveLength(1);
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(first[0]?.timestamp).toBe(firstRange.start);
  });

  it('treats omitted kline period, limit and range like their defaults', async () => {
    const { service, requests } = createRangeKlineService();

    await service.getKline({ symbol: 'AAPL.US' });
    await service.getKline({ symbol: 'AAPL.US', period: '1d', limit: 100 });

    expect(requests).toHaveLength(1);
  });
});

describe('LocalFinanceAgentBackend', () => {
  it('answers quote requests and records session context', async () => {
    const backend = createBackend();

    const result = await backend.send({
      sessionId: 's1',
      content: 'AAPL.US quote',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    const response = result.data;

    expect(response.toolName).toBe('get_quote');
    expect(response.content).toContain('AAPL.US');
    expect(response.session?.recentSymbols).toEqual(['AAPL.US']);
    expect(response.toolCalls?.[0]).toMatchObject({
      toolName: 'get_quote',
      status: 'success',
      args: { symbol: 'AAPL.US' },
    });
  });

  it('uses session symbol for follow-up kline requests', async () => {
    const backend = createBackend();

    await backend.send({ sessionId: 's1', content: 'AAPL.US quote' });
    const result = await backend.send({ sessionId: 's1', content: '看下走势' });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    const response = result.data;
    expect(response.toolName).toBe('get_kline');
    expect(response.content).toContain('AAPL.US K-Line');
  });

  it('returns the MVP boundary for unsupported requests', async () => {
    const backend = createBackend();

    const result = await backend.send({ sessionId: 'default', content: 'hello' });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    const response = result.data;
    expect(response.content).toContain('当前 MVP 支持');
    expect(response.content).toContain('600519.SH');
    expect(response.content).toContain('300750.SZ');
    expect(response.toolName).toBeUndefined();
  });

  it('analyzes portfolio risk with portfolio, quote, and kline tool calls', async () => {
    const backend = createBackend();

    const result = await backend.send({ sessionId: 's1', content: '分析我的组合风险' });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.data.answer).toContain('Portfolio Risk Summary');
    expect(result.data.answer).toContain('Total value: $10000.00 | Invested: $8500.00');
    expect(result.data.toolCalls?.map((toolCall) => toolCall.toolName)).toEqual([
      'get_portfolio',
      'get_quote',
      'get_kline',
    ]);
    expect(result.data.sessionSnapshot.recentSymbols).toEqual(['AAPL.US']);
    expect(result.data.trace).toHaveLength(3);
  });

  it('uses a confirmed CNY base currency for risk totals independently of the holding currency', async () => {
    const backend = new LocalFinanceAgentBackend({
      marketData: new MarketDataService({
        fetchers: {
          getPortfolio: async () => ({ ...portfolio, baseCurrency: 'CNY' }),
          getQuote: async () => quote,
          getKline: async () => [kline, klineDown, klineUp],
        },
      }),
    });
    const result = await backend.send({ sessionId: 'risk-cny', content: '分析我的组合风险' });
    if (!result.ok) throw new Error(result.error.message);
    expect(result.data.answer).toContain('Total value: ¥10000.00 | Invested: ¥8500.00');
  });

  it('fetches and reports the top five holdings sorted by market value for portfolio risk regardless of input order', async () => {
    const holdings: PortfolioSnapshot['holdings'] = [
      { symbol: '600000.SH', name: '浦发银行', currency: 'CNY', quantity: 10, costPrice: 10, marketPrice: 10, marketValue: 100, marketValueBase: 100, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600001.SH', name: '邯郸钢铁', currency: 'CNY', quantity: 9, costPrice: 10, marketPrice: 10, marketValue: 90, marketValueBase: 90, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600002.SH', name: '齐鲁石化', currency: 'CNY', quantity: 8, costPrice: 10, marketPrice: 10, marketValue: 80, marketValueBase: 80, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600003.SH', name: 'ST东北高', currency: 'CNY', quantity: 7, costPrice: 10, marketPrice: 10, marketValue: 70, marketValueBase: 70, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600004.SH', name: '白云机场', currency: 'CNY', quantity: 6, costPrice: 10, marketPrice: 10, marketValue: 60, marketValueBase: 60, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600519.SH', name: '贵州茅台', currency: 'CNY', quantity: 1, costPrice: 1500, marketPrice: 1500, marketValue: 1500, marketValueBase: 1500, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
    ];
    const expectedTopFive = ['600519.SH', '600000.SH', '600001.SH', '600002.SH', '600003.SH'];
    const originalOrder = holdings.map((holding) => holding.symbol);

    const runScenario = async (inputHoldings: PortfolioSnapshot['holdings'], sessionId: string) => {
      const quoteSymbols: string[] = [];
      const klineSymbols: string[] = [];
      const backend = new LocalFinanceAgentBackend({
        now: () => 1710000000000,
        marketData: new MarketDataService({
          fetchers: {
            getPortfolio: async () => ({
              baseCurrency: 'CNY',
              totalAssets: 1900,
              cash: 0,
              accounts: [],
              holdings: inputHoldings,
              fetchedAt: 1710000000,
            }),
            getQuote: async (symbol) => {
              quoteSymbols.push(symbol);
              return { ...quote, symbol, changePercent: 2.04 };
            },
            getKline: async (options) => {
              klineSymbols.push(options.symbol);
              return [
                { ...kline, symbol: options.symbol, timestamp: 1710000000, close: 100 },
                { ...kline, symbol: options.symbol, timestamp: 1710086400, close: 105 },
                { ...kline, symbol: options.symbol, timestamp: 1710172800, close: 110 },
              ];
            },
          },
        }),
      });

      const result = await backend.send({ sessionId, content: '分析我的组合风险' });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.error.message);
      return { response: result.data, quoteSymbols, klineSymbols };
    };

    const forward = await runScenario(holdings, 'risk-top5-forward');
    const reversedInput = [...holdings].reverse();
    const reversedOrder = reversedInput.map((holding) => holding.symbol);
    const reversed = await runScenario(reversedInput, 'risk-top5-reversed');

    expect(holdings.map((holding) => holding.symbol)).toEqual(originalOrder);
    expect(reversedInput.map((holding) => holding.symbol)).toEqual(reversedOrder);

    for (const run of [forward, reversed]) {
      expect(run.quoteSymbols).toHaveLength(5);
      expect(run.klineSymbols).toHaveLength(5);
      expect(new Set(run.quoteSymbols)).toEqual(new Set(expectedTopFive));
      expect(new Set(run.klineSymbols)).toEqual(new Set(expectedTopFive));
      expect(run.quoteSymbols).toContain('600519.SH');
      expect(run.quoteSymbols).not.toContain('600004.SH');

      expect(run.response.answer).toContain('Total value: ¥1900.00 | Invested: ¥1900.00');
      expect(run.response.answer).toContain('- 600519.SH: weight 78.9%, 30d vol 0.1%, day 2.04%');
      expect(run.response.answer).not.toContain('30d vol n/a');
      expect(run.response.answer).not.toContain('day n/a');
      expect(run.response.answer).not.toContain('600004.SH');

      const fenceMatch = run.response.answer.match(
        new RegExp(`\`\`\`${ANSWER_BLOCK_FENCE_LANG}\\n([\\s\\S]*?)\\n\`\`\``)
      );
      expect(fenceMatch).not.toBeNull();
      const parsed = parseAnswerBlock(fenceMatch![1]);
      expect(parsed.ok).toBe(true);
      expect(parsed.block?.type).toBe('comparison_table');
      const table = parsed.block as ComparisonTableBlock;
      expect(table.columns.map((column) => column.id)).toEqual(expectedTopFive);
      const weightRow = table.rows.find((row) => row.label === 'Weight');
      const volRow = table.rows.find((row) => row.label === '30d volatility');
      const dayRow = table.rows.find((row) => row.label === 'Day change');
      expect(weightRow?.values[0]).toBeCloseTo(1500 / 1900, 6);
      expect(volRow?.values).toHaveLength(5);
      for (const value of volRow?.values ?? []) {
        expect(typeof value).toBe('number');
        expect(value as number).toBeGreaterThan(0);
      }
      expect(dayRow?.values).toEqual([2.04, 2.04, 2.04, 2.04, 2.04]);
    }

    expect(reversed.response.answer).toBe(forward.response.answer);
  });

  it('preserves per-call failure degradation for sorted top-five holdings in portfolio risk', async () => {
    const holdings: PortfolioSnapshot['holdings'] = [
      { symbol: '600000.SH', name: '浦发银行', currency: 'CNY', quantity: 10, costPrice: 10, marketPrice: 10, marketValue: 100, marketValueBase: 100, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600001.SH', name: '邯郸钢铁', currency: 'CNY', quantity: 9, costPrice: 10, marketPrice: 10, marketValue: 90, marketValueBase: 90, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600002.SH', name: '齐鲁石化', currency: 'CNY', quantity: 8, costPrice: 10, marketPrice: 10, marketValue: 80, marketValueBase: 80, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600003.SH', name: 'ST东北高', currency: 'CNY', quantity: 7, costPrice: 10, marketPrice: 10, marketValue: 70, marketValueBase: 70, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600004.SH', name: '白云机场', currency: 'CNY', quantity: 6, costPrice: 10, marketPrice: 10, marketValue: 60, marketValueBase: 60, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
      { symbol: '600519.SH', name: '贵州茅台', currency: 'CNY', quantity: 1, costPrice: 1500, marketPrice: 1500, marketValue: 1500, marketValueBase: 1500, unrealizedPnL: 0, unrealizedPnLPercent: 0 },
    ];
    const backend = new LocalFinanceAgentBackend({
      now: () => 1710000000000,
      marketData: new MarketDataService({
        fetchers: {
          getPortfolio: async () => ({
            baseCurrency: 'CNY',
            totalAssets: 1900,
            cash: 0,
            accounts: [],
            holdings,
            fetchedAt: 1710000000,
          }),
          getQuote: async (symbol) => {
            if (symbol === '600519.SH') throw new Error('quote timeout');
            return { ...quote, symbol, changePercent: 2.04 };
          },
          getKline: async (options) => [
            { ...kline, symbol: options.symbol, timestamp: 1710000000, close: 100 },
            { ...kline, symbol: options.symbol, timestamp: 1710086400, close: 105 },
            { ...kline, symbol: options.symbol, timestamp: 1710172800, close: 110 },
          ],
        },
      }),
    });

    const result = await backend.send({ sessionId: 'risk-top5-partial-fail', content: '分析我的组合风险' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);

    expect(result.data.answer).toContain('- 600519.SH: weight 78.9%, 30d vol 0.1%, day n/a');
    expect(result.data.answer).toContain('- 600000.SH: weight 5.3%, 30d vol 0.1%, day 2.04%');
    expect(result.data.answer).toContain('- Data gaps: get_quote failed.');
    expect(result.data.toolCalls?.filter((call) => call.status === 'error')).toHaveLength(1);
    expect(result.data.toolCalls?.filter((call) => call.toolName === 'get_quote')).toHaveLength(5);
    expect(result.data.toolCalls?.filter((call) => call.toolName === 'get_kline')).toHaveLength(5);
  });

  it('routes 股价 and 报价 phrases to get_quote while keeping 股价走势 as get_kline', async () => {
    const backend = createBackend();
    const q1 = await backend.send({ sessionId: 'zh-q1', content: 'AAPL.US 现在股价是多少？' });
    expect(q1.ok).toBe(true);
    if (!q1.ok) throw new Error(q1.error.message);
    expect(q1.data.toolName).toBe('get_quote');

    const q2 = await backend.send({ sessionId: 'zh-q2', content: '查一下 AAPL.US 报价' });
    expect(q2.ok).toBe(true);
    if (!q2.ok) throw new Error(q2.error.message);
    expect(q2.data.toolName).toBe('get_quote');

    const k1 = await backend.send({ sessionId: 'zh-k1', content: 'AAPL.US 股价走势' });
    expect(k1.ok).toBe(true);
    if (!k1.ok) throw new Error(k1.error.message);
    expect(k1.data.toolName).toBe('get_kline');
  });
});

function createBackend() {
  const marketData = new MarketDataService({
    fetchers: {
      getQuote: async () => quote,
      getKline: async () => [kline, klineDown, klineUp],
      getPortfolio: async () => portfolio,
      getIntraday: async () => [],
      getLongBridgeStatus: async () => ({
        installed: true,
        authed: true,
        available: true,
        status: 'available',
      }),
    },
  });

  return new LocalFinanceAgentBackend({ marketData, now: () => 1710000000000 });
}
