import { describe, expect, it } from 'bun:test';
import { Type, type TSchema } from '@sinclair/typebox';
import type {
  FinanceCapability,
  Kline,
  NewsItem,
  PortfolioRiskReport,
  PortfolioSnapshot,
  Holding,
  Quote,
} from '@finagent/core';
import { defineCapability } from '../capabilities/define.ts';
import type { CapabilityFetchers } from '../capabilities/fetchers.ts';
import { createResearchEventsCapability } from '../capabilities/manifests/phase-two.ts';
import { createResearchNewsCapability } from '../capabilities/manifests/research-news.ts';
import { createCapabilityRegistry } from '../capabilities/registry.ts';
import { CapabilityExecutor } from '../capabilities/executor.ts';
import {
  PortfolioRiskService,
  type PortfolioRiskSynthesisInput,
  type PortfolioRiskSynthesizer,
} from './service.ts';

const FIXED_NOW = 1786723200000; // 2026-08-13T00:00:00Z
const DAY_MS = 24 * 60 * 60 * 1000;

const emptySchema = Type.Object({});
const symbolSchema = Type.Object({ symbol: Type.String() });
const klineSchema = Type.Object({
  symbol: Type.String(),
  period: Type.Optional(Type.String()),
  limit: Type.Optional(Type.Number()),
});

// ── Test doubles ───────────────────────────────────────────────────────────

function makeCap(
  id: string,
  toolName: string,
  schema: TSchema,
  getData: (input: unknown) => unknown
): FinanceCapability {
  return defineCapability({
    id,
    name: id,
    description: 'test capability',
    category: 'market',
    riskLevel: 'read',
    auth: 'public',
    toolName,
    inputSchema: schema,
    async execute(input, ctx) {
      return {
        data: getData(input),
        provenance: { provider: 'test', fetchedAt: (ctx?.now ?? Date.now)(), stale: false },
      };
    },
  });
}

/**
 * The real `research.events` capability bound to a stub finance calendar, so
 * the tests exercise its actual input contract (required `eventType`, bare
 * `CalendarEvent[]` payload) instead of a hand-rolled look-alike.
 */
function calendarCap(
  events: Array<{ symbol: string; type: string; date: number }>
): FinanceCapability {
  return createResearchEventsCapability({
    getCalendarEvents: async () => events,
  } as unknown as CapabilityFetchers);
}

function makeService(
  capabilities: FinanceCapability[],
  synthesizer?: PortfolioRiskSynthesizer
): PortfolioRiskService {
  return new PortfolioRiskService({
    registry: createCapabilityRegistry(capabilities),
    executor: new CapabilityExecutor({ now: () => FIXED_NOW }),
    synthesizer,
    now: () => FIXED_NOW,
  });
}

function readSymbol(input: unknown): string {
  if (typeof input === 'object' && input !== null && 'symbol' in input && typeof input.symbol === 'string') {
    return input.symbol;
  }
  return '';
}

function holding(symbol: string, overrides: Partial<Holding> = {}): Holding {
  return {
    symbol,
    name: symbol,
    currency: 'USD',
    quantity: 1,
    costPrice: 1,
    marketPrice: 1,
    marketValue: 0,
    unrealizedPnL: 0,
    unrealizedPnLPercent: 0,
    ...overrides,
  };
}

function portfolio(holdings: Holding[], marketValue?: number): PortfolioSnapshot {
  return {
    baseCurrency: 'USD',
    totalAssets: marketValue ?? holdings.reduce((sum, h) => sum + (h.marketValue ?? 0), 0),
    marketValue,
    cash: 0,
    accounts: [],
    holdings,
    fetchedAt: FIXED_NOW,
  };
}

function quote(symbol: string, lastPrice: number): Quote {
  return {
    symbol,
    lastPrice,
    change: 0,
    changePercent: 0,
    volume: 0,
    timestamp: 0,
    high: lastPrice,
    low: lastPrice,
    open: lastPrice,
    prevClose: lastPrice,
  };
}

function flatKlines(symbol: string, high: number, close: number): Kline[] {
  return Array.from({ length: 25 }, (_, i) => ({
    symbol,
    timestamp: FIXED_NOW + i,
    open: close,
    high,
    low: close,
    close,
    volume: 1,
  }));
}

/** Distinct ids per item; `extra` lets a case flag an untrustworthy timestamp. */
function news(
  symbol: string,
  timestampsSec: number[],
  extra: Partial<NewsItem> = {}
): NewsItem[] {
  return timestampsSec.map((ts, i) => ({
    id: `${symbol}-${i}`,
    title: 'News',
    summary: '',
    url: '',
    timestamp: ts,
    symbols: [symbol],
    ...extra,
  }));
}

