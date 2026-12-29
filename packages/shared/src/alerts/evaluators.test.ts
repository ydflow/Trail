import { afterEach, beforeAll, describe, expect, it, setSystemTime } from 'bun:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AlertRule, AlertRuleBase, Quote } from '@finagent/core';
import { parseDividendResponse, parseNewsResponse } from '@finagent/longbridge-tools';
import { evaluateRule } from './evaluators.ts';
import { base, makeRegistry, makeSnapshotContext } from './testing.ts';

// Keep TZ process-local without blocking Bun's test runner on a synchronous child.
const runFile = promisify(execFile);
async function runZoneScript<T>(zone: string, script: string): Promise<T> {
  const { stdout } = await runFile(process.execPath, ['-e', script], {
    env: { ...process.env, TZ: zone },
    encoding: 'utf8',
    timeout: 4_000,
  });
  return JSON.parse(stdout) as T;
}

const NOW_MS = 1_700_000_000_000;
const NOW_S = NOW_MS / 1000;
const DAY_S = 86_400;

function now() {
  return NOW_MS;
}

function makeQuote(lastPrice: number, symbol = 'NVDA.US'): Quote {
  return {
    symbol,
    lastPrice,
    change: 0,
    changePercent: 0,
    volume: 0,
    timestamp: NOW_S,
    high: lastPrice,
    low: lastPrice,
    open: lastPrice,
    prevClose: lastPrice,
  };
}

function rule(baseFields: Partial<AlertRuleBase>, rest: object): AlertRule {
  return { ...base(baseFields), ...rest } as AlertRule;
}

