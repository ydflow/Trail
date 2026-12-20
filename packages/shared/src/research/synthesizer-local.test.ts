import { describe, expect, it } from 'bun:test';
import type { ResearchSynthesisInput } from '@finagent/core';
import { parseCalcIndexResponse } from '../../../longbridge-tools/src/parser.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';

const synthesizer = new LocalResearchSynthesizer();

function input(overrides: Partial<ResearchSynthesisInput> = {}): ResearchSynthesisInput {
  return {
    symbol: 'NVDA.US',
    plannedCapabilities: ['market.quote', 'company.valuation', 'market.kline'],
    runs: [
      { capabilityId: 'market.quote', status: 'success' },
      { capabilityId: 'company.valuation', status: 'success' },
      { capabilityId: 'market.kline', status: 'success' },
    ],
    dataBundle: JSON.stringify({
      'market.quote': { change: 5 },
      'company.valuation': { pe: 25 },
      'market.kline': [{ close: 100 }, { close: 120 }],
    }),
    ...overrides,
  };
}

describe('LocalResearchSynthesizer', () => {
  it('localizes classic desktop runs without changing signals or English summaries', async () => {
    const data = input({ symbol: '600519.SH', dataBundle: JSON.stringify({
      'market.quote': { change: 1 }, 'market.kline': [{ close: 102 }, { close: 100 }],
    }) });
    const zh = await synthesizer.synthesize({ ...data, locale: 'zh-CN' });
    const en = await synthesizer.synthesize({ ...data, locale: 'en-US' });
    expect(zh.summary).toBe('600519.SH 正向信号 1 项，负向信号 1 项，无法判断 1 项。');
    expect(en.summary).toBe('600519.SH: 1 positive, 1 negative, 1 unavailable signals.');
    expect(zh.stance).toBe(en.stance);
    expect(zh.sections.map(s => s.verdict)).toEqual(en.sections.map(s => s.verdict));
    expect(zh.sections[1].summary).toContain('估值数据不足');
    expect(zh.bullCase).toEqual(['报价呈正向信号。']);
    expect(zh.bearCase).toEqual(['日线呈负向信号。']);
  });

  it('derives stance from the majority of available verdicts', async () => {
    const synthesis = await synthesizer.synthesize(input());
    expect(synthesis.stance).toBe('bullish');
    // 3/3 successes → 1.0 raw, clamped to the 0.8 ceiling.
    expect(synthesis.confidence).toBe(0.8);
  });

  it('clamps confidence to 0.2..0.8 and never invents values', async () => {
    // 1 success of 3 planned → 1/3 stays inside the clamp range.
    const partial = await synthesizer.synthesize(
      input({
        runs: [
          { capabilityId: 'market.quote', status: 'success' },
          { capabilityId: 'company.valuation', status: 'unavailable' },
          { capabilityId: 'market.kline', status: 'failed', error: 'boom' },
        ],
        dataBundle: JSON.stringify({ 'market.quote': { change: 5 } }),
      })
    );
    expect(partial.confidence).toBeCloseTo(1 / 3);
    expect(partial.sections[0].verdict).toBe('positive');
    expect(partial.sections[1].verdict).toBe('unavailable');
    expect(partial.sections[1].summary).toContain('Valuation data unavailable.');
    expect(partial.sections[2].verdict).toBe('unavailable');

    // 1 success of 10 planned → 0.1 raw, clamped up to the 0.2 floor.
    const tenPlanned = input({
      plannedCapabilities: Array.from({ length: 10 }, (_, i) => `market.cap${i}`),
      runs: [{ capabilityId: 'market.cap0', status: 'success' }],
      dataBundle: JSON.stringify({ 'market.cap0': { change: 5 } }),
    });
    const floored = await synthesizer.synthesize(tenPlanned);
    expect(floored.confidence).toBe(0.2);
  });

  it('treats non-positive P/E from real calc-index fixture as unavailable while preserving positive valuation thresholds', async () => {
    const fixtureText = await Bun.file(
      new URL('../../../longbridge-tools/src/testing/fixtures/calc-index.json', import.meta.url)
    ).text();

    const assertValuation = async (
      valuation: ReturnType<typeof parseCalcIndexResponse>,
      verdict: 'unavailable' | 'positive' | 'neutral' | 'negative',
      stance: 'bullish' | 'neutral' | 'bearish'
    ) => {
      const synthesis = await synthesizer.synthesize(
        input({
          plannedCapabilities: ['company.valuation'],
          runs: [{ capabilityId: 'company.valuation', status: 'success' }],
          dataBundle: JSON.stringify({
            'company.valuation': valuation,
          }),
        })
      );

      expect(synthesis.sections).toHaveLength(1);
      expect(synthesis.sections[0]?.key).toBe('company.valuation');
      expect(synthesis.sections[0]?.verdict).toBe(verdict);
      expect(synthesis.stance).toBe(stance);
    };

    const realValuation = parseCalcIndexResponse(fixtureText);
    expect(realValuation.pe).toBe(34.12);
    await assertValuation(realValuation, 'neutral', 'neutral');

    const [baseRow] = JSON.parse(fixtureText) as Array<Record<string, unknown>>;
    if (!baseRow) {
      throw new Error('Expected calc-index fixture row');
    }

    const cases = [
      { pe: '-5', verdict: 'unavailable', stance: 'neutral' },
      { pe: '0', verdict: 'unavailable', stance: 'neutral' },
      { pe: '12', verdict: 'positive', stance: 'bullish' },
      { pe: '45', verdict: 'negative', stance: 'bearish' },
    ] as const;

    for (const testCase of cases) {
      const valuation = parseCalcIndexResponse(JSON.stringify([{ ...baseRow, pe: testCase.pe }]));
      await assertValuation(valuation, testCase.verdict, testCase.stance);
    }
  });

  it('marks valuation unavailable when PE is missing', async () => {
    const synthesis = await synthesizer.synthesize(
      input({ dataBundle: JSON.stringify({ 'company.valuation': {} }) })
    );
    const valuation = synthesis.sections.find((s) => s.key === 'company.valuation');
    expect(valuation!.verdict).toBe('unavailable');
  });

  it('emits a section for every planned capability', async () => {
    const synthesis = await synthesizer.synthesize(input());
    expect(synthesis.sections.map((s) => s.key)).toEqual([
      'market.quote',
      'company.valuation',
      'market.kline',
    ]);
  });
});