/** The real `research.news` capability bound to a stub `getNews`. */
function newsCap(items: NewsItem[]): FinanceCapability {
  return createResearchNewsCapability({
    getNews: async () => items,
  } as unknown as CapabilityFetchers);
}

const summaryCap = (data: PortfolioSnapshot) =>
  makeCap('portfolio.summary', 'get_portfolio', emptySchema, () => data);
const positionsCap = (data: Holding[]) =>
  makeCap('portfolio.positions', 'get_positions', emptySchema, () => data);
const quoteCap = (price = 10) =>
  makeCap('market.quote', 'get_quote', symbolSchema, (input) => quote(readSymbol(input), price));

// ── Tests ──────────────────────────────────────────────────────────────────

describe('PortfolioRiskService allocation + concentration', () => {
  it('computes allocation weights and concentration from a portfolio', async () => {
    const data = portfolio([
      holding('AAA.US', { marketValue: 400 }),
      holding('BBB.US', { marketValue: 300 }),
      holding('CCC.US', { marketValue: 200 }),
      holding('DDD.US', { marketValue: 100 }),
    ]);
    const service = makeService([summaryCap(data), positionsCap(data.holdings), quoteCap()]);

    const report = await service.analyze();

    expect(report.allocation.map((a) => a.symbol)).toEqual([
      'AAA.US',
      'BBB.US',
      'CCC.US',
      'DDD.US',
    ]);
    expect(report.allocation[0].weight).toBeCloseTo(0.4, 5);
    expect(report.concentration.top1Weight).toBeCloseTo(0.4, 5);
    expect(report.concentration.top5Weight).toBeCloseTo(1.0, 5);
    expect(report.concentration.herfindahl).toBeCloseTo(0.3, 5);
  });

  it('derives market value from the quote when positions lack it', async () => {
    const service = makeService([
      summaryCap({ baseCurrency: "USD", accounts: [], holdings: [], fetchedAt: 0 }),
      positionsCap([holding('AAA.US', { quantity: 10, marketValue: 0 })]),
      quoteCap(12),
    ]);

    const report = await service.analyze();

    expect(report.allocation).toHaveLength(1);
    expect(report.allocation[0].marketValue).toBeCloseTo(120, 5);
  });
});

describe('PortfolioRiskService symbol held in several rows', () => {
  const analyze = (holdings: Holding[], capabilities: FinanceCapability[] = []) =>
    makeService([summaryCap(portfolio(holdings, 1000)), ...capabilities]).analyze();
  const rows = [
    holding('AAA.US', { marketValue: 200 }),
    holding('BBB.US', { marketValue: 240 }),
    holding(' aaa.us', { marketValue: 200 }),
  ];

  it('weighs the rows together, whatever their order', async () => {
    for (const holdings of [rows, [rows[1], rows[0], rows[2]]]) {
      const report = await analyze(holdings);
      expect(report.allocation).toEqual([
        { symbol: 'AAA.US', marketValue: 400, weight: 0.4 },
        { symbol: 'BBB.US', marketValue: 240, weight: 0.24 },
      ]);
      expect(report.concentration.top1Weight).toBeCloseTo(0.4, 5);
      expect(report.concentration.herfindahl).toBeCloseTo(0.2176, 5);
      expect(report.signals.map((s) => [s.kind, s.severity, s.symbol])).toEqual([
        ['concentration', 'high', undefined],
        ['large_position', 'high', 'AAA.US'],
        ['large_position', 'medium', 'BBB.US'],
      ]);
      expect(report.summary).toContain('Portfolio holds 2 positions');
    }
  });

  it('uses the normalized symbol, whichever row comes first', async () => {
    const events = [{ symbol: 'AAA.US', type: 'financial', date: (FIXED_NOW + DAY_MS) / 1000 }];
    for (const holdings of [rows, [rows[2], rows[1], rows[0]]]) {
      const report = await analyze(holdings, [calendarCap(events)]);
      expect(report.allocation.map((a) => a.symbol)).toEqual(['AAA.US', 'BBB.US']);
      expect(report.signals.some((s) => s.kind === 'upcoming_earnings')).toBe(true);
    }
  });

  it('reports one drawdown per symbol', async () => {
    const report = await analyze(rows, [
      makeCap('market.kline', 'get_kline', klineSchema, (input) => flatKlines(readSymbol(input), 100, 60)),
    ]);
    expect(report.signals.filter((s) => s.kind === 'drawdown').map((s) => s.symbol)).toEqual(['AAA.US', 'BBB.US']);
  });

  it('gives no weight when one of the rows has no comparable value', async () => {
    const report = await analyze([...rows, holding('AAA.US', { currency: 'HKD', marketValue: 800 })]);
    expect(report.allocation.map((a) => a.symbol)).toEqual(['BBB.US']);
    expect(report.unvalued).toEqual(['AAA.US']);
  });

  it('adds nothing for a row that is worth nothing', async () => {
    const report = await analyze([...rows, holding('AAA.US', { quantity: 0 })]);
    expect(report.allocation[0]).toEqual({ symbol: 'AAA.US', marketValue: 400, weight: 0.4 });
    expect(report.unvalued).toBeUndefined();
  });
});

