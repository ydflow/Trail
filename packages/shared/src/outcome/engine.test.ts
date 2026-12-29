import { describe, expect, it } from 'bun:test'
import { OUTCOME_ENGINE_VERSION, type Kline } from '@finagent/core'
import {
  directionCorrectFor,
  expectationFor,
  HORIZON_MS,
  maxDrawdownPct,
  OutcomeEngine,
} from './engine.ts'
import { dailyBars, makeKline, makeOpinion, NOW_MS } from './test-helpers.ts'

const engine = new OutcomeEngine()
const DAY_SEC = 24 * 60 * 60
const startSec = Math.floor(NOW_MS / 1000)

describe('OutcomeEngine direction matrix', () => {
  it('bullish up → directionCorrect', () => {
    const opinion = makeOpinion({ stance: 'bullish', entryPrice: 100 })
    const outcome = engine.evaluate(opinion, dailyBars(startSec, [100, 104, 108, 112, 116]))
    expect(outcome.status).toBe('evaluated')
    expect(outcome.entryPrice).toBe(100)
    expect(outcome.exitPrice).toBe(116)
    expect(outcome.returnPercent).toBeCloseTo(16, 5)
    expect(outcome.directionCorrect).toBe(true)
  })

  it('bullish down → incorrect', () => {
    const opinion = makeOpinion({ stance: 'bullish', entryPrice: 100 })
    const outcome = engine.evaluate(opinion, dailyBars(startSec, [100, 96, 92, 88, 84]))
    expect(outcome.returnPercent).toBeCloseTo(-16, 5)
    expect(outcome.directionCorrect).toBe(false)
  })

  it('bearish down → directionCorrect', () => {
    const opinion = makeOpinion({ stance: 'bearish', entryPrice: 100 })
    const outcome = engine.evaluate(opinion, dailyBars(startSec, [100, 96, 92, 88, 84]))
    expect(outcome.returnPercent).toBeCloseTo(-16, 5)
    expect(outcome.directionCorrect).toBe(true)
  })

  it('bearish up → incorrect', () => {
    const opinion = makeOpinion({ stance: 'bearish', entryPrice: 100 })
    const outcome = engine.evaluate(opinion, dailyBars(startSec, [100, 104, 108, 112, 116]))
    expect(outcome.directionCorrect).toBe(false)
  })

  it('neutral bounded: small move is correct, big move is incorrect', () => {
    expect(
      engine.evaluate(makeOpinion({ stance: 'neutral' }), dailyBars(startSec, [100, 101.5]))
        .directionCorrect
    ).toBe(true)
    expect(
      engine.evaluate(makeOpinion({ stance: 'neutral' }), dailyBars(startSec, [100, 105]))
        .directionCorrect
    ).toBe(false)
  })

  it('neutral bounded: an exact ±2% move is correct at any price scale', () => {
    for (const [entry, exit] of [
      [0.5, 0.51],
      [0.5, 0.49],
      [0.000977895, 0.0009974529],
      [4.0934005, 4.01153249],
      [100, 102],
      [100, 98],
    ]) {
      const outcome = engine.evaluate(
        makeOpinion({ stance: 'neutral', entryPrice: entry }),
        dailyBars(startSec, [entry, exit])
      )
      expect(outcome.directionCorrect).toBe(true)
      expect(outcome.returnPercent).toBe(((exit - entry) / entry) * 100)
    }
  })

  it('neutral bounded: a move just past ±2% is incorrect', () => {
    for (const [entry, exit] of [
      [0.5, 0.51005],
      [0.5, 0.48995],
      [100, 102.01],
      [100, 97.99],
      [100, 102.0000000001],
      [100, 97.9999999999],
    ]) {
      expect(
        engine.evaluate(
          makeOpinion({ stance: 'neutral', entryPrice: entry }),
          dailyBars(startSec, [entry, exit])
        ).directionCorrect
      ).toBe(false)
    }
  })

  it('bullish and bearish keep the raw sign of tiny returns', () => {
    expect(directionCorrectFor('bullish', 1e-12)).toBe(true)
    expect(directionCorrectFor('bearish', -1e-12)).toBe(true)
  })

  it('unbounded neutral makes no directional claim', () => {
    expect(directionCorrectFor('neutral', 5, { kind: 'neutral', bounded: false })).toBeUndefined()
  })

  it('expectationFor maps each stance', () => {
    expect(expectationFor('bullish')).toEqual({ kind: 'bullish', positiveReturn: true })
    expect(expectationFor('bearish')).toEqual({ kind: 'bearish', negativeReturn: true })
    expect(expectationFor('neutral')).toEqual({ kind: 'neutral', bounded: true })
  })
})

