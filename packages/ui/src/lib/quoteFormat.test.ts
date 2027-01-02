import { describe, expect, it } from 'bun:test';
import { formatFixed } from './quoteFormat';

describe('formatFixed', () => {
  it('drops the sign once the value rounds to zero', () => {
    expect(formatFixed(-0.001, { signed: true })).toBe('0.00');
    expect(formatFixed(0.001, { signed: true })).toBe('0.00');
    expect(formatFixed(-0, { signed: true })).toBe('0.00');
  });

  it('drops a minus from an unsigned value that rounds to zero', () => {
    expect(formatFixed(-0.001)).toBe('0.00');
    expect(formatFixed(-0.004, { fractionDigits: 2 })).toBe('0.00');
  });

  it('keeps gains signed and losses negative', () => {
    expect(formatFixed(1.234, { signed: true })).toBe('+1.23');
    expect(formatFixed(-1.234, { signed: true })).toBe('-1.23');
    expect(formatFixed(0.005, { signed: true })).toBe('+0.01');
  });

  it('appends the percent sign after the sign rule', () => {
    expect(formatFixed(1.234, { signed: true, percent: true })).toBe('+1.23%');
    expect(formatFixed(-1.234, { signed: true, percent: true })).toBe('-1.23%');
    expect(formatFixed(-0.001, { signed: true, percent: true })).toBe('0.00%');
    expect(formatFixed(-0.001, { percent: true })).toBe('0.00%');
  });

  it('honours other precisions', () => {
    expect(formatFixed(0.0001, { fractionDigits: 4, signed: true })).toBe('+0.0001');
    expect(formatFixed(-0.00001, { fractionDigits: 4, signed: true })).toBe('0.0000');
  });

  it('prints the missing placeholder for a value that is not finite', () => {
    const modes = [
      undefined,
      { signed: true },
      { percent: true },
      { signed: true, percent: true },
      { fractionDigits: 0 },
      { fractionDigits: 4, signed: true, percent: true },
    ];
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const options of modes) {
        expect(formatFixed(value, options)).toBe('—');
      }
    }
  });

  it('keeps a real zero and the largest finite value as numbers', () => {
    const cases: Array<[number, Parameters<typeof formatFixed>[1], string]> = [
      [0, undefined, '0.00'],
      [0, { signed: true, percent: true }, '0.00%'],
      [-0, { percent: true }, '0.00%'],
      [-0.004, { signed: true, percent: true }, '0.00%'],
      [1, { signed: true, percent: true }, '+1.00%'],
      [-1, { signed: true, percent: true }, '-1.00%'],
      [Number.MIN_VALUE, { signed: true }, '0.00'],
    ];
    for (const [value, options, text] of cases) {
      expect(formatFixed(value, options)).toBe(text);
    }
    expect(formatFixed(Number.MAX_VALUE, { signed: true })).not.toBe('—');
  });
});