describe('PortfolioRiskService mixed currencies', () => {
  const mixed = (b: Partial<Holding>, overrides: Partial<PortfolioSnapshot> = {}) => {
    const data: PortfolioSnapshot = {
      ...portfolio(
        [
          holding('600519.SH', { currency: 'CNY', marketValue: 200 }),
          holding('00700.HK', { currency: 'HKD', quantity: 20, marketValue: 8000, ...b }),
        ],
        1000
      ),
      baseCurrency: 'CNY',
      ...overrides,
    };
    return makeService([summaryCap(data), positionsCap(data.holdings), quoteCap(400)]).analyze();
  };

  it('weighs a converted position in the base currency', async () => {
    const report = await mixed({ marketValueBase: 800 });
    expect(report.allocation).toEqual([
      { symbol: '00700.HK', marketValue: 800, weight: 0.8 },
      { symbol: '600519.SH', marketValue: 200, weight: 0.2 },
    ]);
    expect(report.unvalued).toBeUndefined();
    expect(report.summary).not.toContain('No weight for');
  });

  it.each([
    ['missing', undefined],
    ['zero beside a real HKD value', 0],
    ['negative', -800],
    ['not a number', Number.NaN],
  ])('reports a gap instead of mixing currencies when the conversion is %s', async (_, marketValueBase) => {
    const report = await mixed({ marketValueBase });
    expect(report.allocation).toEqual([{ symbol: '600519.SH', marketValue: 200, weight: 0.2 }]);
    expect(report.concentration.top1Weight).toBeCloseTo(0.2, 5);
    expect(report.signals.map((s) => [s.kind, s.symbol])).toEqual([['large_position', '600519.SH']]);
    expect(report.unvalued).toEqual(['00700.HK']);
    expect(report.summary).toContain('No weight for 00700.HK');
  });

  it('does not derive a weight from a quote in another currency', async () => {
    const report = await mixed({ marketValue: undefined });
    expect(report.allocation.map((a) => a.symbol)).toEqual(['600519.SH']);
    expect(report.unvalued).toEqual(['00700.HK']);
  });

  it('states the gap after an agent-written summary too', async () => {
    const data = portfolio([holding('00700.HK', { currency: 'HKD', marketValue: 8000 })], 1000);
    const report = await makeService([summaryCap(data)], async () => 'All good.').analyze();
    expect(report.summary).toStartWith('All good. No weight for 00700.HK');
  });

  it('treats a position without a currency as unknown', async () => {
    expect((await mixed({ currency: undefined })).unvalued).toEqual(['00700.HK']);
  });

  it('keeps a position that is really worth nothing out of the gap', async () => {
    for (const worthless of [{ quantity: 0 }, { marketValue: 0, marketValueBase: 0 }]) {
      const report = await mixed(worthless);
      expect(report.allocation.map((a) => a.symbol)).toEqual(['600519.SH']);
      expect(report.unvalued).toBeUndefined();
    }
  });

  it('compares holdings with each other when only their shared currency is known', async () => {
    const report = await mixed(
      { currency: 'cny', marketValue: 600 },
      { baseCurrency: undefined, marketValue: 123456 }
    );
    expect(report.allocation.map((a) => a.weight)).toEqual([0.75, 0.25]);
  });

  describe('without a reported base currency', () => {
    const analyze = (holdings: Holding[], capabilities: FinanceCapability[] = []) =>
      makeService([summaryCap({ ...portfolio(holdings, 5000), baseCurrency: undefined }), ...capabilities]).analyze();
    const hk = (symbol: string, overrides: Partial<Holding>) => holding(symbol, { currency: 'HKD', quantity: 10, ...overrides });

    it('weighs holdings in one currency by their own values when only one is converted', async () => {
      const report = await analyze([
        hk('A.HK', { marketValue: 780, marketValueBase: 100 }),
        hk('B.HK', { marketValue: 780 }),
      ]);
      expect(report.allocation).toEqual([
        { symbol: 'A.HK', marketValue: 780, weight: 0.5 },
        { symbol: 'B.HK', marketValue: 780, weight: 0.5 },
      ]);
      expect(report.unvalued).toBeUndefined();
      expect(report.summary).not.toContain('No weight for');
    });

    it('uses the converted values when every holding has one but not its own', async () => {
      const report = await analyze([
        hk('A.HK', { marketValue: 2340, marketValueBase: 300 }),
        hk('B.HK', { marketValue: undefined, marketValueBase: 100 }),
      ]);
      expect(report.allocation.map((a) => [a.marketValue, a.weight])).toEqual([[300, 0.75], [100, 0.25]]);
    });

    it('reports a gap when neither kind of value covers every holding', async () => {
      const report = await analyze([
        hk('A.HK', { marketValue: 780 }),
        hk('B.HK', { marketValue: undefined, marketValueBase: 100 }),
      ]);
      expect(report.allocation).toEqual([{ symbol: 'A.HK', marketValue: 780, weight: 1 }]);
      expect(report.unvalued).toEqual(['B.HK']);
      expect(report.summary).toContain('No weight for B.HK');
    });

    it('weighs holdings in different currencies only by converted values', async () => {
      const report = await analyze([
        hk('A.HK', { marketValue: 780, marketValueBase: 100 }),
        holding('B.US', { marketValue: 300, marketValueBase: 300 }),
        holding('C.US', { marketValue: 500 }),
      ]);
      expect(report.allocation.map((a) => [a.symbol, a.marketValue, a.weight])).toEqual([['B.US', 300, 0.75], ['A.HK', 100, 0.25]]);
      expect(report.unvalued).toEqual(['C.US']);
    });
  });

  it.each([
    ['another currency', 'HKD', undefined],
    ['the base currency', 'USD', undefined],
    ['the base currency, with a quote of 0', 'USD', 0],
  ])('reports a held position with a converted 0 and no own value as unknown (%s)', async (_, currency, price) => {
    const data = portfolio([
      holding('A.US', { marketValue: 500 }),
      holding('B', { currency, quantity: 10, marketValue: undefined, marketValueBase: 0 }),
    ], 500);
    const report = await makeService([summaryCap(data), ...(price === undefined ? [] : [quoteCap(price)])]).analyze();
    expect(report.allocation).toEqual([{ symbol: 'A.US', marketValue: 500, weight: 1 }]);
    expect(report.unvalued).toEqual(['B']);
    expect(report.summary).toContain('No weight for B:');
  });

  it('says why no weights are available when nothing can be valued', async () => {
    const data = {
      ...portfolio([holding('00700.HK', { currency: 'HKD', marketValue: 8000 })], 1000),
      baseCurrency: 'CNY',
    };
    const report = await makeService([summaryCap(data)]).analyze();
    expect(report.allocation).toEqual([]);
    expect(report.summary).toContain('Portfolio weights could not be computed. No weight for 00700.HK');
  });

  it('still watches earnings and drawdowns of a position without a weight', async () => {
    const data = { ...portfolio([holding('00700.HK', { currency: 'HKD', marketValue: 8000 })], 1000), baseCurrency: 'CNY' };
    const report = await makeService([
      summaryCap(data),
      makeCap('market.kline', 'get_kline', klineSchema, (input) => flatKlines(readSymbol(input), 100, 60)),
      calendarCap([{ symbol: '00700.HK', type: 'financial', date: (FIXED_NOW + DAY_MS) / 1000 }]),
    ]).analyze();
    expect(report.signals.map((s) => s.kind)).toEqual(['upcoming_earnings', 'drawdown']);
  });
});