describe('OutcomeEngine entry and exit resolution', () => {
  it('falls back to the first history close when the opinion has no entryPrice', () => {
    const opinion = makeOpinion({ entryPrice: undefined })
    const outcome = engine.evaluate(opinion, dailyBars(startSec, [50, 55]))
    expect(outcome.status).toBe('evaluated')
    expect(outcome.entryPrice).toBe(50)
    expect(outcome.returnPercent).toBeCloseTo(10, 5)
  })

  it('exits at the close of the last bar at-or-before the horizon end', () => {
    const opinion = makeOpinion({ horizon: '1w' })
    const closes = [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110]
    const outcome = engine.evaluate(opinion, dailyBars(startSec, closes))
    // Horizon end = NOW_MS + 7d → last bar within the window is day 7 (107).
    expect(outcome.exitPrice).toBe(107)
    expect(outcome.returnPercent).toBeCloseTo(7, 5)
  })

  it('uses the last available close when the series is shorter than the horizon', () => {
    const opinion = makeOpinion({ horizon: '1m', entryPrice: 100 })
    const outcome = engine.evaluate(opinion, dailyBars(startSec, [100, 102, 104, 106]))
    expect(outcome.status).toBe('evaluated')
    expect(outcome.exitPrice).toBe(106)
    expect(outcome.returnPercent).toBeCloseTo(6, 5)
  })

  it('sorts descending input defensively', () => {
    const opinion = makeOpinion({ entryPrice: 100 })
    const descending = dailyBars(startSec, [100, 104, 108, 112, 116]).reverse()
    const outcome = engine.evaluate(opinion, descending)
    expect(outcome.exitPrice).toBe(116)
    expect(outcome.returnPercent).toBeCloseTo(16, 5)
  })
})

describe('OutcomeEngine drawdown', () => {
  it('computes peak-to-trough drawdown as positive percent', () => {
    const outcome = engine.evaluate(makeOpinion(), dailyBars(startSec, [100, 90, 110, 80]))
    expect(outcome.maximumDrawdown).toBeCloseTo(27.2727, 1)
  })

  it('returns 0 for a monotonically rising series', () => {
    const outcome = engine.evaluate(makeOpinion(), dailyBars(startSec, [100, 110, 120, 130]))
    expect(outcome.maximumDrawdown).toBe(0)
  })

  it('measures intra-horizon closes only (ignores post-horizon dips)', () => {
    const opinion = makeOpinion({ horizon: '1w' })
    // Window ends at day 7 (123); the crash to 60 lands after the horizon.
    const closes = [100, 105, 110, 115, 120, 121, 122, 123, 60, 61, 62]
    const outcome = engine.evaluate(opinion, dailyBars(startSec, closes))
    expect(outcome.exitPrice).toBe(123)
    expect(outcome.maximumDrawdown).toBe(0)
  })

  it('maxDrawdownPct handles a flat series', () => {
    expect(maxDrawdownPct([50, 50, 50])).toBe(0)
  })
})

describe('OutcomeEngine unable paths', () => {
  it('no history and no entry → unable entry-unknown', () => {
    const opinion = makeOpinion({ entryPrice: undefined })
    const outcome = engine.evaluate(opinion, null, { now: 12345 })
    expect(outcome.status).toBe('unable')
    expect(outcome.reason).toBe('entry-unknown')
    expect(outcome.entryPrice).toBeUndefined()
    expect(outcome.evaluatedAt).toBe(12345)
    expect(outcome.outcomeEngineVersion).toBe(OUTCOME_ENGINE_VERSION)
    expect(outcome.horizon).toBe(opinion.horizon)
  })

  it('empty history with a known entry → unable no-price-data', () => {
    const outcome = engine.evaluate(makeOpinion({ entryPrice: 100 }), [], { now: 12345 })
    expect(outcome.status).toBe('unable')
    expect(outcome.reason).toBe('no-price-data')
    expect(outcome.entryPrice).toBe(100)
  })

  it('null history with a known entry → unable no-price-data', () => {
    const outcome = engine.evaluate(makeOpinion({ entryPrice: 100 }), null)
    expect(outcome.reason).toBe('no-price-data')
  })

  it('series entirely after the horizon end → unable no-window-data', () => {
    // All bars start 8 days after creation; horizon is 1w → no bar inside the window.
    const opinion = makeOpinion({ horizon: '1w', entryPrice: 100 })
    const bars = dailyBars(startSec + 8 * DAY_SEC, [100, 101, 102])
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('unable')
    expect(outcome.reason).toBe('no-window-data')
    expect(outcome.entryPrice).toBe(100)
  })

  it('non-positive derived entry with no valid close in range → no-window-data', () => {
    // The lone bar's close is invalid, so the window holds no usable price at
    // all. That is "nothing observable here", not "the snapshot was unusable" —
    // invalid closes are filtered before the entry is ever derived.
    const opinion = makeOpinion({ entryPrice: undefined })
    const outcome = engine.evaluate(opinion, [makeKline(startSec, 0)])
    expect(outcome.status).toBe('unable')
    expect(outcome.reason).toBe('no-window-data')
  })
})

