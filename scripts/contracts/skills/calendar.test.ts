import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CALENDAR_EVENT_TYPES } from '../../../packages/longbridge-tools/src/tools/calendar.ts';
import { parseCalendarResponse } from '../../../packages/longbridge-tools/src/parser.ts';
import { exampleCommands, root } from './cli.ts';
import { calendarBrief, conciseEvent, windowFor, type CalendarInput } from '../../../skills/longbridge-research/scripts/calendar.ts';

it('keeps the shipped unfiltered query set in sync with the public channels and the disclaimer last', () => {
  const page = readFileSync(join(root, 'longbridge-research/references/finance-calendar.md'), 'utf8');
  const queries = CALENDAR_EVENT_TYPES.filter(t => t !== 'financial').map(t => 'longbridge finance-calendar ' + t + ' --format json');
  expect(exampleCommands(page).sort()).toEqual(queries.sort());
  expect(page.trim().split(/\r?\n/).at(-1)).toMatch(/does not constitute investment advice/i);
});

it('resolves today through next week with per-market holiday extension and no guessed trading dates', () => {
  const today = '2026-05-08';
  const a = ['2026-05-19', '2026-05-12', today], b = [...a, '2026-05-11', '2026-05-18'];
  expect(windowFor(today, a, 'today')).toEqual({ start: today, end: today, extended: false });
  expect(windowFor(today, a, 'tomorrow')).toEqual({ start: '2026-05-09', end: '2026-05-12', extended: true });
  expect(windowFor(today, b, 'week')).toEqual({ start: '2026-05-04', end: '2026-05-11', extended: true });
  expect(windowFor(today, a, 'next-week')).toEqual({ start: '2026-05-11', end: '2026-05-19', extended: true });
  expect(windowFor(today, b)).toEqual({ start: today, end: '2026-05-11', extended: false });
  expect(windowFor(today, a, 'upcoming')).toEqual({ start: today, end: '2026-05-12', extended: true });
  expect(windowFor('2026-05-10', b, 'week').start).toBe('2026-05-04');
  expect(windowFor('2024-12-30', ['2025-01-02']).end).toBe('2025-01-02');
  expect(() => windowFor(today, [today])).toThrow();
});

const sec = (s: string) => Date.parse(s + 'Z') / 1000;
const input: CalendarInput = {
  now: sec('2026-05-08T14:00:00'), displayZone: 'Asia/Shanghai',
  markets: {
    US: { timeZone: 'America/New_York', ...windowFor('2026-05-08', ['2026-05-11']),
      overnight: { previousClose: sec('2026-05-07T20:00:00'), open: sec('2026-05-08T13:30:00'), closedNextDay: true } },
    HK: { timeZone: 'Asia/Hong_Kong', ...windowFor('2026-05-08', ['2026-05-12']) },
  },
  holdings: ['A.US', 'UNUSED.US'], watchlist: ['A.US', '700.HK'], events: [],
};

it('merges parsed events and global macro releases in local time, tags by ownership and references impacts once', () => {
  const raw = [
    [3, '2026-05-12T02:00:00', 'dividend', 'ST/HK/700', 'HK'],
    [2, '2026-05-08T14:02:00', 'macrodata', '', 'US'],
    [1, '2026-05-08T14:01:00', 'report', 'ST/US/A', 'US'],
    [4, '2026-05-08T14:03:00', 'split', 'ST/US/B', 'US'],
    [5, '2026-05-08T14:04:00', 'split', 'ST/US/C', 'US'],
    [6, '2026-05-12T04:00:00', 'report', 'ST/US/A', 'US'],
    [7, '2026-05-12T03:59:59', 'report', 'ST/US/A', 'US'],
  ] as const;
  const infos = raw.map(([id, t, type, counter_id, market]) => ({ id, datetime: sec(t), type, counter_id, market }));
  const events: CalendarInput['events'] = parseCalendarResponse(JSON.stringify({ list: [{ infos }] }));
  events[1]!.important = events[3]!.important = true;
  events[1]!.impacts = { '700.HK': 'direct', 'A.US': 'indirect' };
  const result = calendarBrief({ ...input, events: [...events, ...events] });
  expect(result.byDay).toEqual({ '2026-05-08': ['US/report/1', 'US/macrodata/2', 'US/split/4'],
    '2026-05-12': ['HK/dividend/3', 'US/report/7'] });
  expect(result.timeline.map(e => e.tag)).toEqual(['Holdings', 'Market', 'Market', 'Watchlist', 'Holdings']);
  expect(result.keyEvents).toHaveLength(2);
  expect(result.keyEvents![0]!.impacts).toEqual([
    { symbol: '700.HK', tag: 'Watchlist', kind: 'direct' },
    { symbol: 'A.US', tag: 'Holdings', kind: 'indirect' },
  ]);
  expect(result.releases).toBeUndefined();
});

it('includes only published reports in the previous close to pre-open exception, even outside the watchlist', () => {
  const events = ['2026-05-07T19:59:59', '2026-05-07T20:00:00', '2026-05-08T13:29:59', '2026-05-08T13:30:00',
    '2026-05-08T13:29:15'].map((time, i) => ({ id: String(i), date: sec(time), market: 'US',
      symbol: 'ZZ.US', type: i === 4 ? 'dividend' : 'report' }));
  const result = calendarBrief({ ...input, events });
  expect(result.timeline.map(e => e.key)).toEqual(['US/report/1', 'US/report/2']);
  expect(result.releases).toEqual(result.timeline.map(e => ({ key: e.key, closedNextDay: true })));
  expect(result.keyEvents).toBeUndefined();
  expect(calendarBrief({ ...input, events, now: sec('2026-05-08T12:00:00') }).releases).toHaveLength(1);
  expect(calendarBrief({ ...input, events, now: sec('2026-05-11T10:00:00') }).timeline).toEqual([]);
});

it('does not truncate supplied events, explains empty coverage and measures explicit lines and words', () => {
  const events = Array.from({ length: 1205 }, (_, i) => ({
    id: String(i), date: input.now + i, symbol: 'A.US', type: 'report', market: 'US',
  }));
  expect(calendarBrief({ ...input, events }).timeline).toHaveLength(1205);
  expect(calendarBrief(input)).toMatchObject({ timeline: [], coverage: expect.stringContaining('coverage') });
  expect(() => calendarBrief({ ...input, events: [{ ...events[0]!, id: '' }] })).toThrow();
  expect(conciseEvent('one '.repeat(30) + '.\nConsider changes.', 'en')).toBe(true);
  expect(conciseEvent('one '.repeat(31), 'en')).toBe(false);
  expect(conciseEvent('第一行\n第二行\n第三行', 'zh')).toBe(false);
  expect(conciseEvent('影响尚不确定。', 'zh')).toBe(true);
});
