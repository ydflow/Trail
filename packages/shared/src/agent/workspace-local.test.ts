// WorkspaceContext → Agent run (local runtime): the workspace's active symbol
// must inform intent routing without being named in the user message.

import { describe, expect, it } from 'bun:test';
import { LocalRuntimeAdapter } from './local-runtime-adapter.ts';
import { LocalFinanceAgentBackend } from './local-finance-agent-backend.ts';

function fakeMarketData() {
  return {
    getQuote: async (symbol = 'NVDA.US') => ({
      symbol,
      lastPrice: 192.6,
      change: 2.03,
      changePercent: 1.07,
      volume: 1000,
      timestamp: 1,
      high: 193,
      low: 190,
      open: 191,
      prevClose: 190.57,
    }),
    getKline: async () => [
      { symbol: 'NVDA.US', timestamp: 1, open: 190, high: 192, low: 189, close: 191, volume: 1000 },
      { symbol: 'NVDA.US', timestamp: 2, open: 191, high: 194, low: 190, close: 193, volume: 1200 },
    ],
    getIntraday: async () => [],
    getPortfolio: async () => ({ baseCurrency: 'USD', accounts: [], holdings: [], fetchedAt: 0 }),
    getLongBridgeStatus: async () => ({ installed: true, available: true } as never),
  } as never;
}