describe('OutcomeEngine measured window', () => {
  it('ignores pre-creation history for entry and drawdown', () => {
    // Mixed history: two bars before the opinion existed (100, 150) and two
    // inside its 1w window (80, 88). Anchoring entry on the pre-creation 100
    // would report -12% and a 46.7% drawdown for what is really a +10% move.
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: undefined })
    const bars = [
      makeKline(startSec - 2 * DAY_SEC, 100),
      makeKline(startSec - 1 * DAY_SEC, 150),
      makeKline(startSec + 1 * DAY_SEC, 80),
      makeKline(startSec + 2 * DAY_SEC, 88),
    ]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('evaluated')
    expect(outcome.entryPrice).toBe(80)
    expect(outcome.exitPrice).toBe(88)
    expect(outcome.returnPercent).toBeCloseTo(10, 5)
    expect(outcome.maximumDrawdown).toBe(0)
  })

  it('only pre-creation history → unable no-window-data, never evaluated', () => {
    // Same series minus the post-creation bars: nothing observable happened
    // inside the window, so there is no honest figure to report.
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: undefined })
    const bars = [
      makeKline(startSec - 2 * DAY_SEC, 100),
      makeKline(startSec - 1 * DAY_SEC, 150),
    ]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('unable')
    expect(outcome.reason).toBe('no-window-data')
  })

  it('prefers the entryPrice snapshot while still measuring the window', () => {
    // The snapshot (95) wins over the window's first close (80); exit and
    // drawdown still come from the window only.
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: 95 })
    const bars = [
      makeKline(startSec - 2 * DAY_SEC, 100),
      makeKline(startSec - 1 * DAY_SEC, 150),
      makeKline(startSec + 1 * DAY_SEC, 80),
      makeKline(startSec + 2 * DAY_SEC, 88),
    ]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('evaluated')
    expect(outcome.entryPrice).toBe(95)
    expect(outcome.exitPrice).toBe(88)
    expect(outcome.returnPercent).toBeCloseTo(((88 - 95) / 95) * 100, 5)
    // Drawdown is peak-to-trough of the window closes only: 80 → 88 never dips.
    expect(outcome.maximumDrawdown).toBe(0)
  })

  it('a single bar inside the window yields zero return and zero drawdown', () => {
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: undefined })
    const bars = [
      makeKline(startSec - 3 * DAY_SEC, 120),
      makeKline(startSec + 1 * DAY_SEC, 80),
    ]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('evaluated')
    expect(outcome.entryPrice).toBe(80)
    expect(outcome.exitPrice).toBe(80)
    expect(outcome.returnPercent).toBe(0)
    expect(outcome.maximumDrawdown).toBe(0)
  })

  it('entry snapshot with no bars in the window → unable no-window-data', () => {
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: 95 })
    const bars = [makeKline(startSec - 2 * DAY_SEC, 100)]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('unable')
    expect(outcome.reason).toBe('no-window-data')
    expect(outcome.entryPrice).toBe(95)
  })
})

