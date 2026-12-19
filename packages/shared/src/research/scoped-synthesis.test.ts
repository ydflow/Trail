import { describe, expect, it } from 'bun:test';
import type { ResearchSynthesisInput } from '@finagent/core';
import { createCapabilityRegistry } from '../capabilities/index.ts';
import { resolveResearchPlan } from './request.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';

const symbol = '600519.SH';
const time = Date.parse('2026-11-02T08:15:00Z') / 1000;
const quote = { symbol, timestamp: time, lastPrice: 106, change: 2 };
const bars = [{ symbol, timestamp: time - 86400, close: 107 }, { symbol, timestamp: time, close: 106 }];
const market = { 'market.quote': quote, 'market.kline': bars };

async function answer(
  question: string, data: Record<string, unknown>, extras: Partial<ResearchSynthesisInput> = {},
) {
  const plan = resolveResearchPlan({
    version: 1, symbol, question, timeZone: 'Asia/Shanghai', mode: 'standard',
    allowedSources: ['market', 'company', 'research'], strategyId: 'comprehensive', model: 'local',
    permissions: { personalNotes: false, portfolio: false, externalModel: false },
    budget: { toolCalls: 16, modelCalls: 1 },
  }, createCapabilityRegistry([]), { provider: 'local', model: 'local-research-v1', config: 'test' }, Date.now());
  return new LocalResearchSynthesizer().synthesize({
    symbol, locale: 'zh-CN', plan, question, plannedCapabilities: plan.capabilityIds,
    runs: Object.keys(data).map(capabilityId => ({ capabilityId, status: 'success', summary: 'DO_NOT_ECHO' })),
    dataBundle: JSON.stringify(data), ...extras,
  });
}

