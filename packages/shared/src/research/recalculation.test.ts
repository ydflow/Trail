import { describe, expect, test } from 'bun:test';
import { calculate, type Operand } from './recalculation.ts';
import { verifyLiteral } from './claim-verifier.ts';

const current: Operand = { field: '合同负债', symbol: '600519.SH', period: '2026-09-30',
  basis: 'balance', value: '680000', unit: '万元', currency: 'CNY', version: 'rev2' };
const base: Operand = { ...current, value: '100', unit: '亿元', period: '2025-09-30', version: 'rev1' };
const quote: Operand = { ...current, field: 'lastPrice', basis: 'spot', unit: '元', value: '128.50' };
const eps: Operand = { ...quote, field: 'epsTtm', basis: 'ttm', value: '5.14' };

describe('Independent calculation', () => {
  test('does not promote a numerical match to a causal or synonym claim', () => {
    const fact = { field: '合同负债', sources: [current], status: 'supported', operation: 'value' } as const;
    const input = { ...fact, sources: [current] };
    expect(verifyLiteral(input)).toBe('supported');
    expect(verifyLiteral({ ...input, causal: true })).toBe('insufficient_evidence');
    expect(verifyLiteral({ ...input, field: '预收款项' })).toBe('insufficient_evidence');
    expect(verifyLiteral({ ...input, sources: [] })).toBe('insufficient_evidence');
  });
  test('250 vs 25 blocks until recomputed, without changing the evidence', () => {
    expect(calculate('peTtm', [quote, eps], '250')).toMatchObject({ expected: '25.00', status: 'contradicted' });
    expect(calculate('peTtm', [quote, eps], '25')).toMatchObject({ denominator: '5.14', status: 'supported' });
    expect(calculate('peTtm', [quote, { ...eps, value: '0' }], '25').reason).toBe('zero');
  });
  test('normalizes 万元 and 亿元 before comparing, including cent precision', () => {
    expect(calculate('amount', [current], '68').status).toBe('supported');
    expect(calculate('amount', [current], '680000').status).toBe('contradicted');
    expect(calculate('change', [current, base], '-32')).toMatchObject({ status: 'supported', expected: '-32.00' });
    expect(calculate('amount', [{ ...current, unit: '元', value: '100499999.99' }]).expected).toBe('1.00');
    expect(calculate('amount', [{ ...current, unit: '元', value: '100500000.00' }]).expected).toBe('1.01');
  });
  test('refuses gaps, stale versions, wrong listing, period, currency, line item and zero divisor', () => {
    for (const patch of [{ currency: 'USD' }, { version: '' }, { symbol: '300750.SZ' }, { field: '预收款项' },
      { period: current.period }, { value: '0' }, { value: '1,00' }, { value: '' }, { unit: '股' }]) {
      expect(calculate('change', [current, { ...base, ...patch }], '-32').status).toBe('insufficient_evidence');
    }
    expect(calculate('change', [current], '-32').status).toBe('insufficient_evidence');
  });
  test('separates period-end, quarterly and cumulative flows', () => {
    for (const basis of ['quarter', 'ytd'] as const) {
      const flow = { ...current, basis };
      expect(calculate('change', [flow, base]).reason).toBe('basis');
      expect(calculate('change', [flow, { ...base, basis }]).status).toBe('supported');
      expect(calculate('change', [flow, { ...base, basis: basis === 'ytd' ? 'quarter' : 'ytd' }]).reason).toBe('basis');
    }
    expect(calculate('change', [{ ...current, basis: 'ytd' }, { ...base, basis: 'ytd', period: '2026-03-31' }]).reason).toBe('basis');
  });
});