describe('OutcomeEngine invalid closes', () => {
  // A halted session or provider placeholder is not a traded price. These bars
  // must never anchor the entry, set the exit, or enter the drawdown series —
  // but one bad print must not discard an otherwise measurable opinion either.

  it('skips an invalid FIRST close instead of giving up on the opinion', () => {
    // [0, 80, 88]: anchoring on the leading 0 would report entry-unknown and
    // throw away a perfectly measurable +10% move.
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: undefined })
    const bars = [
      makeKline(startSec, 0),
      makeKline(startSec + 1 * DAY_SEC, 80),
      makeKline(startSec + 2 * DAY_SEC, 88),
    ]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('evaluated')
    expect(outcome.entryPrice).toBe(80)
    expect(outcome.exitPrice).toBe(88)
    expect(outcome.returnPercent).toBeCloseTo(10, 5)
    expect(outcome.maximumDrawdown).toBe(0)
  })

  it('skips an invalid LAST close instead of reporting a −100% return', () => {
    // [80, 88, 0]: the trailing 0 is not a price. Using it produced a -100%
    // return and a 100% drawdown on what was actually a +10% move.
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: undefined })
    const bars = [
      makeKline(startSec, 80),
      makeKline(startSec + 1 * DAY_SEC, 88),
      makeKline(startSec + 2 * DAY_SEC, 0),
    ]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('evaluated')
    expect(outcome.entryPrice).toBe(80)
    expect(outcome.exitPrice).toBe(88)
    expect(outcome.returnPercent).toBeCloseTo(10, 5)
    expect(outcome.maximumDrawdown).toBe(0)
  })

  it('window with no valid close at all → unable no-window-data', () => {
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: undefined })
    const bars = [
      makeKline(startSec, 0),
      makeKline(startSec + 1 * DAY_SEC, -5),
      makeKline(startSec + 2 * DAY_SEC, Number.NaN),
    ]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('unable')
    expect(outcome.reason).toBe('no-window-data')
    expect(outcome.returnPercent).toBeUndefined()
    expect(outcome.maximumDrawdown).toBeUndefined()
  })

  it('invalid closes never contribute to the drawdown series', () => {
    // 120 → (0 skipped) → 90: drawdown is measured 120 → 90 = 25%, not 100%.
    const opinion = makeOpinion({ horizon: '1w', createdAt: NOW_MS, entryPrice: undefined })
    const bars = [
      makeKline(startSec, 120),
      makeKline(startSec + 1 * DAY_SEC, 0),
      makeKline(startSec + 2 * DAY_SEC, 90),
    ]
    const outcome = engine.evaluate(opinion, bars)
    expect(outcome.status).toBe('evaluated')
    expect(outcome.entryPrice).toBe(120)
    expect(outcome.exitPrice).toBe(90)
    expect(outcome.maximumDrawdown).toBeCloseTo(25, 5)
  })

  it('invalid timestamps at head, middle, or tail never disrupt sorting or mutate input', () => {
    const opinion = makeOpinion({ entryPrice: 100 })
    const evalNow = NOW_MS + 32 * DAY_SEC * 1000
    for (const badTs of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const placements = [
        [makeKline(badTs, 77), makeKline(startSec + DAY_SEC, 120), makeKline(startSec, 100)],
        [makeKline(startSec + DAY_SEC, 120), makeKline(badTs, 77), makeKline(startSec, 100)],
        [makeKline(startSec + DAY_SEC, 120), makeKline(startSec, 100), makeKline(badTs, 77)],
      ]
      for (const bars of placements) {
        const snapshot = bars.map((bar) => ({ timestamp: bar.timestamp, close: bar.close }))
        const outcome = engine.evaluate(opinion, bars, { now: evalNow })
        expect(outcome.status).toBe('evaluated')
        expect(outcome.exitPrice).toBe(120)
        expect(outcome.returnPercent).toBeCloseTo(20, 5)
        expect(outcome.directionCorrect).toBe(true)
        expect(outcome.maximumDrawdown).toBe(0)
        expect(bars.map((bar) => ({ timestamp: bar.timestamp, close: bar.close }))).toEqual(snapshot)
      }
    }
  })

  it('history with only invalid timestamps → unable no-window-data', () => {
    const opinion = makeOpinion({ entryPrice: 100 })
    const bars = [
      makeKline(Number.NaN, 100),
      makeKline(Number.POSITIVE_INFINITY, 120),
      makeKline(Number.NEGATIVE_INFINITY, 80),
    ]
    const outcome = engine.evaluate(opinion, bars, { now: NOW_MS + 32 * DAY_SEC * 1000 })
    expect(outcome.status).toBe('unable')
    expect(outcome.reason).toBe('no-window-data')
  })
})

