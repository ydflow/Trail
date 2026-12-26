import { expect, it } from 'bun:test';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { exampleCommands, root } from './cli.ts';
import { carry, crossListing, quoteGroups, sessionAt, temperatureBand, temperatureHistory } from './market.ts';

it('converts the underlying per ADR before computing a directed premium and protects the carry denominator', () => {
  expect(crossListing(22, 80, 8, 2)).toBe(10);
  expect(crossListing(18, 80, 8, 2)).toBe(-10);
  expect(crossListing(18, 80, 0, 2)).toBeUndefined();
  expect(crossListing(18, 80, 8, 0)).toBeUndefined();
  expect(carry(.04, .008, .084).simplified).toBeCloseTo(.38095);
  expect(carry(.03, .04, 0).differential).toBeCloseTo(-.01);
  expect(carry(.03, .04, 0).simplified).toBeUndefined();
  expect(carry(.03, .04).simplified).toBeUndefined();
});

it('uses market local dates, actual session input, DST, split sessions, holidays and half days', () => {
  const days = { trading_days: ['2026-01-05', '2026-06-05'], half_trading_days: ['2026-06-08'] };
  const schedule: Parameters<typeof sessionAt>[3] = [
    { market: 'US', type: 'pre', begin_time: '04:00', end_time: '09:30' },
    { market: 'US', type: 'intraday', begin_time: '09:30', end_time: '16:00' },
    { market: 'US', type: 'intraday', begin_time: '09:30', end_time: '13:00', half: true },
    { market: 'CN', type: 'auction', begin_time: '09:15', end_time: '09:25' },
    { market: 'CN', type: 'intraday', begin_time: '09:30', end_time: '11:30' },
    { market: 'CN', type: 'intraday', begin_time: '13:00', end_time: '14:57' },
  ];
  const phase = (market: 'CN' | 'US', time: string) => sessionAt(market, new Date(time + 'Z'), days, schedule);
  expect(phase('US', '2026-01-05T13:30')).toBe('CLOSED');
  expect(phase('US', '2026-01-05T14:30')).toBe('CONTINUOUS');
  expect(phase('US', '2026-06-05T13:30')).toBe('CONTINUOUS');
  expect(phase('US', '2026-06-06T13:30')).toBe('CLOSED');
  expect(phase('US', '2026-06-08T16:59')).toBe('CONTINUOUS');
  expect(phase('US', '2026-06-08T17:00')).toBe('CLOSED');
  expect(phase('CN', '2026-06-05T01:21')).toBe('CALL_AUCTION');
  expect(phase('CN', '2026-06-05T01:25')).toBe('CLOSED');
  expect(phase('CN', '2026-06-05T04:30')).toBe('CLOSED');
  expect(phase('CN', '2026-06-05T05:00')).toBe('CONTINUOUS');
  expect(phase('CN', '2026-06-08T01:30')).toBeUndefined();
  for (const market of ['HK', 'SG'] as const) {
    expect(sessionAt(market, new Date('2026-06-04T16:05Z'), days, [
      { market, type: 'intraday', begin_time: '00:00', end_time: '01:00' },
    ])).toBe('CONTINUOUS');
  }
});

it('separates a normalized history array from snapshot fields and defines non-overlapping temperature labels', () => {
  expect([-1, 0, 29, 30, 49, 50, 69, 70, 100, 101].map(temperatureBand))
    .toEqual([undefined, '偏空', '偏空', '中性偏空', '中性偏空', '中性偏多', '中性偏多', '偏多', '偏多', undefined]);
  expect(temperatureHistory([{ temperature: 0 }, { temperature: 70 }])).toEqual([0, 70]);
  for (const invalid of [{ temperature: 10 }, [{ field: 'Temperature', value: '70' }], [{ temperature: -1 }]]) {
    expect(() => temperatureHistory(invalid)).toThrow();
  }
});

it('joins parsed multi-market quote, static and index rows by symbol under reordering and partial data', () => {
  const symbols = ['600519.SH', '000001.SZ', '300750.SZ', '700.HK', '9988.HK', 'AAPL.US', 'D05.SG'];
  const quotes = symbols.map((symbol, i) => ({ symbol, last: i + 10, prev_close: 11 })).reverse();
  const profiles = symbols.slice(1).map((symbol, i) => ({ symbol, name: 'n' + (i + 1), lot_size: 1 }));
  const metrics = symbols.slice(0, -1).map((symbol, i) => ({ symbol, pe: i ? '-' : '0', pb: null })).reverse();
  const groups = quoteGroups(symbols, quotes, profiles, metrics);
  for (const [i, group] of groups.entries()) {
    expect(group.quote?.lastPrice).toBe(i + 10);
    expect(group.static?.name).toBe(i ? 'n' + i : undefined);
    expect(group.calc_index?.pe).toBe(i ? undefined : 0);
    expect(group.calc_index?.pb).toBeUndefined();
  }
  expect(groups).toHaveLength(7);
  expect(() => quoteGroups(symbols, [...quotes, ...quotes], profiles, metrics)).toThrow();
  expect(() => quoteGroups(symbols, quotes, [...profiles, { symbol: 'B.US' }], metrics)).toThrow();
  expect(() => quoteGroups(['700'], [], [], [])).toThrow();
  expect(() => quoteGroups(symbols, [{ symbol: symbols[0], last: '-', prev_close: 10 }], [], [])).toThrow();
});

it('requires JSON in machine examples and keeps subscription availability under the parent skill', () => {
  const folder = join(root, 'longbridge-market-data');
  for (const name of ['depth', 'capital', 'market-temp', 'quote', 'subscriptions']) {
    const content = readFileSync(join(folder, 'references', name + '.md'), 'utf8');
    const commands = exampleCommands(content).filter(s => !s.includes('--help'));
    expect(commands.length).toBeGreaterThan(0);
    for (const command of commands) expect(command).toMatch(/--format\s+json\b/);
    expect(content).not.toMatch(/default_install:|manual symlink|fall back to MCP(?! if configured)/i);
  }
  expect(readFileSync(join(folder, 'SKILL.md'), 'utf8')).toContain('references/subscriptions.md');
});
