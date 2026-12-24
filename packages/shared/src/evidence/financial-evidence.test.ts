import { describe, expect, it } from 'bun:test';
import type { ToolCall } from '@finagent/core';
import {
  buildFinancialEvidence,
  computeEnvelopeId,
  financialEvidenceToJson,
  isFinancialEvidenceEnvelope,
} from './financial-evidence.ts';

function call(overrides: Partial<ToolCall> = {}): ToolCall {
  return {
    id: 'call-1',
    toolName: 'get_quote',
    args: { symbol: 'aapl.us', apiKey: 'canary-secret' },
    startedAt: 100,
    completedAt: 120,
    status: 'success',
    result: {
      data: { symbol: 'AAPL.US', lastPrice: 210.5, currency: 'USD', timestamp: 110 },
      provenance: { providerId: 'longbridge', fetchedAt: 120, marketTime: 110, stale: false },
      evidence: {
        rawValues: { lastPrice: '210.50' },
        units: { lastPrice: 'price' },
        currencies: { lastPrice: 'USD' },
      },
    },
    ...overrides,
  };
}

describe('buildFinancialEvidence', () => {
  it('creates stable quote evidence with provider, instrument and value lineage', () => {
    const input = { sessionId: 'session-1', runId: 'run-1', toolCalls: [call()] };
    const first = buildFinancialEvidence(input)[0];
    const second = buildFinancialEvidence(input)[0];
    expect(first.id).toBe(second.id);
    expect(first).toMatchObject({
      schemaVersion: 'financial-evidence/v1',
      normalizationVersion: 'trail-normalization/v1',
      provider: 'longbridge',
      instrumentId: 'AAPL.US',
      capabilityId: 'market.quote',
      asOf: 110,
      stale: false,
    });
    expect(first.values.find((value) => value.metric === 'lastPrice')).toMatchObject({
      originalValue: '210.50',
      normalizedValue: 210.5,
      unit: 'price',
      currency: 'USD',
    });
    expect(first.lineage.at(-1)?.version).toBe('trail-normalization/v1');
  });

  it('keeps 6-digit A-share symbol arguments as the instrument id', () => {
    const records = buildFinancialEvidence({
      sessionId: 'session-1',
      runId: 'run-1',
      toolCalls: [call({ args: { symbol: '600519.SH' } })],
    });
    expect(records[0].instrumentId).toBe('600519.SH');
  });

  it('supports fundamental and historical results', () => {
    const records = buildFinancialEvidence({
      sessionId: 's',
      runId: 'r',
      toolCalls: [
        call({ id: 'fund', toolName: 'get_financials', result: { data: { revenue: 12 } } }),
        call({ id: 'history', toolName: 'get_kline', result: { data: [{ close: 9, timestamp: 10 }] } }),
      ],
    });
    expect(records.map((record) => record.kind)).toEqual(['fundamental', 'historical']);
  });

  describe('quote asOf', () => {
    const fetchedAt = 1_700_000_123_000;
    const quoteEvidence = (data: Record<string, unknown>, marketTime?: number) =>
      buildFinancialEvidence({
        sessionId: 's',
        runId: 'r',
        toolCalls: [call({
          result: {
            data: { symbol: 'AAPL.US', lastPrice: 210.5, ...data },
            provenance: { providerId: 'longbridge', fetchedAt, ...(marketTime === undefined ? {} : { marketTime }) },
          },
        })],
      })[0];

    it('keeps a valid explicit marketTime', () => {
      expect(quoteEvidence({ timestamp: 1_600_000_000 }, 1_700_000_000_000).asOf).toBe(1_700_000_000_000);
      expect(quoteEvidence({ timestamp: 1_600_000_000, timestampUnverified: true }, 1_700_000_000_000).asOf)
        .toBe(1_700_000_000_000);
    });

    it('converts the quote timestamp from seconds when marketTime is missing or invalid', () => {
      expect(quoteEvidence({ timestamp: 1_700_000_000 }).asOf).toBe(1_700_000_000_000);
      expect(quoteEvidence({ timestamp: 1_700_000_000 }, 0).asOf).toBe(1_700_000_000_000);
      expect(quoteEvidence({ timestamp: 1_700_000_000 }, Number.NaN).asOf).toBe(1_700_000_000_000);
    });

    it('does not convert a fallback that is already in milliseconds', () => {
      expect(quoteEvidence({ timestamp: 1_700_000_000_000 }).asOf).toBe(1_700_000_000_000);
    });

    it('omits asOf when the fallback is unverified, and keeps retrievedAt', () => {
      const record = quoteEvidence({ timestamp: 1_700_000_000, timestampUnverified: true });
      expect(record).not.toHaveProperty('asOf');
      expect(record.retrievedAt).toBe(fetchedAt);
    });

    it.each([undefined, null, 0, -1_700_000_000, Number.NaN, Number.POSITIVE_INFINITY, 20_231_114, 1.7e18, '1700000000'])(
      'omits asOf when the fallback is %p',
      (timestamp) => {
        const record = quoteEvidence({ timestamp });
        expect(record).not.toHaveProperty('asOf');
        expect(record.retrievedAt).toBe(fetchedAt);
      },
    );

    it('leaves the time of other tools as it is', () => {
      const [record] = buildFinancialEvidence({
        sessionId: 's',
        runId: 'r',
        toolCalls: [call({ toolName: 'get_kline', result: { data: [{ close: 9, timestamp: 1_700_000_000 }] } })],
      });
      expect(record.asOf).toBe(1_700_000_000);
    });
  });

  it('removes secret-shaped query and result fields before persistence', () => {
    const [record] = buildFinancialEvidence({
      sessionId: 's',
      runId: 'r',
      toolCalls: [call({ result: { data: { lastPrice: 1, authorization: 'canary-secret' } } })],
    });
    expect(JSON.stringify(record)).not.toContain('canary-secret');
    expect(record.query).toEqual({ symbol: 'aapl.us' });
  });

  it('exports machine-readable evidence for claim verification without secrets', () => {
    const evidence = buildFinancialEvidence({ sessionId: 's', runId: 'r', toolCalls: [call()] });
    expect(isFinancialEvidenceEnvelope(evidence[0])).toBe(true);
    const exported = financialEvidenceToJson(evidence);
    expect(JSON.parse(exported).schemaVersion).toBe('financial-evidence/v1');
    expect(exported).not.toContain('canary-secret');
  });

  it('matches computeEnvelopeId so citations can be issued before settle', () => {
    const [record] = buildFinancialEvidence({ sessionId: 's', runId: 'r', toolCalls: [call()] });
    expect(record.id).toBe(computeEnvelopeId('r', record.toolCallId, record.resultHash));
    expect(record.id.startsWith('fe_')).toBe(true);
    expect(computeEnvelopeId('r', 'call-1', record.resultHash)).toBe(computeEnvelopeId('r', 'call-1', record.resultHash));
  });
});
