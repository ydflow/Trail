import { describe, expect, it } from 'bun:test'
import type {
  CalendarEvent,
  FinancialReport,
  Kline,
  NewsItem,
  Quote,
  ScreeningStrategy,
} from '@finagent/core'
import {
  BREAKOUT_VOLUME_MULT,
  DIVIDEND_YIELD_PCT,
  extractFinancialMetrics,
  getScreeningStrategy,
  SCREENING_STRATEGIES,
  type SymbolData,
} from './strategies.ts'

const NOW_SECONDS = 1_700_000_000

function makeContext(overrides: Partial<SymbolData> & { symbol?: string }) {
  const { symbol = 'AAPL.US', ...data } = overrides
  return {
    symbol,
    data: { symbol, evidence: ['run-quote-1', 'run-kline-2'], ...data },
    market: 'US',
    nowSeconds: NOW_SECONDS,
  }
}

function quote(changePercent: number, lastPrice = 100): Quote {
  return {
    symbol: 'AAPL.US',
    lastPrice,
    change: (lastPrice * changePercent) / 100,
    changePercent,
    volume: 1_000_000,
    timestamp: NOW_SECONDS,
    high: lastPrice * 1.01,
    low: lastPrice * 0.99,
    open: lastPrice,
    prevClose: lastPrice,
  }
}

function bars(count: number, startClose = 100, step = 1, volume = 1_000_000): Kline[] {
  return Array.from({ length: count }, (_, i) => {
    const close = startClose + i * step
    return {
      symbol: 'AAPL.US',
      timestamp: NOW_SECONDS - (count - i) * 86_400,
      open: close,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume,
    }
  })
}

/** Financial report with the exact field codes the Longbridge CLI emits. */
function financialReport(accounts: Record<string, { value?: number; yoy?: string }>): FinancialReport {
  return {
    symbol: 'AAPL.US',
    report: 'qf',
    statements: {
      IS: {
        indicators: [
          {
            title: 'Profitability',
            accounts: Object.entries(accounts).map(([field, entry]) => ({
              field,
              name: field,
              values: [
                {
                  fpEnd: NOW_SECONDS - 86_400,
                  period: 'Q1 2027',
                  year: 2027,
                  value: entry.value ?? 0,
                  ...(entry.yoy !== undefined ? { yoy: entry.yoy } : {}),
                },
              ],
            })),
          },
        ],
      },
    },
  }
}

function calendarEvent(symbol: string, daysFromNow: number): CalendarEvent {
  return {
    id: `evt-${symbol}-${daysFromNow}`,
    date: NOW_SECONDS + daysFromNow * 86_400,
    type: 'financial',
    symbol,
    name: `${symbol} earnings`,
  }
}

describe('SCREENING_STRATEGIES', () => {
  it('implements all 17 tasks exactly once with families', () => {
    const ids = SCREENING_STRATEGIES.map((strategy) => strategy.id)
    expect(ids).toHaveLength(17)
    expect(new Set(ids).size).toBe(17)
    expect(new Set(SCREENING_STRATEGIES.map((strategy) => strategy.family))).toEqual(
      new Set(['market-movers', 'fundamental', 'technical', 'events'])
    )
    // Families cover every task.
    expect(SCREENING_STRATEGIES.filter((s) => s.family === 'market-movers')).toHaveLength(4)
    expect(SCREENING_STRATEGIES.filter((s) => s.family === 'fundamental')).toHaveLength(5)
    expect(SCREENING_STRATEGIES.filter((s) => s.family === 'technical')).toHaveLength(4)
    expect(SCREENING_STRATEGIES.filter((s) => s.family === 'events')).toHaveLength(4)
  })

  it('every capability id referenced by a strategy is a real registry id', () => {
    const realIds = new Set([
      'market.quote',
      'market.kline',
      'market.intraday',
      'market.sentiment',
      'company.profile',
      'company.valuation',
      'company.financials',
      'company.ratings',
      'company.dividends',
      'company.earnings',
      'research.news',
      'research.events',
    ])
    for (const strategy of SCREENING_STRATEGIES) {
      for (const id of strategy.capabilityIds) {
        expect(realIds.has(id), `${strategy.id} references unknown capability ${id}`).toBe(true)
      }
    }
  })

  it('every strategy produces a title, description, and compute', () => {
    for (const strategy of SCREENING_STRATEGIES) {
      expect(strategy.title.length).toBeGreaterThan(0)
      expect(strategy.description.length).toBeGreaterThan(0)
      expect(typeof strategy.compute).toBe('function')
    }
  })
})