describe('PortfolioRiskService partial data', () => {
  it('excludes a position whose quote is missing and records the failure', async () => {
    const service = makeService([
      summaryCap({ baseCurrency: "USD", accounts: [], holdings: [], fetchedAt: 0 }),
      positionsCap([
        holding('AAA.US', { quantity: 10, marketValue: 0 }),
        holding('BAD.US', { quantity: 5, marketValue: 0 }),
      ]),
      makeCap('market.quote', 'get_quote', symbolSchema, (input) => {
        const symbol = readSymbol(input);
        if (symbol === 'BAD.US') throw new Error('quote unavailable');
        return quote(symbol, 10);
      }),
    ]);

    const report = await service.analyze();

    expect(report.allocation.map((a) => a.symbol)).toEqual(['AAA.US']);
    expect(report.allocation[0].marketValue).toBeCloseTo(100, 5);
    expect(
      report.capabilityRuns.some((r) => r.capabilityId === 'market.quote' && r.status === 'failed')
    ).toBe(true);
  });

  it('skips the earnings signal and notes a missing research.events capability', async () => {
    const data = portfolio([holding('AAA.US', { marketValue: 100 })]);
    const service = makeService([summaryCap(data), positionsCap(data.holdings)]);

    const report = await service.analyze();

    expect(report.signals.some((s) => s.kind === 'upcoming_earnings')).toBe(false);
    expect(
      report.capabilityRuns.some(
        (r) => r.capabilityId === 'research.events' && r.status === 'unavailable'
      )
    ).toBe(true);
  });
});

