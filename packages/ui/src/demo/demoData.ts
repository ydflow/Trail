import type { TFunction } from 'i18next';
import type {
  CalendarEvent,
  Holding,
  PortfolioAccount,
  PortfolioSnapshot,
  Quote,
  ScreeningCandidate,
} from '@finagent/core';
import type { DailyBrief } from '../client/automation';
import type { MarketPulseSnapshot } from '../client/pulse';

/**
 * Built-in sample ("demo") content.
 *
 * Used as the default display data when the app is NOT connected to a live
 * market-data provider (LongBridge/Massive) or an LLM runtime. Every surface
 * that falls back to this data MUST render a `DemoBadge` ("Sample data") so
 * sample content is never mistaken for live data. The portfolio and market
 * pulse share one set of mainland sample prices.
 *
 * Pure data + pure functions: no client calls, no clock writes — the only
 * time-dependence is relative event/brief timestamps so demo content never
 * looks stale.
 */

/** Round to 2 decimals without float drift. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Keep prices in sync with the offline agent's demo-market-data.ts. */
interface DemoQuoteSpec {
  lastPrice: number;
  changePercent: number;
  volume: number;
}

const DEMO_QUOTE_SPECS: Record<string, DemoQuoteSpec> = {
  '600519.SH': { lastPrice: 1439.1, changePercent: 1.26, volume: 3_270_000 },
  '300750.SZ': { lastPrice: 292.56, changePercent: -0.83, volume: 12_600_000 },
  '600276.SH': { lastPrice: 56.09, changePercent: 2.15, volume: 32_100_000 },
  '688981.SH': { lastPrice: 93.38, changePercent: -1.32, volume: 28_700_000 },
  // Existing sample prices remain available for explicitly selected US symbols.
  'AAPL.US': { lastPrice: 189.43, changePercent: 1.2, volume: 52_400_000 },
  'TSLA.US': { lastPrice: 175.22, changePercent: -2.1, volume: 98_100_000 },
  'NVDA.US': { lastPrice: 880.12, changePercent: 4.2, volume: 41_300_000 },
  'MSFT.US': { lastPrice: 412.6, changePercent: 1.8, volume: 22_700_000 },
  'AMZN.US': { lastPrice: 132.45, changePercent: 0.8, volume: 38_900_000 },
  'GOOGL.US': { lastPrice: 138.9, changePercent: -1.2, volume: 26_500_000 },
  'META.US': { lastPrice: 318.65, changePercent: -0.5, volume: 14_800_000 },
};

/** True when the symbol has built-in sample data. */
export function hasDemoQuote(symbol: string): boolean {
  return symbol != null && Object.prototype.hasOwnProperty.call(DEMO_QUOTE_SPECS, symbol);
}

/**
 * A sample `Quote` for the symbol, or `null` when none exists. `timestamp` is
 * "now" (epoch seconds) so freshness lines never read as stale.
 */
export function demoQuote(symbol: string, nowMs: number = Date.now()): Quote | null {
  const spec = DEMO_QUOTE_SPECS[symbol];
  if (spec == null) return null;
  const prevClose = round2(spec.lastPrice / (1 + spec.changePercent / 100));
  const change = round2(spec.lastPrice - prevClose);
  const open = round2(prevClose * 1.002);
  return {
    symbol,
    lastPrice: spec.lastPrice,
    change,
    changePercent: spec.changePercent,
    volume: spec.volume,
    timestamp: Math.floor(nowMs / 1000),
    high: round2(Math.max(spec.lastPrice, open) * 1.004),
    low: round2(Math.min(spec.lastPrice, open) * 0.995),
    open,
    prevClose,
  };
}

interface DemoHoldingSpec {
  symbol: string;
  name: string;
  quantity: number;
  costPrice: number;
}

const DEMO_HOLDING_SPECS: DemoHoldingSpec[] = [
  { symbol: '600519.SH', name: '贵州茅台', quantity: 100, costPrice: 1350.2 },
  { symbol: '300750.SZ', name: '宁德时代', quantity: 400, costPrice: 305.33 },
  { symbol: '600276.SH', name: '恒瑞医药', quantity: 1800, costPrice: 48.12 },
  { symbol: '688981.SH', name: '中芯国际', quantity: 800, costPrice: 98.18 },
];

const DEMO_CASH = 23_500;