describe('market-movers rules', () => {
  it('top-gainers ranks day gainers with a deterministic score', () => {
    const rule = getScreeningStrategy('top-gainers')!
    const small = rule.compute(makeContext({ quote: quote(2.5) }))
    const big = rule.compute(makeContext({ quote: quote(8.0) }))
    expect(small?.symbol).toBe('AAPL.US')
    expect(small?.score).toBeCloseTo(0.25, 6)
    expect(big?.score).toBeCloseTo(0.8, 6)
    expect(big!.score!).toBeGreaterThan(small!.score!)
    expect(big?.reasons[0]).toContain('+8.0%')
    expect(big?.evidence).toContain('run-quote-1')
    expect(big?.name).toBe('')
  })

  it('top-gainers skips flat/negative days', () => {
    const rule = getScreeningStrategy('top-gainers')!
    expect(rule.compute(makeContext({ quote: quote(0.5) }))).toBeNull()
    expect(rule.compute(makeContext({ quote: quote(-3) }))).toBeNull()
  })

  it('top-gainers skips when quote data is missing', () => {
    const rule = getScreeningStrategy('top-gainers')!
    expect(rule.compute(makeContext({}))).toBeNull()
  })

  it('top-losers surfaces the deepest decline first', () => {
    const rule = getScreeningStrategy('top-losers')!
    const mild = rule.compute(makeContext({ quote: quote(-2.0) }))
    const steep = rule.compute(makeContext({ quote: quote(-9.0) }))
    expect(mild?.score).toBeCloseTo(0.2, 6)
    expect(steep?.score).toBeCloseTo(0.9, 6)
    expect(steep!.score!).toBeGreaterThan(mild!.score!)
    expect(steep?.reasons[0]).toContain('-9.0%')
  })

  it('high-volume uses CalcIndex.volumeRatio against the baseline', () => {
    const rule = getScreeningStrategy('high-volume')!
    const result = rule.compute(makeContext({ valuation: { symbol: 'AAPL.US', volumeRatio: 2.4 } }))
    expect(result?.score).toBeCloseTo(0.7, 6)
    expect(result?.reasons[0]).toContain('2.40x')
    expect(rule.compute(makeContext({ valuation: { symbol: 'AAPL.US', volumeRatio: 1.1 } }))).toBeNull()
  })

  it('high-volume falls back to kline-derived volume ratio', () => {
    const rule = getScreeningStrategy('high-volume')!
    const klines = bars(30, 100, 1, 100_000)
    klines[klines.length - 1] = { ...klines[klines.length - 1], volume: 400_000 }
    const result = rule.compute(makeContext({ kline: klines, valuation: { symbol: 'AAPL.US' } }))
    expect(result).not.toBeNull()
    expect(result?.reasons[0]).toContain('20d average')
    // No baseline at all → skip, not fabricate.
    expect(rule.compute(makeContext({ kline: bars(3), valuation: { symbol: 'AAPL.US' } }))).toBeNull()
  })

  it('high-volume skips the kline ratio when the latest bar volume is unknown', () => {
    const rule = getScreeningStrategy('high-volume')!
    const klines = bars(30, 100, 1, 100_000)
    // Yesterday spiked, but today's (latest bar) volume is missing/NaN —
    // the ratio must stay unknown instead of labelling yesterday's spike as today.
    klines[klines.length - 2] = { ...klines[klines.length - 2], volume: 400_000 }
    klines[klines.length - 1] = { ...klines[klines.length - 1], volume: Number.NaN }
    const result = rule.compute(makeContext({ kline: klines, valuation: { symbol: 'AAPL.US' } }))
    expect(result).toBeNull()
  })

  it('unusual-movement flags amplitude far above the 20d average', () => {
    const rule = getScreeningStrategy('unusual-movement')!
    const klines = bars(30, 100, 0, 1_000_000) // flat: amplitude ~2% per bar
    const wild = { ...klines[klines.length - 1], high: 112, low: 90 } // ~22% amplitude
    klines[klines.length - 1] = wild
    const result = rule.compute(
      makeContext({
        kline: klines,
        sentiment: { market: 'US', temperature: 72, description: 'Bullish', valuation: 60, sentiment: 70 },
      })
    )
    expect(result).not.toBeNull()
    expect(result?.reasons.some((reason) => reason.startsWith('Amplitude'))).toBe(true)
    expect(result?.reasons.some((reason) => reason.includes('Market temp 72/100'))).toBe(true)
    expect(rule.compute(makeContext({ kline: bars(30, 100, 0), valuation: { symbol: 'AAPL.US', amplitude: 2.2 } }))).toBeNull()
  })
})