describe('PortfolioRiskService signals', () => {
  it('flags high concentration when the top position exceeds 30%', async () => {
    const data = portfolio([
      holding('AAA.US', { marketValue: 40 }),
      holding('BBB.US', { marketValue: 30 }),
      holding('CCC.US', { marketValue: 30 }),
    ]);
    const service = makeService([summaryCap(data), positionsCap(data.holdings), quoteCap()]);

    const report = await service.analyze();

    expect(report.signals.find((s) => s.kind === 'concentration')?.severity).toBe('high');
  });

  it('emits an earnings signal only when an event falls within the 7-day horizon', async () => {
    const data = portfolio([holding('AAA.US', { marketValue: 100 })]);
    const seconds = (deltaMs: number) => (FIXED_NOW + deltaMs) / 1000;

    const within = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      calendarCap([{ symbol: 'AAA.US', type: 'financial', date: seconds(3 * DAY_MS) }]),
    ]);
    expect((await within.analyze()).signals.some((s) => s.kind === 'upcoming_earnings')).toBe(true);

    const outside = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      calendarCap([{ symbol: 'AAA.US', type: 'financial', date: seconds(30 * DAY_MS) }]),
    ]);
    expect((await outside.analyze()).signals.some((s) => s.kind === 'upcoming_earnings')).toBe(false);
  });

  it('batches research.events by 10 held symbols and reads the bare event array', async () => {
    const holdings = Array.from({ length: 12 }, (_, i) => holding(`AAA${i}.US`, { marketValue: 10 }));
    const data = portfolio(holdings);
    const service = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      calendarCap([{ symbol: 'AAA3.US', type: 'financial', date: (FIXED_NOW + DAY_MS) / 1000 }]),
    ]);

    const report = await service.analyze();

    expect(
      report.capabilityRuns.filter((run) => run.capabilityId === 'research.events' && run.status === 'success')
    ).toHaveLength(2);
    expect(report.signals.some((s) => s.kind === 'upcoming_earnings')).toBe(true);
  });

  it('applies drawdown thresholds (high >35%, medium >20%, none otherwise)', async () => {
    const data = portfolio([holding('AAA.US', { marketValue: 100 })]);
    const klineCap = (high: number, close: number) =>
      makeCap('market.kline', 'get_kline', klineSchema, (input) =>
        flatKlines(readSymbol(input), high, close)
      );

    const sharp = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      klineCap(100, 60),
    ]);
    expect((await sharp.analyze()).signals.find((s) => s.kind === 'drawdown')?.severity).toBe('high');

    const moderate = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      klineCap(100, 75),
    ]);
    expect((await moderate.analyze()).signals.find((s) => s.kind === 'drawdown')?.severity).toBe(
      'medium'
    );

    const healthy = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      klineCap(100, 90),
    ]);
    expect((await healthy.analyze()).signals.some((s) => s.kind === 'drawdown')).toBe(false);
  });

  describe('drawdown bars', () => {
    const DAY_SECONDS = 86_400;
    const now = FIXED_NOW / 1000;
    /** 20 daily bars of AAA.US that end a day before `now`: high 100, close 98. */
    const bars: Kline[] = flatKlines('AAA.US', 100, 98)
      .slice(0, 20)
      .map((bar, i) => ({ ...bar, timestamp: now - (20 - i) * DAY_SECONDS }));
    const extra: Kline = { ...bars[19], timestamp: now - 3600, high: 500 };

    const drawdowns = async (rows: Kline[]) => {
      const data = portfolio([holding('AAA.US', { marketValue: 100 })]);
      const report = await makeService([
        summaryCap(data),
        positionsCap(data.holdings),
        quoteCap(),
        makeCap('market.kline', 'get_kline', klineSchema, () => rows),
      ]).analyze();
      return report.signals.filter((s) => s.kind === 'drawdown');
    };

    it('ignores bars of another symbol and bars without a trustworthy time', async () => {
      expect(await drawdowns(bars)).toEqual([]);
      const invalid: Kline[] = [
        { ...extra, symbol: 'BBB.US' },
        { ...extra, timestampUnverified: true },
        { ...extra, timestamp: Number.NaN },
        { ...extra, timestamp: Number.POSITIVE_INFINITY },
        { ...extra, timestamp: 8_640_000_000_001 },
        { ...extra, timestamp: 0 },
      ];
      for (const row of invalid) {
        expect(await drawdowns([row, ...bars])).toEqual([]);
        expect(await drawdowns([...bars, row])).toEqual([]);
        expect(await drawdowns([row])).toEqual([]);
      }
    });

    it('still reports a real fall, whatever the order of the bars', async () => {
      const fall: Kline = { ...extra, high: 100, low: 48, close: 48 };
      const rows = [fall, ...bars, { ...extra, symbol: 'BBB.US' }];
      for (const input of [rows, [...rows].reverse()]) {
        const [signal, ...rest] = await drawdowns(input);
        expect(rest).toEqual([]);
        expect(signal.severity).toBe('high');
        expect(signal.detail).toContain('52.0%');
      }
    });

    it('takes the latest 20 valid bars after dropping the others', async () => {
      // The peak is the oldest of the 20 valid bars. Unusable newer rows must not push it out.
      const peak = [{ ...bars[0], high: 200 }, ...bars.slice(1)];
      const noise = bars.map((bar) => ({ ...bar, symbol: 'BBB.US', timestamp: bar.timestamp + 60 }));
      const [signal] = await drawdowns([...noise, ...peak]);
      expect(signal.detail).toContain('51.0%');

      // One more valid day moves the peak out of the window.
      expect(await drawdowns([...noise, ...peak, { ...bars[19], timestamp: now - 3600 }])).toEqual([]);
    });

    it('keeps the signals of the other holdings', async () => {
      const data = portfolio([
        holding('AAA.US', { marketValue: 60 }),
        holding('CCC.US', { marketValue: 40 }),
      ]);
      const analyze = async (rows: Kline[]) =>
        (
          await makeService([
            summaryCap(data),
            positionsCap(data.holdings),
            quoteCap(),
            makeCap('market.kline', 'get_kline', klineSchema, (input) =>
              readSymbol(input) === 'AAA.US' ? rows : flatKlines('CCC.US', 100, 60)
            ),
          ]).analyze()
        ).signals;

      const clean = await analyze(bars);
      expect(clean.filter((s) => s.kind === 'drawdown').map((s) => s.symbol)).toEqual(['CCC.US']);
      expect(await analyze([{ ...extra, symbol: 'CCC.US' }, ...bars])).toEqual(clean);
    });
  });

  it('uses the chronologically latest bar when kline results are unordered', async () => {
    const data = portfolio([holding('AAA.US', { marketValue: 100 })]);
    const bars = Array.from({ length: 21 }, (_, index) => ({
      symbol: 'AAA.US',
      timestamp: FIXED_NOW + index,
      open: 95,
      high: 100,
      low: 55,
      close: index === 20 ? 95 : 60,
      volume: 1,
    }));
    const unordered = [bars[20], ...bars.slice(0, 20)];
    const service = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      makeCap('market.kline', 'get_kline', klineSchema, () => unordered),
    ]);

    expect((await service.analyze()).signals.some((s) => s.kind === 'drawdown')).toBe(false);
  });

  it('emits sector exposure only when profile data includes a sector', async () => {
    const data = portfolio([
      holding('AAA.US', { marketValue: 60 }),
      holding('BBB.US', { marketValue: 40 }),
    ]);

    const withSector = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      makeCap('company.profile', 'get_company_profile', symbolSchema, (input) => {
        const symbol = readSymbol(input);
        return { symbol, name: symbol, sector: 'Technology' };
      }),
    ]);
    expect((await withSector.analyze()).signals.some((s) => s.kind === 'sector_exposure')).toBe(
      true
    );

    const noSector = makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      makeCap('company.profile', 'get_company_profile', symbolSchema, (input) => ({
        symbol: readSymbol(input),
        name: 'X',
      })),
    ]);
    expect((await noSector.analyze()).signals.some((s) => s.kind === 'sector_exposure')).toBe(false);
  });
});

