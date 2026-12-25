import { describe, expect, it } from 'bun:test';
import { ErrorLog } from './error-log.ts';

describe('ErrorLog', () => {
  it('normalizes entries so no undefined fields remain', () => {
    const log = new ErrorLog();
    log.push({ message: 'boom' });
    expect(log.recent(1)).toEqual([
      { at: expect.any(Number), source: null, message: 'boom', stack: null },
    ]);
  });

  it('recent(n) returns newest-first', () => {
    const log = new ErrorLog({ now: () => 0 });
    log.push({ message: 'first' });
    log.push({ message: 'second' });
    log.push({ message: 'third' });
    expect(log.recent(2).map((e) => e.message)).toEqual(['third', 'second']);
  });

  it('evicts the oldest entries beyond capacity', () => {
    const log = new ErrorLog({ capacity: 3, now: () => 0 });
    for (let i = 0; i < 5; i += 1) {
      log.push({ message: `e${i}` });
    }
    expect(log.size).toBe(3);
    expect(log.recent(3).map((e) => e.message)).toEqual(['e4', 'e3', 'e2']);
  });

  it('recent(0) and recent(negative) return empty', () => {
    const log = new ErrorLog();
    log.push({ message: 'boom' });
    expect(log.recent(0)).toEqual([]);
    expect(log.recent(-1)).toEqual([]);
  });

  it('clear empties the buffer', () => {
    const log = new ErrorLog();
    log.push({ message: 'boom' });
    log.clear();
    expect(log.size).toBe(0);
    expect(log.recent(5)).toEqual([]);
  });

  it('falls back to default capacity 50 for non-finite capacities and floors finite ones', () => {
    for (const capacity of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const log = new ErrorLog({ capacity, now: () => 0 });
      for (let i = 0; i < 51; i += 1) {
        log.push({ message: `e${i}` });
      }
      expect(log.size).toBe(50);
      expect(log.recent(2).map((e) => e.message)).toEqual(['e50', 'e49']);
      expect(log.recent(50).at(-1)?.message).toBe('e1');
    }

    const floored = new ErrorLog({ capacity: 2.9, now: () => 0 });
    for (let i = 0; i < 4; i += 1) {
      floored.push({ message: `f${i}` });
    }
    expect(floored.size).toBe(2);
    expect(floored.recent(5).map((e) => e.message)).toEqual(['f3', 'f2']);

    for (const capacity of [0, -5, 0.5]) {
      const clamped = new ErrorLog({ capacity, now: () => 0 });
      clamped.push({ message: 'first' });
      clamped.push({ message: 'second' });
      expect(clamped.size).toBe(1);
      expect(clamped.recent(5).map((e) => e.message)).toEqual(['second']);
    }
  });

  it('returns empty for non-finite or sub-1 recent counts and floors fractional counts', () => {
    const log = new ErrorLog({ capacity: 3, now: () => 0 });
    log.push({ message: 'first' });
    log.push({ message: 'second' });
    log.push({ message: 'third' });

    expect(log.recent(0.5)).toEqual([]);
    expect(log.recent(0.99)).toEqual([]);
    expect(log.recent(Number.NaN)).toEqual([]);
    expect(log.recent(Number.POSITIVE_INFINITY)).toEqual([]);
    expect(log.recent(Number.NEGATIVE_INFINITY)).toEqual([]);
    expect(log.recent(2.9).map((e) => e.message)).toEqual(['third', 'second']);
  });

  it('consecutive reads preserve order and do not clear entries', () => {
    const log = new ErrorLog({ capacity: 3, now: () => 0 });
    log.push({ message: 'first' });
    log.push({ message: 'second' });
    log.push({ message: 'third' });

    expect(log.recent(2).map((e) => e.message)).toEqual(['third', 'second']);
    expect(log.recent(3).map((e) => e.message)).toEqual(['third', 'second', 'first']);
    expect(log.recent(2).map((e) => e.message)).toEqual(['third', 'second']);
    expect(log.size).toBe(3);
  });
});