describe('fundamental rules', () => {
  it('low-valuation scores PE and PB independently', () => {
    const rule = getScreeningStrategy('low-valuation')!
    const cheap = rule.compute(makeContext({ valuation: { symbol: 'AAPL.US', pe: 9.4, pb: 0.8 } }))
    expect(cheap?.reasons).toContain('PE 9.4')
    expect(cheap?.reasons).toContain('PB 0.80')
    expect(cheap!.score).toBeGreaterThan(0)
    expect(rule.compute(makeContext({ valuation: { symbol: 'AAPL.US', pe: 34, pb: 6 } }))).toBeNull()
    expect(rule.compute(makeContext({}))).toBeNull()
  })

  it('high-roe reads ROE from statement accounts (field code ROE)', () => {
    const rule = getScreeningStrategy('high-roe')!
    const result = rule.compute(
      makeContext({ financials: financialReport({ ROE: { value: 28.4 }, NetProfit: { value: 100 } }) })
    )
    expect(result?.reasons[0]).toBe('ROE 28.4%')
    expect(result?.metrics.roe).toBe(28.4)
    expect(rule.compute(makeContext({ financials: financialReport({ ROE: { value: 8 } }) }))).toBeNull()
  })

  it('revenue-growth reads YoY from the OperatingRevenue account', () => {
    const rule = getScreeningStrategy('revenue-growth')!
    const result = rule.compute(
      makeContext({ financials: financialReport({ OperatingRevenue: { value: 100, yoy: '35.5' } }) })
    )
    expect(result?.reasons[0]).toContain('+35.5%')
    expect(result?.score).toBeCloseTo(0.8875, 4)
  })

  it('extractFinancialMetrics prefers the normalized contract when present', () => {
    const metrics = extractFinancialMetrics(
      makeContext({
        normalizedFinancials: { roe: 22, revenueGrowth: 12, grossMargin: 55, netMargin: 20 },
        financials: financialReport({ ROE: { value: 5 } }),
      }).data
    )
    expect(metrics.roe).toBe(22)
    expect(metrics.revenueGrowth).toBe(12)
  })

  it('never reads the oldest period when the newest one carries no number', () => {
    // Longbridge-style multi-period account, newest first. The newest period
    // ships only a yoy (value unknown to the provider), so the latest usable
    // number is Q4 2026 = 12 — the oldest 30 must never be reported as latest.
    const report = financialReport({})
    report.statements.IS!.indicators[0].accounts = [
      {
        field: 'ROE',
        name: 'ROE',
        values: [
          { fpEnd: NOW_SECONDS - 86_400, period: 'Q1 2027', year: 2027, value: Number.NaN, yoy: '20' },
          { fpEnd: NOW_SECONDS - 90 * 86_400, period: 'Q4 2026', year: 2026, value: 12 },
          { fpEnd: NOW_SECONDS - 180 * 86_400, period: 'Q3 2026', year: 2026, value: 30 },
        ],
      },
    ]
    const metrics = extractFinancialMetrics(makeContext({ financials: report }).data)
    expect(metrics.roe).toBe(12)
    // 12% is below the bar; the stale 30% must not produce a candidate.
    expect(getScreeningStrategy('high-roe')!.compute(makeContext({ financials: report }))).toBeNull()
  })

  it('high-dividend requires yield above the bar and cites payment history', () => {
    const rule = getScreeningStrategy('high-dividend')!
    const result = rule.compute(
      makeContext({
        valuation: { symbol: 'AAPL.US', dpsRate: DIVIDEND_YIELD_PCT + 0.5 },
        dividends: [{ id: 'd1', description: 'dividend', exDate: NOW_SECONDS + 10 * 86_400 }],
      })
    )
    expect(result?.reasons[0]).toContain('3.50%')
    expect(result?.reasons).toContain('1 payments on record')
    expect(rule.compute(makeContext({ valuation: { symbol: 'AAPL.US', dpsRate: 1.2 } }))).toBeNull()
  })

  it('quality-growth needs ROE + margin + growth together', () => {
    const rule = getScreeningStrategy('quality-growth')!
    const strong = rule.compute(
      makeContext({
        normalizedFinancials: { roe: 30, revenueGrowth: 25, netMargin: 18 },
      })
    )
    expect(strong?.reasons).toHaveLength(3)
    expect(strong!.score).toBeGreaterThan(0)
    const noMargin = rule.compute(makeContext({ normalizedFinancials: { roe: 30, revenueGrowth: 25 } }))
    expect(noMargin).toBeNull()
  })
})

