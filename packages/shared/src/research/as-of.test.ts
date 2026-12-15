import { describe, expect, it } from 'bun:test';
import type { CapabilityProvenance } from '@finagent/core';
import {
  parseCalcIndexResponse, parseIntradayResponse, parseKlineResponse, parseNewsResponse, parseQuoteResponse,
} from '@finagent/longbridge-tools';
import type { RunOutcome } from '../capabilities/executor.ts';
import { limitToAsOf } from './as-of.ts';

const symbol = '600519.SH';
const at = Date.parse('2026-11-02T08:15:00Z');
const timestamp = at / 1000;
const fetchedAt = at + 86_400_000;
const quote = parseQuoteResponse(JSON.stringify({ symbol, timestamp, last_price: 120, prev_close: 110 }));
const bar = { symbol, timestamp, adjustment: 'none', open: 110, high: 122, low: 109, close: 120, volume: 50 };

function outcome(capabilityId: string, data: unknown, attrs: Partial<CapabilityProvenance> = {}): RunOutcome {
  const provenance = { provider: 'longbridge', fetchedAt, stale: false, ...attrs };
  return {
    record: { id: 'call-1', capabilityId, startedAt: fetchedAt, finishedAt: fetchedAt, durationMs: 0,
      status: 'success', provenance },
    result: { data, summary: 'FUTURE', provenance, evidence: { rawValues: { price: 'FUTURE' } } },
  };
}

function reject(input: RunOutcome, error: string) {
  const result = limitToAsOf(input, at, symbol);
  expect(result.record).toMatchObject({ id: 'call-1', status: 'unavailable', error });
  expect(result.result).toBeUndefined();
  expect(result.record.provenance).toBeUndefined();
}