describe('PortfolioRiskService news exposure', () => {
  const SYMBOL = '600519.SH';
  // NewsItem.timestamp is epoch seconds; the report clock (FIXED_NOW) is epoch ms.
  const sec = (deltaMs: number) => (FIXED_NOW + deltaMs) / 1000;
  const validThree = () => news(SYMBOL, [sec(0), sec(-60_000), sec(-120_000)]);

  function newsService(items: NewsItem[]): PortfolioRiskService {
    const data = portfolio([holding(SYMBOL, { marketValue: 100 })]);
    return makeService([
      summaryCap(data),
      positionsCap(data.holdings),
      quoteCap(),
      newsCap(items),
    ]);
  }

  async function newsSignal(items: NewsItem[]) {
    const report = await newsService(items).analyze();
    return { report, signal: report.signals.find((s) => s.kind === 'news_exposure') };
  }

  it('counts only trustworthy news published within [now - 7d, now]', async () => {
    // Three valid items (at report time, 1 and 2 minutes before) → 3, low.
    const three = await newsSignal(validThree());
    expect(three.signal?.severity).toBe('low');
    expect(three.signal?.detail).toContain('3 recent news items');

    // A future item (1s after the report time) must not be counted.
    const future = await newsSignal(news(SYMBOL, [sec(0), sec(-60_000), sec(-120_000), sec(1000)]));
    expect(future.signal?.severity).toBe('low');
    expect(future.signal?.detail).toContain('3 recent news items');

    // An item with an unverified timestamp must not be counted either.
    const unverified = await newsSignal([
      ...validThree(),
      ...news(SYMBOL, [sec(0)], { id: 'unverified', timestampUnverified: true }),
    ]);
    expect(unverified.signal?.severity).toBe('low');
    expect(unverified.signal?.detail).toContain('3 recent news items');

    // Four valid items still escalate to medium.
    const four = await newsSignal(news(SYMBOL, [sec(0), sec(-60_000), sec(-120_000), sec(-180_000)]));
    expect(four.signal?.severity).toBe('medium');
    expect(four.signal?.detail).toContain('4 recent news items');
  });

  it('generates no news signal when every timestamp is invalid', async () => {
    const unverifiedOnly = await newsSignal(
      news(SYMBOL, [sec(0)], { timestampUnverified: true })
    );
    expect(unverifiedOnly.signal).toBeUndefined();

    // Non-finite timestamps are not trustworthy publish times either.
    const nonFinite = await newsSignal(news(SYMBOL, [Infinity, NaN]));
    expect(nonFinite.signal).toBeUndefined();

    // Other risk signals are untouched by the news filter.
    expect(unverifiedOnly.report.signals.map((s) => s.kind)).toEqual([
      'concentration',
      'large_position',
    ]);
  });

  it('treats the 7-day window and report time as inclusive bounds (fixed clock)', async () => {
    const atLowerBound = await newsSignal(news(SYMBOL, [sec(-7 * DAY_MS)]));
    expect(atLowerBound.signal?.severity).toBe('low');
    expect(atLowerBound.signal?.detail).toContain('1 recent news item');

    const beforeLowerBound = await newsSignal(news(SYMBOL, [sec(-7 * DAY_MS - 1000)]));
    expect(beforeLowerBound.signal).toBeUndefined();

    const atReportTime = await newsSignal(news(SYMBOL, [sec(0)]));
    expect(atReportTime.signal?.severity).toBe('low');

    const afterReportTime = await newsSignal(news(SYMBOL, [sec(1000)]));
    expect(afterReportTime.signal).toBeUndefined();
  });
});

