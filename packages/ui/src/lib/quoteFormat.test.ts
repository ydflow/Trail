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
});
