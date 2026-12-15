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