describe('price_above', () => {
  it('triggers when last price crosses above target', async () => {
    const registry = makeRegistry({ 'market.quote': makeQuote(150) });
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_above', targetPrice: 100 });
    const event = await evaluateRule(r, registry, { now });
    expect(event).not.toBeNull();
    expect(event?.title).toBe('NVDA.US crossed above $100.00');
    expect(event?.message).toBe('Last price $150.00 crossed above target $100.00.');
    expect(event?.payload).toEqual({ price: 150, targetPrice: 100 });
  });

  it('formats Shanghai stock alerts in CNY while preserving numeric payload', async () => {
    const registry = makeRegistry({ 'market.quote': makeQuote(110, '600519.SH') });
    const r = rule({}, { symbol: '600519.SH', type: 'price_above', targetPrice: 100 });
    const event = await evaluateRule(r, registry, { now });
    expect(event).not.toBeNull();
    expect(event?.title).toBe('600519.SH crossed above ¥100.00');
    expect(event?.message).toBe('Last price ¥110.00 crossed above target ¥100.00.');
    expect(event?.payload).toEqual({ price: 110, targetPrice: 100 });
  });

  it('does not trigger below target', async () => {
    const registry = makeRegistry({ 'market.quote': makeQuote(90) });
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_above', targetPrice: 100 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('returns null when the quote capability is missing', async () => {
    const registry = makeRegistry({});
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_above', targetPrice: 100 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('ignores quotes for a different or missing symbol', async () => {
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_above', targetPrice: 100 });
    const mismatched = makeRegistry({ 'market.quote': makeQuote(150, 'AAPL.US') });
    const blank = makeRegistry({ 'market.quote': makeQuote(150, '') });
    const missing = makeRegistry({ 'market.quote': { ...makeQuote(150), symbol: undefined } });
    expect(await evaluateRule(r, mismatched, { now })).toBeNull();
    expect(await evaluateRule(r, blank, { now })).toBeNull();
    expect(await evaluateRule(r, missing, { now })).toBeNull();
  });

  it('matches the quote symbol ignoring case and surrounding whitespace', async () => {
    const registry = makeRegistry({ 'market.quote': makeQuote(150, ' nvda.us ') });
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_above', targetPrice: 100 });
    const event = await evaluateRule(r, registry, { now });
    expect(event).not.toBeNull();
    expect(event?.payload).toEqual({ price: 150, targetPrice: 100 });
  });

  it('ignores non-positive or non-finite quote and target prices', async () => {
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_above', targetPrice: 100 });
    for (const badPrice of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const registry = makeRegistry({ 'market.quote': makeQuote(badPrice) });
      expect(await evaluateRule(r, registry, { now })).toBeNull();
    }
    const validQuote = makeRegistry({ 'market.quote': makeQuote(150) });
    for (const badTarget of [0, -10, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const badRule = rule({}, { symbol: 'NVDA.US', type: 'price_above', targetPrice: badTarget });
      expect(await evaluateRule(badRule, validQuote, { now })).toBeNull();
    }
  });
});

describe('price_below', () => {
  it('triggers when last price crosses below target', async () => {
    const registry = makeRegistry({ 'market.quote': makeQuote(80) });
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_below', targetPrice: 100 });
    const event = await evaluateRule(r, registry, { now });
    expect(event?.title).toBe('NVDA.US crossed below $100.00');
    expect(event?.message).toBe('Last price $80.00 crossed below target $100.00.');
    expect(event?.payload).toEqual({ price: 80, targetPrice: 100 });
  });

  it('formats Shenzhen stock alerts in CNY while preserving numeric payload', async () => {
    const registry = makeRegistry({ 'market.quote': makeQuote(12.5, '000001.SZ') });
    const r = rule({}, { symbol: '000001.SZ', type: 'price_below', targetPrice: 15 });
    const event = await evaluateRule(r, registry, { now });
    expect(event).not.toBeNull();
    expect(event?.title).toBe('000001.SZ crossed below ¥15.00');
    expect(event?.message).toBe('Last price ¥12.50 crossed below target ¥15.00.');
    expect(event?.payload).toEqual({ price: 12.5, targetPrice: 15 });
  });

  it('does not trigger above target', async () => {
    const registry = makeRegistry({ 'market.quote': makeQuote(120) });
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_below', targetPrice: 100 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('returns null on empty quote result', async () => {
    const registry = makeRegistry({ 'market.quote': null });
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_below', targetPrice: 100 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('ignores mismatched symbols and non-positive or non-finite prices', async () => {
    const r = rule({}, { symbol: 'NVDA.US', type: 'price_below', targetPrice: 100 });
    const mismatched = makeRegistry({ 'market.quote': makeQuote(50, 'AAPL.US') });
    expect(await evaluateRule(r, mismatched, { now })).toBeNull();
    for (const badPrice of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const registry = makeRegistry({ 'market.quote': makeQuote(badPrice) });
      expect(await evaluateRule(r, registry, { now })).toBeNull();
    }
  });
});

describe('new_news', () => {
  it('triggers for items newer than the cursor (max 3)', async () => {
    const registry = makeRegistry({
      'research.news': [
        { id: 'a', title: 'Alpha', summary: '', url: '', timestamp: NOW_S - 60, symbols: [] },
        { id: 'b', title: 'Beta', summary: '', url: '', timestamp: NOW_S + 60, symbols: [] },
      ],
    });
    const r = rule({ lastCheckedAt: NOW_MS }, { symbol: 'NVDA.US', type: 'new_news' });
    const event = await evaluateRule(r, registry, { now });
    expect(event).not.toBeNull();
    expect(event?.payload).toEqual({ items: [{ id: 'b', title: 'Beta' }] });
  });

  it('does not trigger when every item is older than the cursor', async () => {
    const registry = makeRegistry({
      'research.news': [
        { id: 'a', title: 'Alpha', summary: '', url: '', timestamp: NOW_S - 60, symbols: [] },
      ],
    });
    const r = rule({ lastCheckedAt: NOW_MS }, { symbol: 'NVDA.US', type: 'new_news' });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('returns null on empty news', async () => {
    const registry = makeRegistry({ 'research.news': [] });
    const r = rule({}, { symbol: 'NVDA.US', type: 'new_news' });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  describe('with unverified publication times', () => {
    afterEach(() => {
      setSystemTime();
    });

    const fetchAt = (seconds: number, entries: object[]) => {
      setSystemTime(new Date(seconds * 1000));
      return parseNewsResponse(JSON.stringify(entries));
    };

    it.each([undefined, null, '', 'not-a-date'])(
      'does not trigger again when the publication date is %p and only the fetch time moved',
      async (published_at) => {
        const entries = [{ id: 'n-1', title: 'Undated fixture', published_at }];
        const [first] = fetchAt(NOW_S, entries);
        const [second] = fetchAt(NOW_S + 60, entries);
        expect(second.timestamp - first.timestamp).toBe(60);
        const registry = makeRegistry({ 'research.news': [second] });
        const r = rule({ lastCheckedAt: first.timestamp * 1000 }, { symbol: 'NVDA.US', type: 'new_news' });
        expect(await evaluateRule(r, registry, { now })).toBeNull();
      }
    );

    it('still triggers for the headline with a real date in a mixed list', async () => {
      const registry = makeRegistry({
        'research.news': fetchAt(NOW_S + 120, [
          { id: 'undated', title: 'Undated' },
          { id: 'fresh', title: 'Fresh', published_at: String(NOW_S + 60) },
          { id: 'invalid', title: 'Invalid', published_at: 'not-a-date' },
          { id: 'old', title: 'Old', published_at: String(NOW_S - 60) },
        ]),
      });
      const r = rule({ lastCheckedAt: NOW_MS }, { symbol: 'NVDA.US', type: 'new_news' });
      const event = await evaluateRule(r, registry, { now });
      expect(event?.title).toBe('NVDA.US: 1 new headline');
      expect(event?.message).toBe('Fresh');
      expect(event?.payload).toEqual({ items: [{ id: 'fresh', title: 'Fresh' }] });
    });
  });

  const firstCheck = { createdAt: NOW_MS };
  it.each([
    ['first check only counts items published after creation', firstCheck, [-1, 0, 1], 1],
    ['first check ignores items published before creation', firstCheck, [-1], null],
    ['later checks count items after lastCheckedAt', { ...firstCheck, lastCheckedAt: NOW_MS + 1_000 }, [1, 2], 2],
    ['lastTriggeredAt is the cursor without lastCheckedAt', { ...firstCheck, lastTriggeredAt: NOW_MS + 1_000 }, [1, 2], 2],
  ] as Array<[string, Partial<AlertRuleBase>, number[], number | null]>)('%s', async (_name, fields, offsets, expected) => {
    const registry = makeRegistry({
      'research.news': offsets.map((offset) => ({
        id: `news${offset}`,
        title: `Headline ${offset}`,
        summary: '',
        url: '',
        timestamp: NOW_S + offset,
        symbols: ['600519.SH'],
      })),
    });
    const r = rule(fields, { symbol: '600519.SH', type: 'new_news' });
    const event = await evaluateRule(r, registry, { now: () => NOW_MS + 60_000 });
    if (expected === null) {
      expect(event).toBeNull();
      return;
    }
    expect(event?.title).toBe('600519.SH: 1 new headline');
    expect(event?.message).toBe(`Headline ${expected}`);
    expect(event?.payload).toEqual({ items: [{ id: `news${expected}`, title: `Headline ${expected}` }] });
  });
});

describe('earnings', () => {
  it('triggers for an earnings event within the horizon', async () => {
    const registry = makeRegistry({
      'research.events': [
        { date: NOW_S + 2 * DAY_S, type: 'financial', symbol: 'NVDA.US' },
      ],
    });
    const r = rule({}, { symbol: 'NVDA.US', type: 'earnings', horizonDays: 7 });
    const event = await evaluateRule(r, registry, { now });
    expect(event).not.toBeNull();
    expect((event?.payload?.date as number)).toBe((NOW_S + 2 * DAY_S) * 1000);
  });

  it('does not trigger for events outside the horizon', async () => {
    const registry = makeRegistry({
      'research.events': [
        { date: NOW_S + 30 * DAY_S, type: 'financial', symbol: 'NVDA.US' },
      ],
    });
    const r = rule({}, { symbol: 'NVDA.US', type: 'earnings', horizonDays: 7 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('returns null when no events match', async () => {
    const registry = makeRegistry({ 'research.events': [] });
    const r = rule({}, { symbol: 'NVDA.US', type: 'earnings', horizonDays: 7 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('filters the horizon by the timestamp, not by localDate', async () => {
    // localDate only changes the rendered day; the window still uses `date`.
    const insideDay = new Date((NOW_S + 2 * DAY_S) * 1000).toISOString().slice(0, 10);
    const registry = makeRegistry({
      'research.events': [
        { date: NOW_S + 30 * DAY_S, type: 'financial', symbol: 'NVDA.US', localDate: insideDay },
      ],
    });
    const r = rule({}, { symbol: 'NVDA.US', type: 'earnings', horizonDays: 7 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  /**
   * Regression: calendar feeds store a date-only earnings day as UTC midnight.
   * Once the clock passes that midnight, the same day must still be reported
   * (UTC calendar day window), not dropped because its instant is in the past.
   */
  it('keeps a UTC-midnight earnings day for the whole UTC day', async () => {
    const day = Date.UTC(2026, 4, 20);
    const r = rule({}, { symbol: 'NVDA.US', type: 'earnings', horizonDays: 7 });
    const cases: Array<{ at: number; offsets: number[]; expected: number | null }> = [
      { at: 0, offsets: [0], expected: day },
      { at: 1000, offsets: [0], expected: day },
      { at: 43_200_000, offsets: [3, 0], expected: day },
      { at: 86_399_000, offsets: [0], expected: day },
      { at: 86_400_000, offsets: [0], expected: null },
      { at: 43_200_000, offsets: [-1, 8], expected: null },
      { at: 43_200_000, offsets: [8, 7], expected: day + 7 * 86_400_000 },
    ];
    for (const { at, offsets, expected } of cases) {
      const events = offsets.map((n) => ({
        type: 'financial',
        symbol: 'NVDA.US',
        date: day / 1000 + n * DAY_S,
      }));
      const event = await evaluateRule(r, makeRegistry({ 'research.events': events }), {
        now: () => day + at,
      });
      expect(event ? (event.payload?.date as number) : null).toBe(expected);
    }
  });

  /**
   * Regression: the earnings day must be the calendar date the feed reports.
   *
   * The Longbridge calendar sends NVDA.US with `ext.local_date: "2026-05-20"` and
   * a timestamp of 2026-05-20T00:00:00Z. The alert used to format the timestamp
   * with the LOCAL zone, so a host in America/New_York read 5/19 for a 5/20
   * announcement. Each zone runs in its own process because a timezone is
   * process-global.
   */
  describe('calendar-date rendering', () => {
    // 2026-05-18T12:00:00Z: NVDA's 2026-05-20 event is inside a 7-day horizon.
    const FIXED_NOW_MS = Date.UTC(2026, 4, 18, 12, 0, 0);
    // The alert's own date format (host locale, UTC calendar), as for ex-dividend dates.
    const MAY_20 = new Date(Date.UTC(2026, 4, 20)).toLocaleDateString(undefined, {
      timeZone: 'UTC',
    });
    const INVALID_LOCAL_DATES = ['', '2026/05/20', '20260520', '2026-02-30', '2026-13-01'];

    interface ZoneResult {
      tz: string;
      nvda: { localDate?: string; date: number; message: string | null; payloadDate: unknown };
      missingLocalDate: string | null;
      invalidLocalDates: Array<string | null>;
      localDateAheadOfUtc: string | null;
    }

    function runInZone(zone: string): Promise<ZoneResult> {
      const script = `
        import { parseCalendarResponse } from ${JSON.stringify(
          new URL('../../../longbridge-tools/src/parser.ts', import.meta.url).href
        )};
        import { loadFixtureText } from ${JSON.stringify(
          new URL('../../../longbridge-tools/src/testing/load-fixture.ts', import.meta.url).href
        )};
        import { evaluateRule } from ${JSON.stringify(
          new URL('./evaluators.ts', import.meta.url).href
        )};
        import { makeRegistry } from ${JSON.stringify(
          new URL('./testing.ts', import.meta.url).href
        )};

        const rule = {
          id: 'earnings-tz',
          createdAt: 0,
          enabled: true,
          cooldownMinutes: 0,
          symbol: 'NVDA.US',
          type: 'earnings',
          horizonDays: 7,
        };
        async function evaluate(events) {
          const registry = makeRegistry({ 'research.events': events });
          return evaluateRule(rule, registry, { now: () => ${FIXED_NOW_MS} });
        }

        // The public calendar sample, parsed exactly as the CLI output would be.
        const events = parseCalendarResponse(loadFixtureText('finance-calendar-events'));
        const nvda = events.find((event) => event.symbol === 'NVDA.US');
        const nvdaEvent = await evaluate([nvda]);

        // Historical events without a usable feed calendar date: UTC midnight of May 20.
        const may20 = ${Date.UTC(2026, 4, 20) / 1000};
        const missing = await evaluate([{ date: may20, type: 'financial', symbol: 'NVDA.US' }]);
        const invalid = [];
        for (const localDate of ${JSON.stringify(INVALID_LOCAL_DATES)}) {
          const event = await evaluate([
            { date: may20, type: 'financial', symbol: 'NVDA.US', localDate },
          ]);
          invalid.push(event === null ? null : event.message);
        }

        // An Asian-session event: 2026-05-20 04:00 in Hong Kong is still May 19 in UTC.
        const ahead = await evaluate([
          {
            date: ${Date.UTC(2026, 4, 19, 20) / 1000},
            type: 'financial',
            symbol: 'NVDA.US',
            localDate: '2026-05-20',
          },
        ]);

        console.log(JSON.stringify({
          tz: process.env.TZ,
          nvda: {
            localDate: nvda.localDate,
            date: nvda.date,
            message: nvdaEvent === null ? null : nvdaEvent.message,
            payloadDate: nvdaEvent === null ? null : nvdaEvent.payload.date,
          },
          missingLocalDate: missing === null ? null : missing.message,
          invalidLocalDates: invalid,
          localDateAheadOfUtc: ahead === null ? null : ahead.message,
        }));
      `;
      return runZoneScript<ZoneResult>(zone, script);
    }

    for (const zone of ['America/New_York', 'Etc/UTC']) {
      describe(`under TZ=${zone}`, () => {
        let parsed: ZoneResult;
        beforeAll(async () => {
          parsed = await runInZone(zone);
        });

        it('runs in the requested zone', () => {
          expect(parsed.tz).toBe(zone);
        });

        it('shows the feed calendar date for the NVDA.US sample (May 20)', () => {
          expect(parsed.nvda.localDate).toBe('2026-05-20');
          expect(parsed.nvda.date).toBe(Date.UTC(2026, 4, 20) / 1000);
          expect(parsed.nvda.message).toBe(`Earnings expected ${MAY_20}.`);
        });

        it('keeps the payload date as the timestamp in ms', () => {
          expect(parsed.nvda.payloadDate).toBe(Date.UTC(2026, 4, 20));
        });

        it('falls back to the UTC calendar date when localDate is missing', () => {
          expect(parsed.missingLocalDate).toBe(`Earnings expected ${MAY_20}.`);
        });

        it('falls back to the UTC calendar date when localDate is not a valid YYYY-MM-DD', () => {
          expect(parsed.invalidLocalDates).toEqual(
            INVALID_LOCAL_DATES.map(() => `Earnings expected ${MAY_20}.`)
          );
        });

        it('prefers localDate over the UTC day of the timestamp', () => {
          expect(parsed.localDateAheadOfUtc).toBe(`Earnings expected ${MAY_20}.`);
        });
      });
    }
  });
});

describe('rating_change', () => {
  it('triggers when the rating summary changes across two observations', async () => {
    const registry = makeRegistry({ 'company.ratings': { recommend: 'strong_buy', target: 302 } });
    const r = rule({}, { symbol: 'NVDA.US', type: 'rating_change' });
    const snapshots = makeSnapshotContext();
    // First observation: baseline, no trigger.
    expect(await evaluateRule(r, registry, { now, ...snapshots })).toBeNull();

    // Second observation with a changed rating.
    const registry2 = makeRegistry({ 'company.ratings': { recommend: 'hold', target: 280 } });
    const event = await evaluateRule(r, registry2, { now, ...snapshots });
    expect(event).not.toBeNull();
    expect(event?.payload).toEqual({ previous: 'strong_buy@302', current: 'hold@280' });
  });

  it('does not trigger when the rating is unchanged', async () => {
    const registry = makeRegistry({ 'company.ratings': { recommend: 'buy', target: 300 } });
    const r = rule({}, { symbol: 'NVDA.US', type: 'rating_change' });
    const snapshots = makeSnapshotContext({ [r.id]: { ratingSummary: 'buy@300' } });
    expect(await evaluateRule(r, registry, { now, ...snapshots })).toBeNull();
  });

  it('ignores formatting across feeds and alerts once per real change', async () => {
    const r = rule({}, { symbol: 'NVDA.US', type: 'rating_change' });
    const ctx = { now, ...makeSnapshotContext() };
    const observe = (data: Record<string, unknown>) =>
      evaluateRule(r, makeRegistry({ 'company.ratings': data }), ctx);

    expect(await observe({ recommend: 'buy', target: 300 })).toBeNull();
    expect(await observe({ rating: ' BUY ', targetPrice: 300 })).toBeNull();
    expect(await observe({ recommend: 'buy', target: 300 })).toBeNull();
    expect(await observe({ recommend: 'hold', target: 300 })).not.toBeNull();
    expect(await observe({ recommend: 'hold', target: 300 })).toBeNull();
    expect(await observe({ rating: 'hold', targetPrice: 310 })).not.toBeNull();
    expect(await observe({ rating: 'hold', targetPrice: 310 })).toBeNull();
  });

  it('ignores formatting in a previously saved snapshot', async () => {
    const r = rule({}, { symbol: 'NVDA.US', type: 'rating_change' });
    const snapshots = makeSnapshotContext({ [r.id]: { ratingSummary: ' BUY @300' } });
    const registry = makeRegistry({ 'company.ratings': { recommend: 'buy', target: 300 } });
    expect(await evaluateRule(r, registry, { now, ...snapshots })).toBeNull();
  });

  it('returns null when the ratings capability is missing', async () => {
    const registry = makeRegistry({});
    const r = rule({}, { symbol: 'NVDA.US', type: 'rating_change' });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });
});

describe('dividend', () => {
  it('triggers for an ex-dividend date within 7 days', async () => {
    const registry = makeRegistry({
      'company.dividends': [{ exDate: NOW_S + 3 * DAY_S }],
    });
    const r = rule({}, { symbol: 'NVDA.US', type: 'dividend' });
    const event = await evaluateRule(r, registry, { now });
    expect(event).not.toBeNull();
    expect(event?.payload?.exDate).toBe((NOW_S + 3 * DAY_S) * 1000);
  });

  it('does not trigger for a far-future or past ex-date', async () => {
    const registry = makeRegistry({
      'company.dividends': [{ exDate: NOW_S - DAY_S }, { exDate: NOW_S + 30 * DAY_S }],
    });
    const r = rule({}, { symbol: 'NVDA.US', type: 'dividend' });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('returns null on empty dividend history', async () => {
    const registry = makeRegistry({ 'company.dividends': [] });
    const r = rule({}, { symbol: 'NVDA.US', type: 'dividend' });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  /**
   * Regression: date-only records must not slide a day west of UTC.
   *
   * `ex_date: "2026.06.04"` is a CALENDAR DATE. The parser stores it as UTC
   * midnight (2026-06-04T00:00:00Z); the alert used to render it with the LOCAL
   * zone, so a host in America/Los_Angeles read 6/3 while a host in UTC read 6/4
   * — same record, two different dates, purely from TZ.
   *
   * Each zone runs in its own process because a timezone is process-global; the
   * assertion is that BOTH report June 4 in the UI's own format.
   */
  describe('date-only ex-date rendering', () => {
    const EX_DATE = '2026.06.04';
    // Fixed "now" from the report: 2026-06-01T12:00:00Z, three days before ex-date.
    const FIXED_NOW_MS = Date.UTC(2026, 5, 1, 12, 0, 0);
    const FIXED_NOW_S = FIXED_NOW_MS / 1000;

    for (const zone of ['America/Los_Angeles', 'Etc/UTC']) {
      it(`renders 2026-06-04 under TZ=${zone}`, async () => {
        const script = `
          import { parseDividendResponse } from ${JSON.stringify(
            new URL('../../../longbridge-tools/src/parser.ts', import.meta.url).href
          )};
          import { evaluateRule } from ${JSON.stringify(
            new URL('./evaluators.ts', import.meta.url).href
          )};
          import { makeRegistry } from ${JSON.stringify(
            new URL('./testing.ts', import.meta.url).href
          )};

          // Parse a real date-only payload, exactly as the CLI would return it.
          const records = parseDividendResponse(JSON.stringify({
            list: [{ id: 'd1', desc: 'cash dividend', ex_date: '2026.06.04' }],
          }));

          const registry = makeRegistry({ 'company.dividends': records });
          const rule = {
            id: 'div-tz',
            createdAt: 0,
            enabled: true,
            cooldownMinutes: 0,
            symbol: 'NVDA.US',
            type: 'dividend',
          };
          const event = await evaluateRule(rule, registry, { now: () => ${FIXED_NOW_S} * 1000 });
          console.log(JSON.stringify({
            tz: process.env.TZ,
            exDate: records[0].exDate,
            message: event === null ? null : event.message,
          }));
        `;
        const parsed = await runZoneScript<{
          tz: string;
          exDate: number;
          message: string | null;
        }>(zone, script);
        // Same stored instant in both processes: UTC midnight of June 4.
        expect(parsed.exDate).toBe(Date.UTC(2026, 5, 4) / 1000);
        expect(parsed.tz).toBe(zone);
        expect(parsed.message).not.toBeNull();

        // The alert names June 4 in BOTH zones. This is the regression: the old
        // local-zone formatting printed June 3 under America/Los_Angeles.
        const expected = `Ex-dividend date ${new Date(Date.UTC(2026, 5, 4)).toLocaleDateString(undefined, {
          timeZone: 'UTC',
        })}.`;
        expect(parsed.message).toBe(expected);
      });
    }

    it('keeps the host date format, changing only the day', () => {
      // A correctness fix must not piggyback a format change. The rendered string
      // keeps whatever format the host locale produced before, so a reviewer sees
      // the day move and nothing else.
      const utcMidnight = Date.UTC(2026, 5, 4);

      // Same options as the alert, minus the UTC pin: this is the OLD wording.
      const unpinned = new Date(utcMidnight).toLocaleDateString(undefined);
      // The alert's wording: identical except for the pinned zone.
      const pinned = new Date(utcMidnight).toLocaleDateString(undefined, { timeZone: 'UTC' });

      // Format is preserved: both are the same shape, only the digits differ when
      // the host sits west of UTC. Comparing the non-digit skeleton keeps this
      // assertion independent of the host locale.
      expect(pinned.replace(/\d/g, '#')).toBe(unpinned.replace(/\d/g, '#'));
    });
  });

  /**
   * Regression: a date-only ex-date stays a candidate for its whole UTC day.
   *
   * The parser stores `ex_date: "2026.06.04"` as UTC midnight, the same UTC
   * calendar the message formats with. The window compares UTC calendar days,
   * so the record no longer drops out once the clock passes midnight.
   */
  describe('date-only ex-date window', () => {
    const records = parseDividendResponse(
      JSON.stringify({ list: [{ id: 'd1', desc: 'cash dividend', ex_date: '2026.06.04' }] })
    );
    const r = rule({}, { symbol: 'NVDA.US', type: 'dividend' });

    async function evaluateAt(fixedNowMs: number) {
      const registry = makeRegistry({ 'company.dividends': records });
      return evaluateRule(r, registry, { now: () => fixedNowMs });
    }

    it('triggers on the day before the ex-date', async () => {
      expect(await evaluateAt(Date.UTC(2026, 5, 3, 12))).not.toBeNull();
    });

    it('triggers at midnight and at noon of the ex-date', async () => {
      expect(await evaluateAt(Date.UTC(2026, 5, 4, 0))).not.toBeNull();
      const event = await evaluateAt(Date.UTC(2026, 5, 4, 12));
      expect(event).not.toBeNull();
      expect(event?.payload?.exDate).toBe(Date.UTC(2026, 5, 4));
    });

    it('triggers until the last second of the ex-date', async () => {
      expect(await evaluateAt(Date.UTC(2026, 5, 4, 23, 59, 59))).not.toBeNull();
    });

    it('does not trigger one day after the ex-date', async () => {
      expect(await evaluateAt(Date.UTC(2026, 5, 5, 0))).toBeNull();
      expect(await evaluateAt(Date.UTC(2026, 5, 5, 12))).toBeNull();
    });

    it('includes an ex-date exactly 7 calendar days ahead, not 8', async () => {
      expect(await evaluateAt(Date.UTC(2026, 4, 28, 12))).not.toBeNull();
      expect(await evaluateAt(Date.UTC(2026, 4, 27, 12))).toBeNull();
    });
  });
});

describe('position_weight', () => {
  function portfolio(totalAssets: number, marketValue: number): object {
    return {
      baseCurrency: 'USD',
      totalAssets,
      holdings: [{ symbol: 'NVDA.US', name: 'Nvidia', currency: 'USD', quantity: 1, costPrice: 0, marketPrice: 0, marketValue, unrealizedPnL: 0, unrealizedPnLPercent: 0 }],
      accounts: [],
      fetchedAt: 0,
    };
  }

  it('triggers when weight leaves [minWeight, maxWeight]', async () => {
    const registry = makeRegistry({
      'portfolio.summary': portfolio(1000, 400),
      'portfolio.positions': [{ symbol: 'NVDA.US', quantity: 1 }],
    });
    const r = rule({}, { symbol: 'NVDA.US', type: 'position_weight', minWeight: 0.1, maxWeight: 0.3 });
    const event = await evaluateRule(r, registry, { now });
    expect(event).not.toBeNull();
    expect(event?.payload?.weight).toBeCloseTo(0.4);
  });

  it('does not trigger when weight is within bounds', async () => {
    const registry = makeRegistry({
      'portfolio.summary': portfolio(1000, 200),
      'portfolio.positions': [{ symbol: 'NVDA.US', quantity: 1 }],
    });
    const r = rule({}, { symbol: 'NVDA.US', type: 'position_weight', minWeight: 0.1, maxWeight: 0.3 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });

  it('returns null when the portfolio is empty', async () => {
    const registry = makeRegistry({ 'portfolio.summary': null, 'portfolio.positions': [] });
    const r = rule({}, { symbol: 'NVDA.US', type: 'position_weight', minWeight: 0.1, maxWeight: 0.3 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });
});
describe('portfolio_drawdown', () => {
  it('records the first portfolio value and detects a subsequent drawdown', async () => {
    let totalAssets = 100;
    const registry = makeRegistry({
      'portfolio.summary': () => ({ baseCurrency: 'USD', totalAssets, holdings: [], accounts: [], fetchedAt: 0 }),
    });
    const r = rule({}, { type: 'portfolio_drawdown', threshold: 0.1 });
    const snapshots = makeSnapshotContext();
    const context = { now, ...snapshots };

    expect(await evaluateRule(r, registry, context)).toBeNull();
    expect(await snapshots.getRuleSnapshot(r.id)).toEqual({ peakValue: 100 });

    totalAssets = 80;
    const event = await evaluateRule(r, registry, context);
    expect(event?.payload?.drawdown).toBeCloseTo(0.2);
    expect(event?.payload?.peak).toBe(100);
    expect(await snapshots.getRuleSnapshot(r.id)).toEqual({ peakValue: 100 });
  });

  it('triggers when drawdown exceeds the threshold', async () => {
    const registry = makeRegistry({ 'portfolio.summary': { baseCurrency: 'USD', totalAssets: 80, holdings: [], accounts: [], fetchedAt: 0 } });
    const r = rule({}, { type: 'portfolio_drawdown', threshold: 0.1 });
    const snapshots = makeSnapshotContext({ [r.id]: { peakValue: 100 } });
    const event = await evaluateRule(r, registry, { now, ...snapshots });
    expect(event).not.toBeNull();
    expect(event?.payload?.drawdown).toBeCloseTo(0.2);
    expect(event?.payload?.peak).toBe(100);
  });
  it('does not trigger below the threshold', async () => {
    const registry = makeRegistry({ 'portfolio.summary': { baseCurrency: 'USD', totalAssets: 95, holdings: [], accounts: [], fetchedAt: 0 } });
    const r = rule({}, { type: 'portfolio_drawdown', threshold: 0.1 });
    const snapshots = makeSnapshotContext({ [r.id]: { peakValue: 100 } });
    expect(await evaluateRule(r, registry, { now, ...snapshots })).toBeNull();
  });

  it('records a new high and measures subsequent drawdowns from it', async () => {
    let totalAssets = 120;
    const registry = makeRegistry({
      'portfolio.summary': () => ({ baseCurrency: 'USD', totalAssets, holdings: [], accounts: [], fetchedAt: 0 }),
    });
    const r = rule({}, { type: 'portfolio_drawdown', threshold: 0.1 });
    const snapshots = makeSnapshotContext({ [r.id]: { peakValue: 100 } });
    const context = { now, ...snapshots };

    expect(await evaluateRule(r, registry, context)).toBeNull();
    expect(await snapshots.getRuleSnapshot(r.id)).toEqual({ peakValue: 120 });

    totalAssets = 115;
    expect(await evaluateRule(r, registry, context)).toBeNull();
    expect(await snapshots.getRuleSnapshot(r.id)).toEqual({ peakValue: 120 });

    totalAssets = 100;
    const event = await evaluateRule(r, registry, context);
    expect(event?.payload?.drawdown).toBeCloseTo(1 / 6);
    expect(event?.payload?.peak).toBe(120);
  });

  it('returns null when the portfolio is missing', async () => {
    const registry = makeRegistry({});
    const r = rule({}, { type: 'portfolio_drawdown', threshold: 0.1 });
    expect(await evaluateRule(r, registry, { now })).toBeNull();
  });
});

describe('evaluateRule dispatch', () => {
  it('covers every ALERT_RULE_TYPES member without throwing', async () => {
    const types: AlertRule['type'][] = [
      'price_above',
      'price_below',
      'new_news',
      'earnings',
      'rating_change',
      'dividend',
      'position_weight',
      'portfolio_drawdown',
    ];
    const registry = makeRegistry({});
    for (const type of types) {
      const extra =
        type === 'portfolio_drawdown'
          ? { threshold: 0.1 }
          : type === 'earnings'
          ? { horizonDays: 7 }
          : type === 'price_above' || type === 'price_below'
          ? { targetPrice: 100 }
          : {};
      const r = rule({}, { symbol: 'NVDA.US', type, ...extra });
      // Missing capabilities → all return null (never throw).
      expect(await evaluateRule(r, registry, { now })).toBeNull();
    }
  });
});
