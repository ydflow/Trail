import { describe, expect, it } from 'bun:test';
import { ANSWER_BLOCK_FENCE_LANG, parseAnswerBlock, type ComparisonTableBlock, type Kline, type PortfolioSnapshot, type Quote } from '@finagent/core';
import { LocalFinanceAgentBackend } from './local-finance-agent-backend.ts';
import { MarketDataService } from './market-data-service.ts';
import { routeFinanceIntent, unsupportedFinanceMessage } from './intent-router.ts';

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

  it('recognizes symbols typed with full-width letters, digits and full stops', () => {
    const session = { id: 's1', recentSymbols: ['TSLA.US'], toolCalls: [] };
    for (const [message, intent, symbol] of [
      ['６００５１９．ＳＨ 股价', 'quote', '600519.SH'],
      ['ＢＲＫ．Ｂ．ＵＳ K线', 'kline', 'BRK.B.US'],
      ['０７００．ＨＫ 分时', 'intraday', '0700.HK'],
      ['（６００５１９.ｓｈ），行情？', 'quote', '600519.SH'],
    ] as const) {
      expect(routeFinanceIntent(message)).toEqual({ intent, text: message, symbol });
      expect(routeFinanceIntent(message, session)).toEqual({ intent, text: message, symbol });
    }
    expect(routeFinanceIntent('查一下报价。', session)).toMatchObject({ intent: 'quote', symbol: 'TSLA.US' });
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

  it('routes the example questions from the unsupported message', () => {
    const examples = [...unsupportedFinanceMessage().matchAll(/「(.+?)」/g)].map((match) => match[1]!);

    expect(examples).toEqual(['600519.SH 分时', '分析我的组合风险']);
    expect(examples.map((example) => routeFinanceIntent(example))).toEqual([
      { intent: 'intraday', text: '600519.SH 分时', symbol: '600519.SH' },
      { intent: 'portfolio_risk', text: '分析我的组合风险' },
    ]);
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

  it('refetches empty 1m bars immediately and caches the recovered bars', async () => {
    let calls = 0;
    const service = new MarketDataService({
      now: () => 0,
      fetchers: {
        getKline: async () => {
          calls += 1;
          return calls === 1 ? [] : [kline];
        },
      },
    });
    const request = { symbol: kline.symbol, period: '1m', limit: 300 } as const;

    expect(await service.getKline(request)).toEqual([]);
    const retry = await service.getKline(request);
    expect(calls).toBe(2);
    expect(retry).toEqual([kline]);
    expect(await service.getKline(request)).toEqual([kline]);
    expect(calls).toBe(2);
  });

  it('still caches empty daily bars', async () => {
    let calls = 0;
    const service = new MarketDataService({
      now: () => 0,
      fetchers: {
        getKline: async () => {
          calls += 1;
          return [];
        },
      },
    });

    await service.getKline(firstRange);
    await service.getKline(firstRange);
    expect(calls).toBe(1);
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
    expect(response.content).toContain('个股查询');
    expect(response.content).toContain('组合查询');
    expect(response.content).toContain('分时和持仓数据需要先连接长桥');
    expect(response.toolName).toBeUndefined();
    expect(response.toolCalls).toEqual([]);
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

  const makeHolding = (symbol: string, name: string, v: number, quantity = 1): PortfolioSnapshot['holdings'][number] => (
    { symbol, name, currency: 'CNY', quantity, costPrice: v / quantity, marketPrice: v / quantity, marketValue: v, marketValueBase: v, unrealizedPnL: 0, unrealizedPnLPercent: 0 }
  );
  const makeSixHoldings = (fifth = 70) => [
    makeHolding('600000.SH', '浦发银行', 100, 10),
    makeHolding('600001.SH', '邯郸钢铁', 90, 9),
    makeHolding('600002.SH', '齐鲁石化', 80, 8),
    makeHolding('600003.SH', 'ST东北高', fifth, 7),
    makeHolding('600004.SH', '白云机场', 60, 6),
    makeHolding('600519.SH', '贵州茅台', 1500, 1),
  ];
  const runRiskScenario = async (holdings: PortfolioSnapshot['holdings'], totalAssets: number, sessionId: string, getQuote?: (s: string) => Promise<Quote>) => {
    const quoteSymbols: string[] = [];
    const klineSymbols: string[] = [];
    const backend = new LocalFinanceAgentBackend({
      now: () => 1710000000000,
      marketData: new MarketDataService({
        fetchers: {
          getPortfolio: async () => ({ baseCurrency: 'CNY', totalAssets, cash: 0, accounts: [], holdings, fetchedAt: 1710000000 }),
          getQuote: async (symbol) => { quoteSymbols.push(symbol); return getQuote ? getQuote(symbol) : { ...quote, symbol, changePercent: 2.04 }; },
          getKline: async (options) => {
            klineSymbols.push(options.symbol);
            return [100, 105, 110].map((close, i) => ({ ...kline, symbol: options.symbol, timestamp: 1710000000 + i * 86400, close }));
          },
        },
      }),
    });
    const result = await backend.send({ sessionId, content: '分析我的组合风险' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    return { response: result.data, quoteSymbols, klineSymbols };
  };
  const parseComparisonTable = (answer: string): ComparisonTableBlock => {
    const match = answer.match(new RegExp(`\`\`\`${ANSWER_BLOCK_FENCE_LANG}\\n([\\s\\S]*?)\\n\`\`\``));
    expect(match).not.toBeNull();
    const parsed = parseAnswerBlock(match![1]);
    expect(parsed.ok).toBe(true);
    expect(parsed.block?.type).toBe('comparison_table');
    return parsed.block as ComparisonTableBlock;
  };
  const expectedTopFive = ['600519.SH', '600000.SH', '600001.SH', '600002.SH', '600003.SH'];

  it('fetches and reports the top five holdings sorted by market value for portfolio risk regardless of input order', async () => {
    const holdings = makeSixHoldings(70);
    const reversedInput = [...holdings].reverse();
    const originalOrder = holdings.map((h) => h.symbol);
    const reversedOrder = reversedInput.map((h) => h.symbol);
    const forward = await runRiskScenario(holdings, 1900, 'risk-top5-forward');
    const reversed = await runRiskScenario(reversedInput, 1900, 'risk-top5-reversed');
    expect(holdings.map((h) => h.symbol)).toEqual(originalOrder);
    expect(reversedInput.map((h) => h.symbol)).toEqual(reversedOrder);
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
      const table = parseComparisonTable(run.response.answer);
      expect(table.columns.map((c) => c.id)).toEqual(expectedTopFive);
      expect(table.rows.find((r) => r.label === 'Weight')?.values[0]).toBeCloseTo(1500 / 1900, 6);
      const volValues = table.rows.find((r) => r.label === '30d volatility')?.values ?? [];
      expect(volValues).toHaveLength(5);
      for (const value of volValues) expect(value as number).toBeGreaterThan(0);
      expect(table.rows.find((r) => r.label === 'Day change')?.values).toEqual([2.04, 2.04, 2.04, 2.04, 2.04]);
    }
    expect(reversed.response.answer).toBe(forward.response.answer);
  });

  it('breaks fifth- and sixth-place market-value ties by ascending symbol regardless of input order', async () => {
    const holdings = makeSixHoldings(60);
    const reversedInput = [...holdings].reverse();
    const originalOrder = holdings.map((h) => h.symbol);
    const reversedOrder = reversedInput.map((h) => h.symbol);
    const changePercentBySymbol: Record<string, number> = { '600003.SH': 2, '600004.SH': -4 };
    const getQuote = async (symbol: string) => ({ ...quote, symbol, changePercent: changePercentBySymbol[symbol] ?? 2.04 });
    const forward = await runRiskScenario(holdings, 1890, 'risk-tie-forward', getQuote);
    const reversed = await runRiskScenario(reversedInput, 1890, 'risk-tie-reversed', getQuote);
    expect(holdings.map((h) => h.symbol)).toEqual(originalOrder);
    expect(reversedInput.map((h) => h.symbol)).toEqual(reversedOrder);
    for (const run of [forward, reversed]) {
      expect(run.quoteSymbols).toEqual(expectedTopFive);
      expect(run.klineSymbols).toEqual(expectedTopFive);
      expect(run.response.answer).toContain('Total value: ¥1890.00 | Invested: ¥1890.00');
      expect(run.response.answer).toContain('- 600003.SH: weight 3.2%, 30d vol 0.1%, day 2.00%');
      expect(run.response.answer).not.toContain('600004.SH');
      expect(run.response.answer).not.toContain('-4.00%');
      const table = parseComparisonTable(run.response.answer);
      expect(table.columns.map((c) => c.id)).toEqual(expectedTopFive);
      expect(table.rows.find((r) => r.label === 'Weight')?.values[4]).toBeCloseTo(60 / 1890, 6);
      const volValues = table.rows.find((r) => r.label === '30d volatility')?.values ?? [];
      expect(volValues).toHaveLength(5);
      for (const value of volValues) expect(value as number).toBeGreaterThan(0);
      expect(table.rows.find((r) => r.label === 'Day change')?.values).toEqual([2.04, 2.04, 2.04, 2.04, 2]);
    }
    expect(reversed.quoteSymbols).toEqual(forward.quoteSymbols);
    expect(reversed.klineSymbols).toEqual(forward.klineSymbols);
    expect(reversed.response.answer).toBe(forward.response.answer);
    expect(parseComparisonTable(reversed.response.answer)).toEqual(parseComparisonTable(forward.response.answer));
  });

  it('preserves per-call failure degradation for sorted top-five holdings in portfolio risk', async () => {
    const { response } = await runRiskScenario(makeSixHoldings(70), 1900, 'risk-top5-partial-fail', async (symbol) => {
      if (symbol === '600519.SH') throw new Error('quote timeout');
      return { ...quote, symbol, changePercent: 2.04 };
    });
    expect(response.answer).toContain('- 600519.SH: weight 78.9%, 30d vol 0.1%, day n/a');
    expect(response.answer).toContain('- 600000.SH: weight 5.3%, 30d vol 0.1%, day 2.04%');
    expect(response.answer).toContain('- Data gaps: get_quote failed.');
    expect(response.toolCalls?.filter((call) => call.status === 'error')).toHaveLength(1);
    expect(response.toolCalls?.filter((call) => call.toolName === 'get_quote')).toHaveLength(5);
    expect(response.toolCalls?.filter((call) => call.toolName === 'get_kline')).toHaveLength(5);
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