describe('local evidence summaries for versioned research', () => {
  const provenance = { provider: 'route', providerId: 'tushare', fetchedAt: time * 1000 + 1000, stale: false };
  const runs = ['market.quote', 'market.capitalFlow', 'company.profile'].map(capabilityId =>
    ({ capabilityId, status: 'success' as const, provenance }));
  const data = {
    'market.quote': { ...quote, volume: 123400 },
    'market.capitalFlow': { symbol, timestamp: time - 86400, netAmount: -3500.25 },
    'company.profile': { symbol, exchange: 'SSE', listDate: '2001-08-27', industry: '![x](DO_NOT_ECHO)' },
  };

  it('answers the requested close, shares and independently dated net flow in both languages', async () => {
    const result = await answer('最近收盘价、成交量、资金净额和公司概况', data, { runs });
    expect(result.summary).toMatch(/收盘价.*¥106\.00.*成交量 123,400 股.*资金净额 -3,500\.25 元.*2026-11-01/);
    expect(result.summary).toMatch(/上交所.*2001-08-27/);
    expect(result.summary).not.toContain('DO_NOT_ECHO');
    const en = await answer('Closing price, volume and net flow', data, { runs, locale: 'en-US' });
    expect(en.summary).toMatch(/Close.*Volume 123,400 shares.*Net flow -3,500\.25 CNY/);
    const zero = await answer('资金净额和成交量', {
      'market.quote': { ...quote, volume: 0 }, 'market.capitalFlow': { symbol, timestamp: time, netAmount: 0 },
    }, { runs });
    expect(zero.summary).toMatch(/资金净额 0\.00 元.*成交量 0 股/);
  });

  it('does not relabel another provider, a missing value or an unverified session as a daily observation', async () => {
    for (const patch of [{ symbol: '000001.SZ' }, { volume: -1, netAmount: null }, { timestampUnverified: true },
      { timestamp: time + 86400 }, { symbol: undefined }]) {
      const input = Object.fromEntries(Object.entries(data).map(([id, item]) => [id, { ...item, ...patch }]));
      const result = await answer('成交量和资金净额', input, { runs });
      expect(result.summary).not.toMatch(/123,400|3,500|成交量 0 股|资金净额 0/);
    }
    const fallback = await answer('成交量和资金净额', data);
    expect(fallback.summary).not.toMatch(/123,400|3,500/);
  });

  it('prioritizes the requested facts, reports local times, and never echoes the question as Markdown', async () => {
    const price = await answer('股价和日线趋势如何？![x](DO_NOT_ECHO)', market);
    expect(price.summary).toMatch(/报价.*¥106\.00.*16:15.*日线.*¥107\.00.*¥106\.00/);
    expect(price.sections.slice(0, 2).map(s => s.verdict)).toEqual(['positive', 'negative']);
    expect(JSON.stringify(price)).not.toContain('DO_NOT_ECHO');
    expect(price.bullCase).toEqual([]);
    const trend = await answer('日线趋势和报价如何？', market);
    expect(trend.summary).toMatch(/日线.*报价/);
    expect(trend.summary).not.toEqual(price.summary);
  });

  it('calls out an excluded quote without falling back to a later price', async () => {
    const result = await answer('报价和日线趋势如何？', { ...market, 'market.quote': { ...quote, lastPrice: 9001 } }, {
      runs: [
        { capabilityId: 'market.quote', status: 'unavailable', error: 'AS_OF_FUTURE' },
        { capabilityId: 'market.kline', status: 'success' },
      ],
    });
    expect(result.summary).toMatch(/报价.*截止.*日线/);
    expect(result.sections[0].verdict).toBe('unavailable');
    expect(JSON.stringify(result)).not.toContain('9001');
  });

  it('distinguishes missing signals and unchanged closes', async () => {
    const result = await answer('报价和日线趋势如何？', {
      'market.quote': { symbol, lastPrice: 106 }, 'market.kline': [bars[0]],
    });
    expect(result.sections.slice(0, 2).map(s => s.verdict)).toEqual(['unavailable', 'unavailable']);
    expect(result.summary).toMatch(/时间.*不足/);
    const flat = await answer('日线趋势如何？', { 'market.kline': [bars[0], { ...bars[1], close: 107 }] });
    expect(flat.sections[0].verdict).toBe('neutral');
  });

  it('does not treat zero or negative P/E as cheap or an absent statement as a neutral signal', async () => {
    const result = await answer('估值和财报如何？', { 'company.valuation': { symbol, pe: -8 }, 'company.financials': { symbol } });
    expect(result.summary).toMatch(/市盈率.*财报/);
    expect(result.sections.slice(0, 2).map(s => s.verdict)).toEqual(['unavailable', 'unavailable']);
    const valid = await answer('估值如何？', { 'company.valuation': { symbol, pe: 15, pb: 1.84 } });
    expect(valid.summary).toContain('15');
    expect(valid.summary).toContain('1.84');
    expect(valid.summary).not.toContain('低估');
  });

  it('reports evidence gaps for unsupported causal claims without inventing financial conclusions', async () => {
    const result = await answer('合同负债下降能说明需求走弱吗？', { 'company.financials': { symbol, statements: {
      IS: { indicators: [{ accounts: [{ field: 'Revenue', values: [{ value: 999 }] }] }] },
    } } });
    expect(result.summary).toContain('因果');
    expect(result.summary).not.toMatch(/需求走弱|999/);
    expect(result.confidence).toBe(0);
  });

  it('never promotes a failed call, mismatched listing or arbitrary provider text', async () => {
    const failed = await answer('报价如何？', market, {
      runs: [{ capabilityId: 'market.quote', status: 'failed', error: 'DO_NOT_ECHO' }],
    });
    expect(failed.summary).toContain('失败');
    expect(JSON.stringify(failed)).not.toMatch(/DO_NOT_ECHO|106/);
    const mismatch = await answer('报价如何？', { 'market.quote': { ...quote, symbol: '300750.SZ' } });
    expect(mismatch.sections[0].verdict).toBe('unavailable');
    expect(mismatch.summary).not.toContain('106');
    const unrelated = await answer('董秘的邮箱是什么？', market);
    expect(unrelated.summary).toContain('未识别');
  });

  it('supports English requests using the actual listing currency', async () => {
    const result = await answer('What was the price?', market, { locale: 'en-US' });
    expect(result.summary).toMatch(/Quote.*¥106\.00/);
    expect(result.summary).not.toMatch(/[\u4e00-\u9fff]/);
  });
});