describe('PortfolioRiskService news shared by several holdings', () => {
  const AAA = 'AAA.US';
  const BBB = 'BBB.US';

  function article(id: unknown, secondsAgo: number, extra: Partial<NewsItem> = {}): NewsItem {
    return {
      id: id as string,
      title: 'Same headline',
      summary: '',
      url: `https://example.com/news/${String(id)}`,
      timestamp: FIXED_NOW / 1000 - secondsAgo,
      symbols: [AAA, BBB],
      ...extra,
    };
  }

  /** The signal when AAA.US and BBB.US return these items, whichever holding comes first. */
  async function sharedNewsSignal(
    aaa: NewsItem[],
    bbb: NewsItem[],
    providerOf: (symbol: string) => string = () => 'longbridge'
  ) {
    const bySymbol = new Map([[AAA, aaa], [BBB, bbb]]);
    const capability = createResearchNewsCapability({
      getNews: async (symbol: string) => bySymbol.get(symbol) ?? [],
    } as unknown as CapabilityFetchers);
    const fromProvider: FinanceCapability = {
      ...(capability as FinanceCapability),
      execute: async (input, ctx) => {
        const result = await (capability as FinanceCapability).execute(input, ctx);
        const provenance = { ...result.provenance, providerId: providerOf(readSymbol(input)) };
        return { ...result, provenance };
      },
    };

    const signals = [];
    for (const order of [[AAA, BBB], [BBB, AAA]]) {
      const data = portfolio(order.map((symbol) => holding(symbol, { marketValue: 100 })));
      const report = await makeService([
        summaryCap(data),
        positionsCap(data.holdings),
        quoteCap(),
        fromProvider,
      ]).analyze();
      signals.push(report.signals.find((s) => s.kind === 'news_exposure'));
    }
    expect(signals[1]).toEqual(signals[0]);
    return signals[0];
  }

  it('counts an article once when two holdings return it', async () => {
    const both = [article('1', 30), article('2', 120)];

    const oneHolding = await sharedNewsSignal(both, []);
    expect(oneHolding?.severity).toBe('low');
    expect(oneHolding?.detail).toContain('2 recent news items');

    expect(await sharedNewsSignal(both, both)).toEqual(oneHolding);
  });

  it('keeps different articles with the same headline apart', async () => {
    const signal = await sharedNewsSignal(
      [article('1', 30), article('2', 120)],
      [article('3', 30), article('4', 120)]
    );
    expect(signal?.severity).toBe('medium');
    expect(signal?.detail).toContain('4 recent news items');
  });

  it('does not let an untrusted copy hide a valid one', async () => {
    const untrustedCopies = [
      article('1', 30, { timestampUnverified: true }),
      article('1', -60),
      article('1', (8 * DAY_MS) / 1000),
    ];
    for (const copy of untrustedCopies) {
      const signal = await sharedNewsSignal([copy], [article('1', 30)]);
      expect(signal?.detail).toContain('1 recent news item ');
    }
  });

  it('does not merge articles that have no id', async () => {
    // parseNewsResponse turns a missing id into the string 'undefined' or 'null'.
    for (const id of ['', ' ', 'undefined', 'null', undefined]) {
      const signal = await sharedNewsSignal([article(id, 30)], [article(id, 120)]);
      expect(signal?.detail).toContain('2 recent news items');
    }
  });

  it('does not merge the same id from two sources', async () => {
    const signal = await sharedNewsSignal([article('1', 30)], [article('1', 30)], (symbol) =>
      symbol === AAA ? 'source-a' : 'source-b'
    );
    expect(signal?.detail).toContain('2 recent news items');
  });
});