describe('technical rules', () => {
  it('strong-momentum needs 1m and 3m returns above the bar', () => {
    const rule = getScreeningStrategy('strong-momentum')!
    const result = rule.compute(makeContext({ kline: bars(90, 100, 1.2) }))
    expect(result?.reasons).toHaveLength(2)
    expect(result!.score).toBeGreaterThan(0)
    // Flat market → no momentum.
    expect(rule.compute(makeContext({ kline: bars(90, 100, 0) }))).toBeNull()
    // Too little history → honest skip.
    expect(rule.compute(makeContext({ kline: bars(10, 100, 5) }))).toBeNull()
  })

  it('includes a return that lands exactly on the 1m or 3m gate', () => {
    const rule = getScreeningStrategy('strong-momentum')!
    // 64 closes: only the oldest, the one 21 bars back and the latest carry a
    // price, so each series puts exactly one window on its gate.
    const series = (first: number, month: number, last: number): Kline[] =>
      Array.from({ length: 64 }, (_, i) => {
        const close = i === 0 ? first : i === 63 ? last : month
        return {
          symbol: 'AAPL.US',
          timestamp: NOW_SECONDS - (64 - i) * 86_400,
          open: close,
          high: close,
          low: close,
          close,
          volume: 1_000_000,
        }
      })
    const passes = (first: number, month: number, last: number) =>
      rule.compute(makeContext({ kline: series(first, month, last) })) !== null

    // 12.60 / 12 - 1 is 4.9999999999999964%, not 5.
    expect(passes(10, 12, 12.6)).toBe(true)
    // 11.11 / 10.10 - 1 is 9.999999999999998%, not 10.
    expect(passes(10.1, 10.5, 11.11)).toBe(true)
    // Unordered provider output must reach the same verdict.
    expect(rule.compute(makeContext({ kline: series(10, 12, 12.6).reverse() }))).not.toBeNull()
    expect(rule.compute(makeContext({ kline: series(10.1, 10.5, 11.11).reverse() }))).not.toBeNull()

    // A hair under the gate stays out: the tolerance absorbs float error, not prices.
    expect(passes(10, 12, 12.59999)).toBe(false)
    expect(passes(10.1, 10.5, 11.10999)).toBe(false)
    // A hair over the gate stays in.
    expect(passes(10, 12, 12.61)).toBe(true)
    expect(passes(10.1, 10.5, 11.12)).toBe(true)
  })

  it('breakout needs a new high on expanding volume', () => {
    const rule = getScreeningStrategy('breakout')!
    const klines = bars(30, 100, 0.4, 100_000)
    const avgVolume = 100_000
    klines[klines.length - 1] = {
      ...klines[klines.length - 1],
      close: 115,
      high: 116,
      volume: avgVolume * (BREAKOUT_VOLUME_MULT + 0.4),
    }
    const result = rule.compute(makeContext({ kline: klines }))
    expect(result?.reasons.some((reason) => reason.includes('above 20d high'))).toBe(true)
    expect(result?.reasons.some((reason) => reason.includes('1.90x average'))).toBe(true)
    // High but no volume expansion → no breakout.
    const quiet = bars(30, 100, 0.4, 100_000)
    quiet[quiet.length - 1] = { ...quiet[quiet.length - 1], close: 115, high: 116, volume: avgVolume }
    expect(rule.compute(makeContext({ kline: quiet }))).toBeNull()
  })

  it('oversold requires close well below its 20d average and a 3m decline', () => {
    const rule = getScreeningStrategy('oversold')!
    const falling = bars(90, 200, -1.4)
    const result = rule.compute(makeContext({ kline: falling }))
    expect(result?.reasons.some((reason) => reason.includes('below 20d average'))).toBe(true)
    expect(rule.compute(makeContext({ kline: bars(90, 100, 1) }))).toBeNull()
  })

  it('trend-reversal is a binary pattern with no score', () => {
    const rule = getScreeningStrategy('trend-reversal')!
    // 63 bars of decline, then 5 bars of recovery.
    const falling = bars(70, 200, -1)
    const recovering = falling.slice(0, 65).concat(bars(5, 130, 2))
    const result = rule.compute(makeContext({ kline: recovering }))
    expect(result).not.toBeNull()
    expect(result?.score).toBeUndefined()
    expect(result?.reasons[0]).toContain('3m decline')
    expect(rule.compute(makeContext({ kline: bars(90, 100, 1) }))).toBeNull()
  })
})