describe('strict as-of projection before research storage and synthesis', () => {
  it('uses inclusive market seconds, never retrieval time, and keeps only the visible price', () => {
    const input = outcome('market.quote', { ...quote, extra: 'FUTURE' }, { marketTime: at });
    expect(limitToAsOf(input, at - 1, symbol).record.error).toBe('AS_OF_FUTURE');
    const accepted = limitToAsOf(input, at, symbol);
    expect(accepted.result?.data).toMatchObject({ lastPrice: 120, change: 10 });
    expect(accepted.record.provenance).toMatchObject({ fetchedAt, marketTime: at });
    expect(accepted.result?.summary).toContain('¥120.00');
    expect(JSON.stringify(accepted)).not.toContain('FUTURE');
  });

  it('refuses missing or contradictory quote times and fabricated fallback dates', () => {
    reject(outcome('market.quote', { ...quote, timestamp: 0 }, { marketTime: at }), 'AS_OF_UNKNOWN_TIME');
    reject(outcome('market.quote', quote, { marketTime: at + 1 }), 'AS_OF_FUTURE');
    reject(outcome('market.quote', quote, { provider: 'massive' }), 'AS_OF_UNSUPPORTED');
    reject(outcome('market.quote', quote, { providerId: 'demo' }), 'AS_OF_UNSUPPORTED');
    reject(outcome('market.quote', quote, { stale: true }), 'AS_OF_UNVERIFIED');
  });

  it('does not reinterpret calendar digits, unzoned times or rounded seconds as precise CLI instants', () => {
    for (const raw of [
      '2026.11.02', '2026 年 11 月 2 日', '2026-11-02', '20261102', 20261102,
      '2026-10-31 12:36:35', '2026-10-31T14:30:00', '2026-02-29T08:15:00Z', '2026-11-02T08:15:00.900Z',
    ]) {
      const price = parseQuoteResponse(JSON.stringify({ symbol, timestamp: raw, last_price: 120, prev_close: 110 }));
      expect(price.lastPrice).toBe(120);
      reject(outcome('market.quote', price), 'AS_OF_UNKNOWN_TIME');
      const ticks = parseIntradayResponse(JSON.stringify([{ symbol, time: raw, price: 120, volume: 100 }]));
      reject(outcome('market.intraday', ticks), 'AS_OF_UNKNOWN_TIME');
      const daily = parseKlineResponse(JSON.stringify([{ ...bar, timestamp: raw }]));
      reject(outcome('market.kline', daily), 'AS_OF_UNKNOWN_TIME');
    }
  });

  it('accepts explicit offsets and seconds, removing unverified rows even on cache replay', () => {
    for (const raw of [String(timestamp), '2026-11-02T08:15:00Z', '2026-11-02T16:15+08:00']) {
      const rows = parseIntradayResponse(JSON.stringify([
        { symbol, time: '2026.11.02', price: 9001, volume: 100 },
        { symbol, time: raw, price: 120, volume: 100 },
      ]));
      const cached = JSON.parse(JSON.stringify(outcome('market.intraday', rows)));
      expect(limitToAsOf(cached, at, symbol).result?.data).toEqual([{ symbol, timestamp, price: 120, volume: 100 }]);
      expect(limitToAsOf(cached, at - 1, symbol).record.error).toBe('AS_OF_FUTURE');
    }
  });

  it('rejects undated valuation and synthetic news times while admitting a dated Tushare close', () => {
    const pe = parseCalcIndexResponse(JSON.stringify({ symbol, pe: 17, timestamp: '2026.11.02' }));
    reject(outcome('company.valuation', pe), 'AS_OF_UNKNOWN_TIME');
    reject(outcome('company.valuation', { ...pe, timestamp: 20261102 }), 'AS_OF_UNKNOWN_TIME');
    const dated = { ...pe, source: 'tushare', timestamp: timestamp - 4500 };
    const close = outcome('company.valuation', dated, { provider: 'tushare' });
    expect(limitToAsOf(close, at, symbol).result?.data).toMatchObject({ pe: 17 });
    expect(limitToAsOf(close, at - 4500_001, symbol).record.error).toBe('AS_OF_FUTURE');
    const news = parseNewsResponse(JSON.stringify([{ id: 1, title: 'no date' }]));
    reject(outcome('research.news', news), 'AS_OF_UNSUPPORTED');
  });

  it('never derives disclosure from the fiscal period, dividend date or generated news time', () => {
    reject(outcome('company.dividends', [{ exDate: timestamp }]), 'AS_OF_UNSUPPORTED');
    reject(outcome('research.news', [{ timestamp, title: 'FUTURE' }]), 'AS_OF_UNSUPPORTED');
    reject(outcome('company.valuation', { symbol, pe: 18 }), 'AS_OF_UNKNOWN_TIME');
    reject(outcome('company.profile', { symbol, listDate: '2001-08-27' }), 'AS_OF_UNSUPPORTED');
  });

  it('rejects other listings and conflicting identifiers, including a mixed bar series', () => {
    reject(outcome('market.quote', { ...quote, symbol: '300750.SZ' }), 'AS_OF_SYMBOL_MISMATCH');
    reject(outcome('market.quote', quote, { instrumentId: 'XSHE:300750' }), 'AS_OF_SYMBOL_MISMATCH');
    reject(outcome('market.kline', [bar, { ...bar, symbol: '300750.SZ' }]), 'AS_OF_SYMBOL_MISMATCH');
  });

  it('rebuilds a sorted daily history and summary without mutating cached bars or retaining metadata', () => {
    const data = parseKlineResponse(JSON.stringify([
      { ...bar, timestamp: timestamp + 86_400, close: 9999 }, bar, { ...bar, timestamp: timestamp - 86_400 },
    ]));
    const input = outcome('market.kline', data, { marketTime: at + 86_400_000, providerName: 'FUTURE' });
    const before = structuredClone(input);
    const accepted = limitToAsOf(input, at, symbol);
    expect(input).toEqual(before);
    expect(accepted.result?.data).toMatchObject([{ timestamp: timestamp - 86_400 }, { timestamp }]);
    expect(accepted.record.provenance?.marketTime).toBe(at);
    expect(accepted.record.provenance).toEqual(accepted.result?.provenance);
    expect(accepted.result?.summary).toMatch(/2 .*1 .*2026-11-02T08:15:00/);
    expect(JSON.stringify(accepted)).not.toMatch(/FUTURE|9999/);
    expect(limitToAsOf(input, fetchedAt, symbol).result?.data).toHaveLength(3);
  });

  it('requires unadjusted prices and does not use same-day closes before trading ends', () => {
    for (const adjustment of [undefined, 'forward', 'backward']) {
      const data = parseKlineResponse(JSON.stringify([{ ...bar, adjustment }]));
      reject(outcome('market.kline', data), 'AS_OF_UNVERIFIED');
    }
    const opening = Date.parse('2026-11-02T01:30:00Z');
    const input = outcome('market.kline', [{ ...bar, timestamp: opening / 1000 }]);
    expect(limitToAsOf(input, opening, symbol).record.error).toBe('AS_OF_FUTURE');
    const raw = { ...bar, adjustment: undefined, source: 'tushare', timestamp: timestamp - 4500 };
    expect(limitToAsOf(outcome('market.kline', [raw], { provider: 'tushare' }), at, symbol).result?.data)
      .toHaveLength(1);
  });

  const date = Date.parse('2026-11-02T00:00:00Z') / 1000;
  const fiscal = { period: 'Q3 2026', year: 2026, fpEnd: Date.UTC(2026, 8, 30) / 1000, value: 25 };
  function financials(values: unknown[], provider = 'tushare') {
    return outcome('company.financials', {
      symbol, source: provider, report: 'qf', statements: { IS: { indicators: [{
        title: '利润表', currency: 'CNY', periods: ['FUTURE'],
        accounts: [{ field: 'Revenue', name: '收入', industryRanking: 'FUTURE', values }],
      }] } },
    }, { provider });
  }

  it('treats Tushare date-only disclosures as available after the Shanghai calendar day', () => {
    const input = financials([{ ...fiscal, announcedAt: date }]);
    const nextMidnight = Date.parse('2026-11-03T00:00:00+08:00');
    expect(limitToAsOf(input, nextMidnight - 1, symbol).record.error).toBe('AS_OF_FUTURE');
    expect(limitToAsOf(input, nextMidnight, symbol).record.status).toBe('success');
    reject(financials([fiscal]), 'AS_OF_UNKNOWN_TIME');
  });

  it('retains only disclosed financial cells and strips unverified prior-period derivations', () => {
    const input = financials([
      { ...fiscal, announcedAt: date - 86_400, yoy: 'FUTURE', ratio: 'FUTURE' },
      { ...fiscal, announcedAt: date, value: 9999 }, { ...fiscal, value: 7777 },
    ]);
    const accepted = limitToAsOf(input, at, symbol);
    expect(accepted.result?.data).toMatchObject({ statements: { IS: { indicators: [
      { accounts: [{ field: 'Revenue', values: [{ value: 25 }] }] },
    ] } } });
    expect(accepted.result?.summary).toMatch(/1 .*2 .*2026-11-01/);
    expect(JSON.stringify(accepted)).not.toMatch(/FUTURE|9999|7777/);
  });

  it('uses an exact supplied financial disclosure timestamp without rounding it to a fiscal date', () => {
    const input = financials([{ ...fiscal, announcedAt: timestamp }], 'test');
    expect(limitToAsOf(input, at - 1, symbol).record.error).toBe('AS_OF_FUTURE');
    expect(limitToAsOf(input, at, symbol).record.status).toBe('success');
  });

  it('preserves failed calls instead of claiming an as-of exclusion', () => {
    const input: RunOutcome = { record: { ...outcome('market.quote', quote).record, status: 'failed', error: 'timeout' } };
    expect(limitToAsOf(input, at, symbol)).toEqual(input);
  });
});
