import type {
  Kline,
  OpinionHorizon,
  OpinionStance,
  OutcomeExpectation,
  ResearchOpinion,
  ResearchOutcome,
  OutcomeStatus,
} from '@finagent/core'
import {
  DEFAULT_INSTRUMENT_CATALOG,
  InstrumentResolver,
  OUTCOME_ENGINE_VERSION,
} from '@finagent/core'

/**
 * Outcome Engine (spec §32–35). Turns a snapshotted ResearchOpinion plus the
 * price history observed after creation into a ResearchOutcome.
 *
 * Time units: opinion timestamps are epoch ms (`createdAt`); Kline bars from
 * the capability layer carry epoch **seconds** timestamps — `barMs` normalizes
 * before any comparison. Bars are assumed ascending; the engine sorts
 * defensively.
 *
 * Versioning (spec §34): the engine stamps `outcomeEngineVersion` on every
 * outcome. Direction expectations (per-stance) are versioned with the engine
 * so a future rule change never rewrites history.
 */

/** Committed horizon lengths (spec §31): 1w = 7d, 1m = 30d, 3m = 90d. */
export const HORIZON_MS: Record<OpinionHorizon, number> = {
  '1w': 7 * 24 * 60 * 60 * 1000,
  '1m': 30 * 24 * 60 * 60 * 1000,
  '3m': 90 * 24 * 60 * 60 * 1000,
}

/** Neutral opinions count as correct when the move stays within ±2.0%. */
export const NEUTRAL_BOUND_PCT = 2.0

/**
 * 中性边界的容差以百分点计。两个价格的浮点舍入经除法与百分比转换后，
 * 在 2% 附近可能产生约 100 倍机器精度的误差。
 */
const NEUTRAL_BOUND_EPSILON_PCT = 128 * Number.EPSILON

export type OutcomeUnableReason = 'no-price-data' | 'delisted' | 'entry-unknown' | 'no-window-data'

export interface EvaluateOptions {
  /** Evaluation timestamp (ms). Defaults to Date.now(). */
  now?: number
  /**
   * Signed benchmark return over the same window, when the provider can
   * supply index data. Never fabricated — omit when unavailable (spec §35).
   */
  benchmarkReturn?: number
  /** Overrides OUTCOME_ENGINE_VERSION (tests / future engine generations). */
  version?: string
}

/** Absolute horizon end of an opinion (ms). */
export function horizonEndMs(opinion: Pick<ResearchOpinion, 'createdAt' | 'horizon'>): number {
  return opinion.createdAt + HORIZON_MS[opinion.horizon]
}

/**
 * Per-stance expectation model (spec §34). Neutral opinions are bounded by
 * default: correct ⇔ the move stayed within ±NEUTRAL_BOUND_PCT.
 */
export function expectationFor(stance: OpinionStance): OutcomeExpectation {
  switch (stance) {
    case 'bullish':
      return { kind: 'bullish', positiveReturn: true }
    case 'bearish':
      return { kind: 'bearish', negativeReturn: true }
    case 'neutral':
      return { kind: 'neutral', bounded: true }
  }
}

/**
 * Whether the observed signed return matched the opinion's directional
 * expectation. `undefined` when the expectation makes no directional claim
 * (an unbounded neutral opinion).
 */
export function directionCorrectFor(
  stance: OpinionStance,
  returnPercent: number,
  expectation: OutcomeExpectation = expectationFor(stance)
): boolean | undefined {
  switch (expectation.kind) {
    case 'bullish':
      return expectation.positiveReturn ? returnPercent > 0 : returnPercent < 0
    case 'bearish':
      return expectation.negativeReturn ? returnPercent < 0 : returnPercent > 0
    case 'neutral':
      return expectation.bounded
        ? Math.abs(returnPercent) <= NEUTRAL_BOUND_PCT + NEUTRAL_BOUND_EPSILON_PCT
        : undefined
  }
}

/**
 * Peak-to-trough decline over a close series, as a positive percent in
 * 0..100 (0 = never below the running peak).
 */
export function maxDrawdownPct(closes: number[]): number {
  let peak = -Infinity
  let maxDrawdown = 0
  for (const close of closes) {
    if (close > peak) peak = close
    if (peak > 0) {
      const drawdown = ((peak - close) / peak) * 100
      if (drawdown > maxDrawdown) maxDrawdown = drawdown
    }
  }
  return maxDrawdown
}

const barMs = (bar: Kline): number => bar.timestamp * 1000

const normalizeSymbol = (symbol: string): string => symbol.trim().toUpperCase()

const catalog = new InstrumentResolver(DEFAULT_INSTRUMENT_CATALOG)

/**
 * Symbols a bar for this opinion may carry. The provider router resolves the
 * requested symbol the same way and labels bars with the answering provider's
 * alias, so Massive returns `AAPL` bars for `AAPL.US`.
 */
function acceptedSymbols(symbol: string): Set<string> {
  const accepted = new Set([normalizeSymbol(symbol)])
  const resolution = catalog.resolve(symbol)
  if (resolution.status === 'resolved') {
    for (const alias of resolution.instrument.providerAliases) {
      accepted.add(normalizeSymbol(alias.symbol))
    }
  }
  return accepted
}

