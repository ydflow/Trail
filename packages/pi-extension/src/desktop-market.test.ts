import { expect, test } from 'bun:test';
import { isPublicMarketTool } from '@finagent/shared/capabilities';
import { registerTools, tools } from './index.ts';

test('only forwards the active call id for supported public A-share tools', async () => {
  const original = process.env.FINAGENT_MARKET_RPC;
  const registered = new Map<string, typeof tools[number]>();
  try {
    process.env.FINAGENT_MARKET_RPC = '1';
    registerTools({ registerTool: tool => registered.set(tool.name, tool) });
  } finally {
    if (original === undefined) delete process.env.FINAGENT_MARKET_RPC;
    else process.env.FINAGENT_MARKET_RPC = original;
  }
  const signal = new AbortController().signal;
  const data = { content: [{ type: 'text', text: 'Tushare Pro · test' }] };
  const requests: string[][] = [];
  const ui = { input: async (title: string, id: string) => {
    requests.push([title, id]);
    return JSON.stringify(data);
  } };
  const args = { symbol: '600519.SH' };
  const supported = ['get_quote', 'get_kline', 'get_company_profile', 'get_valuation', 'get_financials', 'get_capital_flow'];
  for (const name of supported) {
    const result = await registered.get(name)!.execute(name + '-id', args, signal, undefined, { ui });
    expect(result).toEqual(data);
  }
  expect(requests).toEqual(supported.map(name => ['trail:public-market:v1', name + '-id']));
  expect(isPublicMarketTool('get_positions', args)).toBe(false);
  expect(isPublicMarketTool('get_quote', { symbol: 'NVDA.US' })).toBe(false);
  expect(isPublicMarketTool('get_quote', { symbol: '600519.SZ' })).toBe(false);
  await expect(registered.get('get_quote')!.execute('cancel', args, signal, undefined, {
    ui: { input: async () => undefined },
  })).rejects.toThrow('unavailable');
});
