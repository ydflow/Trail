import { readFileSync } from 'node:fs';
import type { CalendarEvent } from '@finagent/core';
import { calendarDay } from './date.ts';

type Range = 'today' | 'tomorrow' | 'week' | 'next-week' | 'upcoming';
const dateOf = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

export function windowFor(today: string, tradingDates: string[], range: Range = 'upcoming') {
  const day = calendarDay(today);
  if (day === undefined || tradingDates.some(s => calendarDay(s) === undefined)) throw new RangeError('Calendar date');
  const monday = day - (new Date(today).getUTCDay() + 6) % 7;
  const [from, through] = ({
    today: [day, day], tomorrow: [day + 1, day + 1], upcoming: [day, day + 3],
    week: [monday, monday + 6], 'next-week': [monday + 7, monday + 13],
  } as const)[range];
  const end = tradingDates.filter(s => s >= dateOf(through)).sort()[0];
  if (!end) throw new RangeError('No next session in the supplied calendar');
  return { start: dateOf(from), end, extended: end !== dateOf(through) };
}

type Session = ReturnType<typeof windowFor> & {
  timeZone: string;
  overnight?: { previousClose: number; open: number; closedNextDay: boolean };
};
export interface CalendarInput {
  now: number;
  displayZone: string;
  markets: Record<string, Session>;
  holdings: string[];
  watchlist: string[];
  events: (CalendarEvent & {
    important?: boolean;
    impacts?: Record<string, 'direct' | 'indirect'>;
  })[];
}
function localDate(seconds: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone })
    .formatToParts(seconds * 1000);
  return ['year', 'month', 'day'].map(k => parts.find(p => p.type === k)!.value).join('-');
}

// One copy of each event. Detail sections reference the same keys.
export function calendarBrief({ now, displayZone, markets, holdings, watchlist, events }: CalendarInput) {
  const tag = (symbol: string) => holdings.includes(symbol) ? 'Holdings' : watchlist.includes(symbol) ? 'Watchlist' : 'Market';
  const timeline = new Map<string, { key: string; date: number; day: string; tag: string; symbol: string }>();
  const releases: { key: string; closedNextDay: boolean }[] = [];
  const keyEvents: { key: string; impacts: { symbol: string; tag: string; kind: string }[] }[] = [];
  if (!Number.isFinite(now)) throw new RangeError('Missing reference time');
  for (const e of [...events].sort((a, b) => a.date - b.date || a.id.localeCompare(b.id))) {
    const session = e.market && markets[e.market];
    if (!session || !e.id || !(Number.isFinite(e.date) && e.date > 0)) throw new RangeError('Incomplete calendar event');
    const key = [e.market, e.type, e.id].join('/');
    if (timeline.has(key)) continue;
    const date = localDate(e.date, session.timeZone);
    const night = session.overnight;
    const today = localDate(now, session.timeZone);
    const released = (e.type === 'report' || e.type === 'financial') && night && night.previousClose <= e.date &&
      e.date < night.open && e.date <= now && localDate(night.open, session.timeZone) === today &&
      session.start <= today && today <= session.end;
    if (!released && (e.date < now || date < session.start || date > session.end)) continue;
    if (!released && tag(e.symbol) === 'Market' && !e.important) continue;
    timeline.set(key, { key, date: e.date, day: localDate(e.date, displayZone), tag: tag(e.symbol), symbol: e.symbol });
    if (released) releases.push({ key, closedNextDay: night.closedNextDay });
    if (e.important) {
      const impacts = Object.entries(e.impacts ?? {}).map(([symbol, kind]) => ({ symbol, kind, tag: tag(symbol) }));
      keyEvents.push({ key, impacts });
    }
  }
  return {
    byDay: Array.from(timeline.values()).reduce<Record<string, string[]>>((days, row) => {
      (days[row.day] ??= []).push(row.key);
      return days;
    }, {}),
    timeline: [...timeline.values()],
    ...(keyEvents.length ? { keyEvents } : {}),
    ...(releases.length ? { releases } : {}),
    ...(!timeline.size ? { coverage: 'No matching events in the supplied market windows. Check feed coverage and time zones.' } : {}),
  };
}

export function conciseEvent(conclusion: string, locale: string) {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
  return !!conclusion.trim() && conclusion.split(/\r?\n/).length <= 2 &&
    conclusion.split(/[.!?。！？\n]+/u).every(s => [...segmenter.segment(s)].filter(word => word.isWordLike).length <= 30);
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) throw new Error('Expected a JSON input file or - for stdin');
  const input: CalendarInput = JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'));
  console.log(JSON.stringify(calendarBrief(input), null, 2));
}