describe('WorkspaceContext → agent run (local)', () => {
  it('routes "最近走势怎么样？" to kline using the active workspace symbol', async () => {
    const backend = new LocalFinanceAgentBackend({ marketData: fakeMarketData() });
    const adapter = new LocalRuntimeAdapter({ backend });

    const toolNames: string[] = [];
    const answers: string[] = [];
    for await (const event of adapter.run({
      sessionId: 's1',
      runId: 'r1',
      content: '最近走势怎么样？',
      workspaceContext: { activeSymbol: 'NVDA.US', activeView: 'chart' },
    })) {
      if (event.type === 'tool_started') toolNames.push(event.payload.toolCall.toolName);
      if (event.type === 'message_delta') answers.push(event.payload.answer);
    }

    expect(toolNames).toEqual(['get_kline']);
    expect(answers.join('')).toContain('NVDA');
  });

  it('quotes an explicit full-width symbol instead of the active workspace symbol', async () => {
    for (const [content, expected] of [
      ['６００５１９．ＳＨ 股价', '600519.SH'],
      ['600519.SH 股价', '600519.SH'],
      ['查一下报价', 'TSLA.US'],
    ] as const) {
      const requested: Array<string | undefined> = [];
      const marketData = fakeMarketData() as { getQuote: (symbol?: string) => Promise<unknown> };
      const { getQuote } = marketData;
      marketData.getQuote = async (symbol) => {
        requested.push(symbol);
        return getQuote(symbol);
      };
      const backend = new LocalFinanceAgentBackend({ marketData: marketData as never });
      await backend.send({ sessionId: 'fixture', content, context: { activeSymbol: 'TSLA.US' } });
      expect(requested).toEqual([expected]);
    }
  });

  it('locates selected evidence without looking up current prices or remembering it after clearing', async () => {
    const adapter = new LocalRuntimeAdapter({ backend: new LocalFinanceAgentBackend({ marketData: fakeMarketData() }) });
    const research = { runId: 'run-B', reportId: 'report-B', evidenceRunId: 'source-2', evidenceIndex: 1 };
    const ask = async (pinned: boolean) => {
      let answer = '';
      for await (const event of adapter.run({
        sessionId: 's1', runId: pinned ? 'a' : 'b', content: '这条证据里的价格来自哪里？',
        workspaceContext: pinned ? { activeSymbol: 'AAPL.US', research } : {},
      })) {
        expect(event.type).not.toBe('tool_started');
        if (event.type === 'message_completed') answer = event.payload.answer;
      }
      return answer;
    };
    const answer = await ask(true);
    for (const id of ['AAPL.US', 'report-B', 'run-B', 'source-2']) expect(answer).toContain(id);
    expect(await ask(false)).not.toContain('source-2');
  });

  it('distinguishes run and comparison references while keeping independent quote questions usable', async () => {
    const adapter = new LocalRuntimeAdapter({ backend: new LocalFinanceAgentBackend({ marketData: fakeMarketData() }) });
    const ask = async (content: string, research: { runId?: string; reportId?: string; previousReportId?: string }) => {
      let answer = '';
      for await (const event of adapter.run({
        sessionId: 's1', runId: content, content, locale: 'en-US', workspaceContext: { activeSymbol: 'AAPL.US', research },
      })) {
        if (event.type === 'message_completed') answer = event.payload.answer;
      }
      return answer;
    };
    expect(await ask('Which task?', { runId: 'run-4' })).toContain('Run run-4');
    const pair = { previousReportId: 'A', reportId: 'B' };
    expect(await ask('Which report?', pair)).toContain('Report A → B');
    expect(await ask('Quote NVDA.US', pair)).toContain('NVDA.US');
  });

  it('keeps implicit price and chart follow-ups on pinned history unless a live query is explicit', async () => {
    const adapter = new LocalRuntimeAdapter({ marketData: fakeMarketData() });
    const evidence = { reportId: 'B', evidenceRunId: 'source-2', evidenceIndex: 1 };
    const pair = { previousReportId: 'A', reportId: 'B' };
    const ask = async (content: string, research: typeof evidence | typeof pair | { runId: string } = evidence) => {
      const tools: string[] = [];
      let answer = '';
      for await (const event of adapter.run({
        sessionId: 's1', runId: content, content, workspaceContext: { activeSymbol: 'AAPL.US', research },
      })) {
        if (event.type === 'tool_started') tools.push(event.payload.toolCall.toolName);
        if (event.type === 'message_completed') answer = event.payload.answer;
      }
      return { tools, answer };
    };
    for (const content of ['当时股价是多少？', 'What was the price then?', '这个价格怎么来的？', '那天的分时走势呢？', '当时用的是实时行情吗？']) {
      const { tools, answer } = await ask(content);
      expect(tools).toEqual([]);
      expect(answer).toContain('source-2');
    }
    const comparison = await ask('这两次的走势有什么区别？', pair);
    expect(comparison.tools).toEqual([]);
    expect(comparison.answer).toContain('A → B');

    for (const content of ['现在股价是多少？', '查实时行情', 'Latest price for AAPL.US?', 'Quote NVDA.US']) {
      expect((await ask(content)).tools[0]).toBe('get_quote');
    }
    expect((await ask('当前走势如何？', pair)).tools).toEqual(['get_kline']);
    expect((await ask('股价是多少？', { runId: 'pending' })).tools[0]).toBe('get_quote');
    expect((await ask('你好')).answer).toContain('标的代码');
  });

  it('without workspace context the same message is unsupported', async () => {
    const backend = new LocalFinanceAgentBackend({ marketData: fakeMarketData() });
    const adapter = new LocalRuntimeAdapter({ backend });

    const answers: string[] = [];
    for await (const event of adapter.run({
      sessionId: 's2',
      runId: 'r2',
      content: '最近走势怎么样？',
    })) {
      if (event.type === 'message_delta') answers.push(event.payload.answer);
    }

    expect(answers.join('')).toContain('标的代码');
  });

  it('routes Chinese stock-price and quote phrases to get_quote with activeSymbol', async () => {
    const backend = new LocalFinanceAgentBackend({ marketData: fakeMarketData() });

    for (const content of ['现在股价是多少？', '查一下报价']) {
      const result = await backend.send({
        sessionId: 'quote-zh',
        content,
        context: { activeSymbol: 'AAPL.US' },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.error.message);
      expect(result.data.toolName).toBe('get_quote');
      expect(result.data.content).toContain('AAPL.US');
    }

    const explicit = await backend.send({
      sessionId: 'quote-zh-explicit',
      content: '查一下 NVDA.US 报价',
      context: { activeSymbol: 'AAPL.US' },
    });
    expect(explicit.ok).toBe(true);
    if (!explicit.ok) throw new Error(explicit.error.message);
    expect(explicit.data.toolName).toBe('get_quote');
    expect(explicit.data.content).toContain('NVDA.US');
  });

  it('keeps kline routing for 股价走势 and rejects quote phrases without symbol or context', async () => {
    const backend = new LocalFinanceAgentBackend({ marketData: fakeMarketData() });

    const klineRes = await backend.send({
      sessionId: 'kline-zh',
      content: '股价走势怎么样？',
      context: { activeSymbol: 'AAPL.US' },
    });
    expect(klineRes.ok).toBe(true);
    if (!klineRes.ok) throw new Error(klineRes.error.message);
    expect(klineRes.data.toolName).toBe('get_kline');

    const missingRes = await backend.send({
      sessionId: 'quote-zh-missing',
      content: '现在股价是多少？',
    });
    expect(missingRes.ok).toBe(true);
    if (!missingRes.ok) throw new Error(missingRes.error.message);
    expect(missingRes.data.toolName).toBeUndefined();
    expect(missingRes.data.content).toContain('标的代码');
  });
});