function unable(
  opinion: ResearchOpinion,
  reason: OutcomeUnableReason,
  entryPrice: number | undefined,
  evaluatedAt: number,
  version: string
): ResearchOutcome {
  return {
    id: `outcome-${opinion.id}`,
    opinionId: opinion.id,
    horizon: opinion.horizon,
    evaluatedAt,
    entryPrice,
    status: 'unable' as OutcomeStatus,
    reason,
    outcomeEngineVersion: version,
  }
}

/**
 * Evaluates one opinion against post-creation price history.
 *
 * Measured window: `[createdAt, horizonEnd]`. Only bars inside it participate —
 * prices from before the opinion existed never set the entry and never count
 * toward drawdown, because the author could not have acted on them.
 *
 * Price validity: a bar counts only when its close is finite and greater than
 * zero. A halted session or provider placeholder is not a traded price, so it is
 * skipped rather than allowed to anchor the entry, set the exit, or enter the
 * drawdown series. Skipping keeps one bad print from discarding an otherwise
 * measurable opinion; when nothing valid remains the outcome is `unable`.
 *
 * Bar ownership and time trust: a bar for another instrument, or one flagged
 * `timestampUnverified`, is skipped in the same way. Neither can show how this
 * opinion's instrument moved inside the window.
 *
 * Entry resolution: `opinion.entryPrice` when snapshotted at creation;
 * otherwise the FIRST valid close inside the window (never a backfilled quote).
 * Exit is the last valid close inside the window; when the series is shorter
 * than the horizon, that last observable close stands in (an honest measurement
 * of the observable window).
 *
 * When no valid bar falls inside the window — the opinion is too new, the symbol
 * stopped trading, or every close in range was invalid — the outcome is
 * `unable`/`no-window-data` rather than a figure derived from unrelated history.
 */
export class OutcomeEngine {
  evaluate(
    opinion: ResearchOpinion,
    history: Kline[] | null,
    options: EvaluateOptions = {}
  ): ResearchOutcome {
    const evaluatedAt = options.now ?? Date.now()
    const version = options.version ?? OUTCOME_ENGINE_VERSION

    // No market data at all: nothing to measure.
    if (!history || history.length === 0) {
      return unable(
        opinion,
        opinion.entryPrice === undefined ? 'entry-unknown' : 'no-price-data',
        opinion.entryPrice,
        evaluatedAt,
        version
      )
    }

    const end = horizonEndMs(opinion)

    // The measured window is [createdAt, horizonEnd]. Bars from before the
    // opinion existed are not part of its outcome: using them would let history
    // the author never saw set the entry price and inflate drawdown.
    //
    // Timestamps and closes are validated BEFORE sorting: a non-finite
    // timestamp (NaN/Infinity) breaks the comparator's ordering and scrambles
    // valid bars around it, and a non-finite or non-positive close is not a
    // traded price. Filtering into a fresh array first keeps the caller's input
    // untouched and ensures every remaining bar compares cleanly.
    const symbols = acceptedSymbols(opinion.symbol)
    const windowBars = history
      .filter((bar) => {
        const ms = barMs(bar)
        return (
          typeof bar.symbol === 'string' &&
          symbols.has(normalizeSymbol(bar.symbol)) &&
          !bar.timestampUnverified &&
          Number.isFinite(ms) &&
          ms >= opinion.createdAt &&
          ms <= end &&
          Number.isFinite(bar.close) &&
          bar.close > 0
        )
      })
      .sort((a, b) => barMs(a) - barMs(b))
    if (windowBars.length === 0) {
      // Nothing observable inside the window: no price reached it yet, the
      // symbol stopped trading, or every close in range was invalid. Never
      // fabricate a figure from unrelated history.
      return unable(opinion, 'no-window-data', opinion.entryPrice, evaluatedAt, version)
    }

    // Entry: opinion snapshot first, else the first VALID close inside the window.
    const entry = opinion.entryPrice ?? windowBars[0].close
    if (typeof entry !== 'number' || !Number.isFinite(entry) || entry <= 0) {
      // Reachable only for a bad snapshot: windowBars[0].close is already valid.
      return unable(opinion, 'entry-unknown', entry, evaluatedAt, version)
    }

    // Exit: close of the last VALID bar inside the window. When the series is
    // shorter than the horizon this is the last observable close (honest
    // measurement of the observable window).
    const exit = windowBars[windowBars.length - 1].close
    const windowCloses = windowBars.map((bar) => bar.close)
    const returnPercent = ((exit - entry) / entry) * 100

    const outcome: ResearchOutcome = {
      id: `outcome-${opinion.id}`,
      opinionId: opinion.id,
      horizon: opinion.horizon,
      evaluatedAt,
      entryPrice: entry,
      exitPrice: exit,
      returnPercent,
      directionCorrect: directionCorrectFor(opinion.stance, returnPercent),
      maximumDrawdown: maxDrawdownPct(windowCloses),
      status: 'evaluated',
      outcomeEngineVersion: version,
    }
    if (options.benchmarkReturn !== undefined) {
      outcome.benchmarkReturn = options.benchmarkReturn
    }
    return outcome
  }
}