describe('OutcomeEngine bar ownership and time trust', () => {
  const untrustedBars: { label: string; overrides: Partial<Kline> }[] = [
    { label: 'another symbol', overrides: { symbol: 'MSFT.US' } },
    { label: 'an unverified timestamp', overrides: { timestampUnverified: true } },
  ]
  const evalNow = NOW_MS + HORIZON_MS['1w']

  it.each(untrustedBars)('a trailing bar with $label never sets the exit', ({ overrides }) => {
    const opinion = makeOpinion({ horizon: '1w' })
    const [first, second, stray] = dailyBars(startSec, [100, 110, 40])
    const outcome = engine.evaluate(opinion, [first, second, { ...stray, ...overrides }], {
      now: evalNow,
    })
    expect(outcome).toMatchObject({
      status: 'evaluated',
      entryPrice: 100,
      exitPrice: 110,
      returnPercent: 10,
      directionCorrect: true,
      maximumDrawdown: 0,
    })
    expect(outcome).toEqual(engine.evaluate(opinion, [first, second], { now: evalNow }))
  })

  it.each(untrustedBars)('a bar with $label never sets the fallback entry or drawdown', ({ overrides }) => {
    const opinion = makeOpinion({ horizon: '1w', entryPrice: undefined })
    const [head, first, middle, second] = dailyBars(startSec, [200, 80, 40, 88])
    const outcome = engine.evaluate(
      opinion,
      [{ ...head, ...overrides }, first, { ...middle, ...overrides }, second],
      { now: evalNow }
    )
    expect(outcome).toMatchObject({
      status: 'evaluated',
      entryPrice: 80,
      exitPrice: 88,
      returnPercent: 10,
      directionCorrect: true,
      maximumDrawdown: 0,
    })
  })

  it.each(untrustedBars)('only bars with $label → unable no-window-data', ({ overrides }) => {
    const bars = dailyBars(startSec, [100, 110]).map((bar) => ({ ...bar, ...overrides }))
    for (const entryPrice of [100, undefined]) {
      const outcome = engine.evaluate(makeOpinion({ entryPrice }), bars, { now: evalNow })
      expect(outcome.status).toBe('unable')
      expect(outcome.reason).toBe('no-window-data')
      expect(outcome.entryPrice).toBe(entryPrice)
      expect(outcome.exitPrice).toBeUndefined()
    }
  })

  it('skips a bar without a symbol', () => {
    const bar = { ...makeKline(startSec, 110), symbol: undefined } as unknown as Kline
    expect(engine.evaluate(makeOpinion(), [bar]).reason).toBe('no-window-data')
  })

  it.each([
    ['AAPL.US', ' aapl.us '],
    ['600519.SH', '600519.sh'],
    // The router swaps in each provider's alias for a catalog listing.
    ['AAPL.US', 'AAPL'],
    ['AAPL', 'AAPL.US'],
  ])('an opinion on %s accepts bars labelled %s', (symbol, barSymbol) => {
    const outcome = engine.evaluate(makeOpinion({ symbol }), dailyBars(startSec, [100, 110], barSymbol))
    expect(outcome.status).toBe('evaluated')
    expect(outcome.exitPrice).toBe(110)
  })

  it.each([
    ['AAPL.US', 'TSLA'],
    ['BABA.US', '9988.HK'],
    ['MSFT.US', 'MSFT'],
  ])('an opinion on %s rejects bars labelled %s', (symbol, barSymbol) => {
    const outcome = engine.evaluate(makeOpinion({ symbol }), dailyBars(startSec, [100, 110], barSymbol))
    expect(outcome.reason).toBe('no-window-data')
  })
})

describe('OutcomeEngine stamping', () => {
  it('stamps OUTCOME_ENGINE_VERSION by default and honors an override', () => {
    const bars = dailyBars(startSec, [100, 110])
    expect(engine.evaluate(makeOpinion(), bars).outcomeEngineVersion).toBe(OUTCOME_ENGINE_VERSION)
    expect(engine.evaluate(makeOpinion(), bars, { version: '2.0.0' }).outcomeEngineVersion).toBe(
      '2.0.0'
    )
  })

  it('records benchmarkReturn only when provided (never fabricated)', () => {
    const bars = dailyBars(startSec, [100, 110])
    const withoutBenchmark = engine.evaluate(makeOpinion(), bars)
    expect(withoutBenchmark.benchmarkReturn).toBeUndefined()
    const withBenchmark = engine.evaluate(makeOpinion(), bars, { benchmarkReturn: 4.2 })
    expect(withBenchmark.benchmarkReturn).toBe(4.2)
  })

  it('uses options.now as evaluatedAt', () => {
    const outcome = engine.evaluate(makeOpinion(), dailyBars(startSec, [100, 110]), { now: 777 })
    expect(outcome.evaluatedAt).toBe(777)
  })

  it('exposes horizon constants', () => {
    expect(HORIZON_MS['1w']).toBe(7 * 24 * 60 * 60 * 1000)
    expect(HORIZON_MS['1m']).toBe(30 * 24 * 60 * 60 * 1000)
    expect(HORIZON_MS['3m']).toBe(90 * 24 * 60 * 60 * 1000)
  })
})
