import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { i18nSetCurrentLocale } from '@finagent/i18n';
import { formatBlockChange, formatBlockValue, formatIsoAxisTick, formatIsoDate } from './blockFormat';

i18nSetCurrentLocale('en-US');

// `MetricGridBlockView` renders every delta through `formatBlockChange`, so a
// duplicated sign is directly visible in the Copilot metric cards.

describe('formatBlockChange', () => {
  it('signs percent deltas exactly once', () => {
    expect(formatBlockChange(1.5, 'percent')).toBe('+1.5%');
    expect(formatBlockChange(-1.5, 'percent')).toBe('−1.5%');
    expect(formatBlockChange(0, 'percent')).toBe('0%');
  });

  it('signs price deltas exactly once', () => {
    expect(formatBlockChange(1.5, 'price', 'USD')).toBe('+$1.50');
    expect(formatBlockChange(-2.25, 'price', 'USD')).toBe('−$2.25');
    expect(formatBlockChange(0, 'price', 'USD')).toBe('$0.00');
  });

  it('never emits two adjacent signs for any unit', () => {
    for (const unit of ['price', 'percent', 'ratio', 'count'] as const) {
      for (const value of [-12.5, -0.4, 0, 0.4, 12.5]) {
        expect(formatBlockChange(value, unit, 'USD')).not.toContain('++');
        expect(formatBlockChange(value, unit, 'USD')).not.toContain('−+');
      }
    }
  });

  it('leaves unsigned value formatting untouched', () => {
    expect(formatBlockValue(1.5, 'percent')).toBe('+1.5%');
    expect(formatBlockValue(0.235, 'ratio')).toBe('23.5%');
    expect(formatBlockValue(1234.5, 'count')).toBe('1,234.5');
  });
});

describe.each([
  // [zone, day shown for the instant 2026-01-02T03:00:00Z]
  ['Asia/Shanghai', 2],
  ['America/Los_Angeles', 1],
])('ISO dates in %s', (zone, instantDay) => {
  const originalZone = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = zone;
  });

  afterEach(() => {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
  });

  it('keeps the calendar day of a date without a time', () => {
    expect(formatIsoDate('2026-01-02')).toBe('Jan 2, 2026');
    expect(formatIsoAxisTick('2026-01-02')).toBe('01-02');
  });

  it('shows an instant on the local day', () => {
    expect(formatIsoDate('2026-01-02T03:00:00Z')).toBe(`Jan ${instantDay}, 2026`);
    expect(formatIsoAxisTick('2026-01-02T03:00:00Z')).toBe(`01-0${instantDay}`);
    expect(formatIsoDate('2026-01-02T11:00:00+08:00')).toBe(`Jan ${instantDay}, 2026`);
    expect(formatIsoAxisTick('2026-01-02T11:00:00+08:00')).toBe(`01-0${instantDay}`);
  });

  it('keeps the fallbacks for a missing or invalid date', () => {
    expect(formatIsoDate(undefined)).toBe('—');
    expect(formatIsoDate('2026-13-01')).toBe('—');
    expect(formatIsoAxisTick('2026-13-01')).toBe('2026-13-01');
    expect(formatIsoAxisTick('not a real date')).toBe('not a real');
  });
});
