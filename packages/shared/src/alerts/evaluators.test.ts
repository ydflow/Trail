import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import type { AlertRule, AlertRuleBase, Quote } from '@finagent/core';
import { parseDividendResponse } from '@finagent/longbridge-tools';
import { evaluateRule } from './evaluators.ts';
import { base, makeRegistry, makeSnapshotContext } from './testing.ts';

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
      it(`renders 2026-06-04 under TZ=${zone}`, () => {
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
        const result = spawnSync(process.execPath, ['-e', script], {
          env: { ...process.env, TZ: zone },
          encoding: 'utf8',
          timeout: 20_000,
        });
        expect(result.error).toBeUndefined();
        expect(result.status).toBe(0);

        const parsed = JSON.parse(result.stdout) as {
          tz: string;
          exDate: number;
          message: string | null;
        };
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