/** The same CNY quotes supply holdings, market values and daily P&L. */
export function demoPortfolioSnapshot(nowMs: number = Date.now()): PortfolioSnapshot {
  const holdings: Holding[] = DEMO_HOLDING_SPECS.map((spec) => {
    const quote = demoQuote(spec.symbol, nowMs)!;
    const marketValue = round2(quote.lastPrice * spec.quantity);
    const cost = round2(spec.costPrice * spec.quantity);
    const pnl = round2(marketValue - cost);
    return {
      symbol: spec.symbol,
      name: spec.name,
      currency: 'CNY',
      quantity: spec.quantity,
      availableQuantity: spec.quantity,
      costPrice: spec.costPrice,
      marketPrice: quote.lastPrice,
      marketValue,
      marketValueBase: marketValue,
      unrealizedPnL: pnl,
      unrealizedPnLPercent: round2(pnl / cost * 100),
      prevClose: quote.prevClose,
    };
  });

  const marketValue = round2(holdings.reduce((sum, holding) => sum + (holding.marketValue ?? 0), 0));
  const totalPnL = round2(holdings.reduce((sum, holding) => sum + (holding.unrealizedPnL ?? 0), 0));
  const todayPnL = round2(
    holdings.reduce(
      (sum, holding) => sum + ((holding.marketPrice ?? 0) - (holding.prevClose ?? 0)) * (holding.quantity ?? 0),
      0,
    ),
  );
  const totalAssets = round2(marketValue + DEMO_CASH);

  const account: PortfolioAccount = {
    id: 'demo-account',
    name: 'Sample Account',
    market: 'CN',
    currency: 'CNY',
    netAssets: totalAssets,
    marketValue,
    cash: DEMO_CASH,
    pnl: totalPnL,
    todayPnL,
  };

  return {
    baseCurrency: 'CNY',
    totalAssets,
    marketValue,
    cash: DEMO_CASH,
    totalPnL,
    todayPnL,
    riskLevel: 'Medium',
    accounts: [account],
    holdings,
    fetchedAt: nowMs,
    marketTime: nowMs,
  };
}

/** A future local date+offset as epoch seconds. */
function futureDate(daysFromNow: number, hour: number, minute: number, nowMs: number = Date.now()): Date {
  const date = new Date(nowMs);
  date.setDate(date.getDate() + daysFromNow);
  date.setHours(hour, minute, 0, 0);
  return date;
}

/** `YYYY-MM-DD` in local time. */
function localDateKey(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Sample upcoming calendar events (always strictly in the future relative to
 * `nowMs`, so `mapUpcomingEvents` keeps them).
 */
export function demoCalendarEvents(t: TFunction, nowMs: number = Date.now()): CalendarEvent[] {
  const earnings = futureDate(2, 17, 0, nowMs);
  const cpi = futureDate(4, 9, 30, nowMs);
  const lpr = futureDate(6, 9, 0, nowMs);
  return [
    {
      id: 'demo-event-600519-earnings',
      date: Math.floor(earnings.getTime() / 1000),
      type: 'report',
      symbol: '600519.SH',
      name: t('demo.events.earningsName'),
      content: t('demo.events.earningsContent'),
      localDate: localDateKey(earnings),
    },
    {
      id: 'demo-event-cpi',
      date: Math.floor(cpi.getTime() / 1000),
      type: 'macrodata',
      symbol: '',
      name: t('demo.events.macroName'),
      content: t('demo.events.macroContent'),
      localDate: localDateKey(cpi),
    },
    {
      id: 'demo-event-lpr',
      date: Math.floor(lpr.getTime() / 1000),
      type: 'macrodata',
      symbol: '',
      name: t('demo.events.fomcName'),
      content: t('demo.events.fomcContent'),
      localDate: localDateKey(lpr),
    },
  ];
}

/**
 * Sample daily brief used when the automation/LLM runtime is unavailable.
 */
export function demoDailyBrief(t: TFunction, nowMs: number = Date.now()): DailyBrief {
  return {
    generatedAt: nowMs,
    items: [
      {
        id: 'demo-brief-risk',
        symbol: '600519.SH',
        title: t('demo.brief.riskTitle'),
        message: t('demo.brief.riskMessage'),
        source: 'Portfolio',
        severity: 'warning',
      },
      {
        id: 'demo-brief-rotation',
        title: t('demo.brief.rotationTitle'),
        message: t('demo.brief.rotationMessage'),
        source: 'Watchlist',
        severity: 'info',
      },
    ],
    summary: t('demo.brief.summary'),
    quiet: { count: 2, message: t('demo.brief.quiet') },
  };
}

function demoMover({ symbol, name }: DemoHoldingSpec): ScreeningCandidate {
  return {
    symbol,
    name,
    market: 'CN',
    reasons: [],
    metrics: { changePercent: DEMO_QUOTE_SPECS[symbol].changePercent },
    evidence: [],
  };
}

/**
 * Sample market-pulse snapshot for when the `pulse:snapshot` channel is
 * missing or fails. Index prices echo the Trail dashboard design; movers
 * reuse the demo quote set. Temperature label is intentionally omitted
 * (language-neutral; the chip renders the score alone).
 */
export function demoPulseSnapshot(nowMs: number = Date.now()): MarketPulseSnapshot {
  return {
    indices: [
      { symbol: '000001.SH', name: '上证指数', lastPrice: 3865.42, changePercent: 0.86 },
      { symbol: '000300.SH', name: '沪深300', lastPrice: 4507.16, changePercent: -0.21 },
      { symbol: '399006.SZ', name: '创业板指', lastPrice: 2984.35, changePercent: 1.18 },
    ],
    marketStatus: [
      { market: 'CN', status: 'closed' },
    ],
    temperature: { score: 62, market: 'CN' },
    movers: DEMO_HOLDING_SPECS.map(demoMover),
    personalImpact: {
      scope: 'watchlist',
      items: DEMO_HOLDING_SPECS.slice(0, 2).map(({ symbol }) => {
        const { changePercent } = DEMO_QUOTE_SPECS[symbol];
        return {
          symbol,
          changePercent,
          watchlistExposurePercent: 100 / DEMO_HOLDING_SPECS.length,
          impact: changePercent > 0 ? 'positive' : 'negative',
        };
      }),
    },
    failures: [],
    generatedAt: nowMs,
  };
}
