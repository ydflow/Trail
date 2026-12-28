import { describe, it, expect } from 'bun:test';
import {
  formatCompactNumber,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatMarketTime,
  formatNumber,
  formatPercent,
  formatPercentRatio,
  formatRelativeTime,
  formatSignedCurrency,
  i18nSetCurrentLocale,
} from './format.ts';

// Deterministic context for relative-time assertions.
const NOW = new Date('2026-08-18T12:00:00Z').getTime();

describe('formatters (spec §52–59)', () => {
  it('currency: ICC outputs per locale and never hardcodes $', () => {
    expect(formatCurrency(1234.56, 'USD', 'en-US')).toContain('1,234.56');
    expect(formatCurrency(1234.56, 'USD', 'zh-CN')).toContain('US$');
    expect(formatCurrency(1234.56, 'HKD', 'zh-CN')).toContain('HK$');
    expect(formatCurrency(1234.56, 'CNY', 'zh-CN')).toContain('¥');
    expect(formatCurrency(undefined, 'USD', 'en-US')).toBe('—');
    // Unknown currency falls back to number + ISO code.
    expect(formatCurrency(12.5, 'XYZ', 'en-US')).toContain('XYZ');
  });

  it('signed currency keeps + sign', () => {
    expect(formatSignedCurrency(12.34, 'USD', 'en-US').startsWith('+')).toBe(true);
    expect(formatSignedCurrency(-3, 'USD', 'en-US').startsWith('-')).toBe(true);
  });

  it('percent: value IS ×100 (repo convention), ratio version takes 0..1 (no 100x bug, §56)', () => {
    expect(formatPercent(23.5, 'en-US')).toBe('+23.5%');
    expect(formatPercent(-5, 'en-US')).toBe('-5%');
    expect(formatPercentRatio(0.235, 'en-US')).toBe('23.5%');
    // The 100x bug: feeding a ×100 value into the ratio helper doubles it.
    expect(formatPercentRatio(0.5, 'en-US')).toBe('50%');
  });

  it('renders zero without a sign, including negative zero', () => {
    expect(formatNumber(-0, 'en-US')).toBe('0');
    expect(formatNumber(-0.001, 'en-US')).toBe('0');
    expect(formatPercent(-0, 'en-US')).toBe('0%');
    expect(formatPercent(0, 'en-US')).toBe('0%');
    expect(formatPercent(-0.004, 'en-US')).toBe('0%');
    expect(formatPercentRatio(-0, 'en-US')).toBe('0%');
    expect(formatCurrency(-0, 'USD', 'en-US')).toBe('$0.00');
    expect(formatSignedCurrency(-0, 'USD', 'en-US')).toBe('$0.00');
  });

  it('adds the percent sign only when the rounded value is nonzero', () => {
    expect(formatPercent(0.004, 'en-US')).toBe('0%');
    expect(formatPercent(-0.004, 'en-US')).toBe('0%');
    expect(formatPercent(0.005, 'en-US')).toBe('+0.01%');
    expect(formatPercent(-0.005, 'en-US')).toBe('-0.01%');
    expect(formatPercent(23.5, 'en-US')).toBe('+23.5%');
    expect(formatPercent(-5, 'en-US')).toBe('-5%');
    expect(formatSignedCurrency(-3, 'USD', 'en-US')).toBe('-$3.00');
    expect(formatSignedCurrency(3, 'USD', 'en-US')).toBe('+$3.00');
  });

  it('compact numbers are locale-aware (en 1.2B / zh 亿)', () => {
    const en = formatCompactNumber(1_200_000_000, 'en-US');
    expect(en).toMatch(/1\.2\s*B/);
    const zh = formatCompactNumber(1_200_000_000, 'zh-CN');
    expect(zh).toContain('亿');
  });

  it('grouped numbers localize separators', () => {
    expect(formatNumber(1234567.5, 'en-US')).toContain('1,234,567.5');
  });

  it('date formats per locale', () => {
    expect(formatDate(new Date('2026-08-18T00:00:00Z').getTime(), 'en-US')).toContain('2026');
    expect(formatDate(new Date('2026-08-18T00:00:00Z').getTime(), 'zh-CN')).toContain('2026');
    expect(formatDate(new Date('2026-08-18T00:00:00Z').getTime(), 'zh-CN')).toContain('月');
    expect(formatDateTime(new Date('2026-08-18T08:30:00Z').getTime(), 'en-US')).toContain('2026');
  });

  describe.each([formatDate, formatDateTime, formatMarketTime])('%p', (formatTimestamp) => {
    it('returns an em dash for invalid timestamps', () => {
      for (const timestamp of [undefined, NaN, Infinity, 0, -1, 8_640_000_000_000_001]) {
        expect(formatTimestamp(timestamp, 'en-US')).toBe('—');
      }
    });

    it('formats the largest valid timestamp', () => {
      expect(formatTimestamp(8_640_000_000_000_000, 'en-US')).not.toBe('—');
    });
  });

  it('relative time: seconds/minutes/hours/day per locale', () => {
    expect(formatRelativeTime(NOW - 8000, NOW, 'en-US')).toMatch(/8 seconds? ago/);
    expect(formatRelativeTime(NOW - 8000, NOW, 'zh-CN')).toMatch(/8(\u79D2|秒)/);
    expect(formatRelativeTime(NOW - 5 * 60_000, NOW, 'zh-CN')).toMatch(/分钟/);
    expect(formatRelativeTime(NOW - 2 * 3_600_000, NOW, 'en-US')).toMatch(/2 hours? ago/);
  });

  it('undefined → em dash; current-locale default follows i18n switch', () => {
    i18nSetCurrentLocale('zh-CN');
    expect(formatCurrency(100, 'USD')).toContain('US$');
    i18nSetCurrentLocale('en-US');
    expect(formatCurrency(100, 'USD')).not.toContain('US$');
    i18nSetCurrentLocale('zh-CN');
  });
});

it('uses the rendered zero for currency rounding and non-Latin digits', () => {
  expect(formatSignedCurrency(0.001, 'USD', 'en-US')).toBe('$0.00');
  expect(formatSignedCurrency(0.005, 'USD', 'en-US')).toBe('+$0.01');
  expect(formatSignedCurrency(0.4, 'JPY', 'en-US')).toBe(formatCurrency(0, 'JPY', 'en-US'));
  const options = { numberingSystem: 'arab' };
  expect(formatNumber(-0, 'en-US', options)).toBe(formatNumber(0, 'en-US', options));
  expect(formatNumber(-0.001, 'en-US', options)).toBe(formatNumber(0, 'en-US', options));
  expect(formatNumber(-1, 'en-US', options)).toBe(new Intl.NumberFormat('en-US', options).format(-1));
});
