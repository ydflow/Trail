import { describe, expect, it } from 'bun:test';
import { reconcileFinancialFacts } from './reconciliation';

const base = { period: '2025Q4', currency: 'USD', unit: 'USD', adjustment: 'reported' };

describe('reconcileFinancialFacts', () => {
  it('detects material conflict without averaging', () => {
    const r = reconcileFinancialFacts(
      [{ ...base, provider: 'a', value: 100 }, { ...base, provider: 'b', value: 120 }],
      { version: '1', relativeTolerance: 0.03 }
    );
    expect(r.state).toBe('material-conflict');
    expect(r.selected?.value).toBe(100);
  });

  it('rejects mismatched semantics', () => {
    expect(
      reconcileFinancialFacts(
        [{ ...base, provider: 'a', value: 1 }, { ...base, provider: 'b', value: 1, period: '2024Q4' }],
        { version: '1' }
      ).state
    ).toBe('incomparable');
  });

  it('accepts tolerance', () => {
    expect(
      reconcileFinancialFacts(
        [{ ...base, provider: 'a', value: 100 }, { ...base, provider: 'b', value: 101 }],
        { version: '1', absoluteTolerance: 2 }
      ).state
    ).toBe('within-tolerance');
  });

  it('uses explicit provider priority without averaging', () => {
    const r = reconcileFinancialFacts(
      [{ ...base, provider: 'fallback', value: 100 }, { ...base, provider: 'primary', value: 130 }],
      { version: '1', providerPriority: ['primary', 'fallback'], relativeTolerance: 0.03 }
    );
    expect(r.state).toBe('material-conflict');
    expect(r.selected?.provider).toBe('primary');
    expect(r.selected?.value).toBe(130);
    expect(r.candidates.map((candidate) => candidate.value)).toEqual([100, 130]);
  });

  for (const value of [100, 130]) {
    it(`marks different instruments as incomparable (second value ${value})`, () => {
      const candidates = [
        { ...base, provider: 'a', instrument: 'XNAS:AAPL', value: 100 },
        { ...base, provider: 'b', instrument: 'XNAS:MSFT', value },
      ];
      const r = reconcileFinancialFacts(candidates, { version: '1', providerPriority: ['b'] });
      expect(r.state).toBe('incomparable');
      expect(r.selected).toBeUndefined();
      expect(r.candidates).toEqual(candidates);
      expect(r.sourceCount).toBe(2);
    });
  }

  it('detects different instruments when the first candidate omits one', () => {
    const r = reconcileFinancialFacts(
      [
        { ...base, provider: 'a', value: 100 },
        { ...base, provider: 'b', instrument: 'XNAS:AAPL', value: 100 },
        { ...base, provider: 'c', instrument: 'XNAS:MSFT', value: 100 },
      ],
      { version: '1' }
    );
    expect(r.state).toBe('incomparable');
    expect(r.selected).toBeUndefined();
  });

  it('still applies tolerance to the same instrument', () => {
    expect(
      reconcileFinancialFacts(
        [
          { ...base, provider: 'a', instrument: 'XNAS:AAPL', value: 100 },
          { ...base, provider: 'b', instrument: 'XNAS:AAPL', value: 101 },
        ],
        { version: '1', absoluteTolerance: 2 }
      ).state
    ).toBe('within-tolerance');
  });

  it('still compares when only one side omits the instrument', () => {
    expect(
      reconcileFinancialFacts(
        [
          { ...base, provider: 'a', instrument: 'XNAS:AAPL', value: 100 },
          { ...base, provider: 'b', value: 100 },
        ],
        { version: '1' }
      ).state
    ).toBe('agreement');
  });
});