describe('events rules', () => {
  it('upcoming-earnings surfaces the nearest financial event in the window', () => {
    const rule = getScreeningStrategy('upcoming-earnings')!
    const result = rule.compute(
      makeContext({
        calendar: [calendarEvent('AAPL.US', 5), calendarEvent('AAPL.US', 45)],
      })
    )
    expect(result?.reasons[0]).toContain('Earnings in 5d')
    expect(result?.metrics.daysUntil).toBe(5)
    expect(rule.compute(makeContext({ calendar: [calendarEvent('AAPL.US', 45)] }))).toBeNull()
    expect(rule.compute(makeContext({}))).toBeNull()
  })

  describe('upcoming-earnings on the UTC calendar', () => {
    const rule = getScreeningStrategy('upcoming-earnings')!
    const DAY = 86_400
    const D = Date.UTC(2026, 4, 20) / 1000
    const screen = (nowSeconds: number, dates: number[]) =>
      rule.compute({
        ...makeContext({
          calendar: dates.map((date, i) => ({ ...calendarEvent('AAPL.US', 0), id: `e${i + 1}`, date })),
        }),
        nowSeconds,
      })

    it('keeps an announcement a hit from midnight to the last second of its day', () => {
      for (const now of [D, D + 1, D + 43_200, D + DAY - 1]) {
        const result = screen(now, [D])
        expect(result?.metrics, String(now - D)).toEqual({ daysUntil: 0, date: D })
        expect(result?.score).toBe(1)
        expect(result?.reasons).toEqual(['Earnings in 0d (2026-05-20)'])
      }
      expect(screen(D + DAY, [D])).toBeNull()
    })

    it('includes day 30 and excludes day 31 at any time of day', () => {
      for (const now of [D, D + 1, D + DAY - 1]) {
        expect(screen(now, [D + 30 * DAY])?.metrics, String(now - D)).toEqual({
          daysUntil: 30,
          date: D + 30 * DAY,
        })
        expect(screen(now, [D + 31 * DAY]), String(now - D)).toBeNull()
      }
    })

    it('picks today over a later date from unordered events', () => {
      const dates = [D + 31 * DAY, D + 3 * DAY, D - DAY, D]
      expect(screen(D + 43_200, dates)?.metrics).toEqual({ daysUntil: 0, date: D })
      expect(screen(D + DAY + 43_200, dates)?.metrics).toEqual({ daysUntil: 2, date: D + 3 * DAY })
    })
  })

  it('rating-changes requires buy consensus plus target upside', () => {
    const rule = getScreeningStrategy('rating-changes')!
    const result = rule.compute(
      makeContext({
        ratings: { symbol: 'AAPL.US', recommend: 'strong_buy', target: 120, institutional: { distribution: { buy: 1, hold: 0, sell: 0, total: 1 }, change: 3 } },
        quote: quote(0, 100),
      })
    )
    expect(result?.reasons).toContain('Consensus strong buy')
    expect(result?.reasons).toContain('3 institutions changed rating')
    expect(result?.reasons.some((reason) => reason.includes('+20.0%'))).toBe(true)
    // Hold consensus → skip.
    expect(
      rule.compute(makeContext({ ratings: { symbol: 'AAPL.US', recommend: 'hold', target: 120 }, quote: quote(0, 100) }))
    ).toBeNull()
  })

  it('news-surge counts recent headlines', () => {
    const rule = getScreeningStrategy('news-surge')!
    const items = Array.from({ length: 6 }, (_, i) => ({
      id: `n${i}`,
      title: `headline ${i}`,
      summary: '',
      url: '',
      timestamp: NOW_SECONDS - i * 86_400,
      symbols: ['AAPL.US'],
    }))
    const result = rule.compute(makeContext({ news: items }))
    expect(result?.reasons[0]).toContain('6 headlines in 7d')
    expect(rule.compute(makeContext({ news: items.slice(0, 2) }))).toBeNull()
  })

  it('uses the newest headline timestamp even when provider results are unordered', () => {
    const rule = getScreeningStrategy('news-surge')!
    const items = Array.from({ length: 3 }, (_, i) => ({
      id: `n${i}`,
      title: `headline ${i}`,
      summary: '',
      url: '',
      timestamp: NOW_SECONDS - i * 86_400,
      symbols: ['AAPL.US'],
    }))
    const result = rule.compute(makeContext({ news: [items[2], items[0], items[1]] }))

    expect(result?.metrics.newestTimestamp).toBe(NOW_SECONDS)
  })

  describe('news-surge window', () => {
    const rule = getScreeningStrategy('news-surge')!
    const cutoff = NOW_SECONDS - 7 * 86_400
    const news = (id: string, timestamp: number, extra: Partial<NewsItem> = {}): NewsItem => ({
      id,
      title: `headline ${id}`,
      summary: '',
      url: '',
      timestamp,
      symbols: ['AAPL.US'],
      ...extra,
    })
    const recent = [news('a', NOW_SECONDS - 1), news('b', NOW_SECONDS - 2)]

    it('does not let a future headline reach the minimum', () => {
      expect(rule.compute(makeContext({ news: [...recent, news('c', NOW_SECONDS + 1)] }))).toBeNull()
    })

    it('does not let an unverified timestamp reach the minimum', () => {
      const unverified = news('c', NOW_SECONDS, { timestampUnverified: true })
      expect(rule.compute(makeContext({ news: [...recent, unverified] }))).toBeNull()
    })

    it('uses the same valid headlines for the score, reason and metrics', () => {
      const result = rule.compute(
        makeContext({
          news: [
            news('future', NOW_SECONDS + 86_400),
            news('oldest', cutoff),
            news('nan', Number.NaN),
            news('newest', NOW_SECONDS),
            news('infinite', Number.POSITIVE_INFINITY),
            news('unverified', NOW_SECONDS - 5, { timestampUnverified: true }),
            news('middle', NOW_SECONDS - 86_400),
            news('expired', cutoff - 1),
          ],
        })
      )
      expect(result?.score).toBeCloseTo(0.3)
      expect(result?.reasons).toEqual(['3 headlines in 7d'])
      expect(result?.metrics).toEqual({ headlineCount: 3, newestTimestamp: NOW_SECONDS })
    })
  })

  it('dividend-events surfaces ex-dates inside the window', () => {
    const rule = getScreeningStrategy('dividend-events')!
    const result = rule.compute(
      makeContext({
        dividends: [
          { id: 'd1', description: 'div', exDate: NOW_SECONDS + 3 * 86_400 },
          { id: 'd2', description: 'div', exDate: NOW_SECONDS + 300 * 86_400 },
        ],
      })
    )
    expect(result?.reasons[0]).toContain('Ex-dividend in 3d')
    expect(rule.compute(makeContext({ dividends: [{ id: 'd1', description: 'div', exDate: NOW_SECONDS + 300 * 86_400 }] }))).toBeNull()
  })

  describe('dividend-events on the UTC calendar', () => {
    const rule = getScreeningStrategy('dividend-events')!
    const DAY = 86_400
    const D = Date.UTC(2026, 5, 15) / 1000
    const screen = (nowSeconds: number, exDates: number[]) =>
      rule.compute({
        ...makeContext({
          dividends: exDates.map((exDate, i) => ({ id: `d${i + 1}`, description: 'div', exDate })),
        }),
        nowSeconds,
      })

    it('keeps the ex-date a hit from midnight to the last second of that day', () => {
      for (const now of [D, D + 1, D + 43_200, D + DAY - 1]) {
        const result = screen(now, [D])
        expect(result?.metrics, String(now - D)).toEqual({ daysUntil: 0, exDate: D })
        expect(result?.score).toBe(1)
        expect(result?.reasons).toEqual(['Ex-dividend in 0d (2026-06-15)'])
      }
    })

    it('drops the record once the next UTC day starts', () => {
      expect(screen(D + DAY, [D])).toBeNull()
      expect(screen(D + DAY + 1, [D])).toBeNull()
    })

    it('counts tomorrow as one day at any time of day', () => {
      for (const now of [D, D + 1, D + DAY - 1]) {
        expect(screen(now, [D + DAY])?.metrics, String(now - D)).toEqual({
          daysUntil: 1,
          exDate: D + DAY,
        })
      }
    })

    it('includes day 90 and excludes day 91 at any time of day', () => {
      for (const now of [D, D + 1, D + DAY - 1]) {
        expect(screen(now, [D + 90 * DAY])?.metrics, String(now - D)).toEqual({
          daysUntil: 90,
          exDate: D + 90 * DAY,
        })
        expect(screen(now, [D + 91 * DAY]), String(now - D)).toBeNull()
      }
    })

    it('picks the nearest valid date from unordered records', () => {
      const exDates = [D + 91 * DAY, D + 3 * DAY, D - DAY, D, D + DAY]
      expect(screen(D + 43_200, exDates)?.metrics).toEqual({ daysUntil: 0, exDate: D })
      expect(screen(D + DAY + 43_200, exDates)?.metrics).toEqual({ daysUntil: 0, exDate: D + DAY })
      expect(screen(D + 2 * DAY + 43_200, exDates)?.metrics).toEqual({
        daysUntil: 1,
        exDate: D + 3 * DAY,
      })
    })
  })
})

describe('strategy registry lookups', () => {
  it('getScreeningStrategy resolves every task id', () => {
    const ids: ScreeningStrategy[] = [
      'top-gainers',
      'top-losers',
      'high-volume',
      'unusual-movement',
      'low-valuation',
      'high-roe',
      'revenue-growth',
      'high-dividend',
      'quality-growth',
      'strong-momentum',
      'breakout',
      'oversold',
      'trend-reversal',
      'upcoming-earnings',
      'rating-changes',
      'news-surge',
      'dividend-events',
    ]
    for (const id of ids) {
      expect(getScreeningStrategy(id)?.id, id).toBe(id)
    }
    expect(getScreeningStrategy('nope' as ScreeningStrategy)).toBeUndefined()
  })
})
