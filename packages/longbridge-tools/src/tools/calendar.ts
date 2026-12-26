import { executeLongBridge } from '../executor.ts';
import { parseCalendarResponse } from '../parser.ts';
import { LongBridgeError } from '../errors.ts';
import { validateSymbolOrThrow } from '../validator.ts';
import type { CalendarEvent } from '../types.ts';

export const CALENDAR_EVENT_TYPES = ['financial', 'report', 'dividend', 'ipo', 'macrodata', 'closed', 'split'] as const;
export type CalendarEventType = typeof CALENDAR_EVENT_TYPES[number];
export const CALENDAR_SYMBOL_LIMIT = 10;

export interface GetCalendarEventsOptions {
  /** Event type. The legacy `financial` value aliases earnings `report`. */
  eventType: CalendarEventType;
  /** Optional symbol filter (repeatable, max 10). */
  symbols?: string[];
  /** Start date (YYYY-MM-DD), defaults to today. */
  start?: string;
  /** End date (YYYY-MM-DD), defaults to no limit. */
  end?: string;
  /** Max events returned (default 100). */
  count?: number;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function calendarRangeError({ start, end }: Pick<GetCalendarEventsOptions, 'start' | 'end'>) {
  for (const [name, value] of [['start', start], ['end', end]] as const) {
    if (value === undefined) continue;
    if (!DATE_REGEX.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
      return name + ' must be a valid date (YYYY-MM-DD)';
    }
  }
  if (start && end && start > end) return 'start must not be after end';
}

/** Upcoming finance-calendar events of a given type. */
export async function getCalendarEvents(
  options: GetCalendarEventsOptions
): Promise<CalendarEvent[]> {
  const dateError = calendarRangeError(options);
  if (dateError) throw new LongBridgeError(dateError, 'INVALID_ARGUMENT');
  if ((options.symbols?.length ?? 0) > CALENDAR_SYMBOL_LIMIT) {
    throw new LongBridgeError('Too many calendar symbol filters', 'INVALID_ARGUMENT');
  }
  for (const symbol of options.symbols ?? []) {
    validateSymbolOrThrow(symbol);
  }
  if (options.count !== undefined && (!Number.isInteger(options.count) || options.count < 1)) {
    throw new LongBridgeError(
      `INVALID_ARGUMENT: count must be a positive integer, got ${options.count}`,
      'INVALID_ARGUMENT'
    );
  }

  const eventType = options.eventType === 'financial' ? 'report' : options.eventType;
  const args = ['finance-calendar', eventType];
  for (const symbol of options.symbols ?? []) {
    args.push('--symbol', symbol);
  }
  if (options.start) args.push('--start', options.start);
  if (options.end) args.push('--end', options.end);
  if (options.count !== undefined) args.push('--count', String(options.count));
  args.push('--format', 'json');
  const output = await executeLongBridge(args);
  return parseCalendarResponse(output);
}