describe('PortfolioRiskService synthesizer + failure isolation', () => {
  it('delegates the summary to the injected synthesizer', async () => {
    const data = portfolio([holding('AAA.US', { marketValue: 100 })]);
    let captured: PortfolioRiskSynthesisInput | undefined;
    const synthesizer: PortfolioRiskSynthesizer = async (input) => {
      captured = input;
      return 'agent summary';
    };

    const report = await makeService(
      [summaryCap(data), positionsCap(data.holdings), quoteCap()],
      synthesizer
    ).analyze();

    expect(report.summary).toBe('agent summary');
    expect(captured?.allocation).toHaveLength(1);
    expect(captured?.capabilityRuns.length).toBeGreaterThan(0);
    expect(captured?.signals.length).toBeGreaterThan(0);
  });

  it('isolates a failing capability and still produces a report', async () => {
    const data = portfolio([holding('AAA.US', { marketValue: 100 })]);
    const service = makeService([
      makeCap('portfolio.summary', 'get_portfolio', emptySchema, () => {
        throw new Error('summary boom');
      }),
      positionsCap(data.holdings),
      quoteCap(),
    ]);

    const report = await service.analyze();

    expect(report.allocation.map((a) => a.symbol)).toEqual(['AAA.US']);
    expect(
      report.capabilityRuns.some(
        (r) => r.capabilityId === 'portfolio.summary' && r.status === 'failed'
      )
    ).toBe(true);
  });

  it('produces an empty-but-valid report when no position data is available', async () => {
    const service = makeService([]);

    const report = await service.analyze();

    expect(report.allocation).toEqual([]);
    expect(report.concentration.top1Weight).toBe(0);
    expect(report.signals).toEqual([]);
    expect(report.summary).toContain('no position data');
    expect(
      report.capabilityRuns.some(
        (r) => r.capabilityId === 'portfolio.summary' && r.status === 'unavailable'
      )
    ).toBe(true);
  });
});
