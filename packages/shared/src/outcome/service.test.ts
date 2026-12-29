import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import type { Kline } from '@finagent/core'
import { JsonFileStore } from '../storage/json-file-store.ts'
import { HORIZON_MS } from './engine.ts'
import { OutcomeRepository } from './repository.ts'
import { OutcomeService } from './service.ts'
import { dailyBars, makeOpinion, makeReport, NOW_MS } from './test-helpers.ts'

let dir = ''
let repository: OutcomeRepository
let service: OutcomeService

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'finagent-outcome-svc-'))
  repository = new OutcomeRepository(new JsonFileStore(dir))
  service = new OutcomeService({ repository, now: () => NOW_MS })
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

function dueOpinion(id: string, symbol: string, overrides: Partial<Parameters<typeof makeOpinion>[0]> = {}) {
  return makeOpinion({
    id,
    symbol,
    reportId: `report-${id}`,
    createdAt: NOW_MS - HORIZON_MS['1m'] - 1000,
    ...overrides,
  })
}

/** Bars anchored at the due opinion's creation so they fall inside the horizon. */
function barsForDue(closes: number[], symbol = 'AAPL.US'): Kline[] {
  const createdAtSec = Math.floor((NOW_MS - HORIZON_MS['1m'] - 1000) / 1000)
  return dailyBars(createdAtSec, closes, symbol)
}

describe('OutcomeService.createOpinionFromReport', () => {
  it('persists the opinion and round-trips it', async () => {
    const saved = await service.createOpinionFromReport(makeReport())
    expect(saved.id).toBe('opinion-report-r1')
    expect(saved.stance).toBe('bullish')
    expect(saved.entryPrice).toBe(150)
    expect(await repository.getOpinion(saved.id)).toEqual(saved)
  })

  it('is idempotent per report', async () => {
    const report = makeReport()
    await service.createOpinionFromReport(report)
    await service.createOpinionFromReport(report)
    expect(await repository.listOpinions()).toHaveLength(1)
  })
})

describe('OutcomeService.evaluateDue', () => {
  it('persists a completed report and due evaluation when they overlap', async () => {
    class SlowReadStore extends JsonFileStore {
      async read<T>(file: string, fallback: T): Promise<T> {
        const snapshot = await super.read(file, fallback)
        await new Promise((resolve) => setTimeout(resolve, 20))
        return snapshot
      }
    }
    const concurrentRepository = new OutcomeRepository(new SlowReadStore(dir))
    const concurrentService = new OutcomeService({ repository: concurrentRepository, now: () => NOW_MS })
    const due = dueOpinion('opinion-due', 'AAPL.US')
    await concurrentRepository.saveOpinion(due)

    const [newOpinion, outcomes] = await Promise.all([
      concurrentService.createOpinionFromReport(makeReport()),
      concurrentService.evaluateDue(NOW_MS, async () => barsForDue([100, 110])),
    ])

    expect(outcomes).toHaveLength(1)
    // A fresh reader verifies both service paths reached the real JSON file.
    expect(await repository.getOpinion(newOpinion.id)).toEqual(newOpinion)
    expect(await repository.getOpinion(due.id)).toEqual(due)
    expect(await repository.getOutcomeByOpinionId(due.id)).toEqual(outcomes[0])
    expect(await repository.listDueOpinions(NOW_MS)).toEqual([])
  })

  it('evaluates due opinions with the injected fetcher and stores outcomes', async () => {
    const aapl = dueOpinion('opinion-aapl', 'AAPL.US', { entryPrice: 100 })
    const msft = dueOpinion('opinion-msft', 'MSFT.US', { entryPrice: 50 })
    await repository.saveOpinion(aapl)
    await repository.saveOpinion(msft)

    const fetcher = async (symbol: string): Promise<Kline[] | null> => {
      if (symbol === 'AAPL.US') return barsForDue([100, 110], symbol)
      return barsForDue([50, 45], symbol)
    }

    const outcomes = await service.evaluateDue(NOW_MS, fetcher)

    expect(outcomes).toHaveLength(2)
    const byOpinion = new Map(outcomes.map((o) => [o.opinionId, o]))
    expect(byOpinion.get('opinion-aapl')?.returnPercent).toBeCloseTo(10, 5)
    expect(byOpinion.get('opinion-aapl')?.directionCorrect).toBe(true)
    expect(byOpinion.get('opinion-msft')?.returnPercent).toBeCloseTo(-10, 5)
    expect(byOpinion.get('opinion-msft')?.directionCorrect).toBe(false)
    expect(byOpinion.get('opinion-msft')?.evaluatedAt).toBe(NOW_MS)

    // Round-trip: outcomes are persisted and no longer due.
    expect(await repository.getOutcomeByOpinionId('opinion-aapl')).toBeDefined()
    expect(await repository.listDueOpinions(NOW_MS)).toEqual([])
  })

  it('returns [] without an injected fetcher (documented no-op)', async () => {
    await repository.saveOpinion(dueOpinion('opinion-aapl', 'AAPL.US'))
    expect(await service.evaluateDue(NOW_MS)).toEqual([])
    expect(await repository.listDueOpinions(NOW_MS)).toHaveLength(1)
  })

  it('fetches history once per symbol across due opinions', async () => {
    await repository.saveOpinion(dueOpinion('opinion-a1', 'AAPL.US'))
    await repository.saveOpinion(dueOpinion('opinion-a2', 'AAPL.US'))
    await repository.saveOpinion(dueOpinion('opinion-m1', 'MSFT.US'))

    let fetches = 0
    const fetcher = async (symbol: string): Promise<Kline[] | null> => {
      fetches += 1
      return barsForDue([100, 110], symbol)
    }

    const outcomes = await service.evaluateDue(NOW_MS, fetcher)
    expect(outcomes).toHaveLength(3)
    expect(fetches).toBe(2)
  })

  it('does not evaluate opinions that are not due yet', async () => {
    await repository.saveOpinion(makeOpinion({ id: 'opinion-young', createdAt: NOW_MS - 1000 }))
    const fetcher = async (): Promise<Kline[] | null> => barsForDue([100, 110])
    expect(await service.evaluateDue(NOW_MS, fetcher)).toEqual([])
  })

  it('stores an unable outcome when the fetcher returns null', async () => {
    await repository.saveOpinion(dueOpinion('opinion-null', 'AAPL.US'))
    const fetcher = async (): Promise<Kline[] | null> => null
    const outcomes = await service.evaluateDue(NOW_MS, fetcher)
    expect(outcomes).toHaveLength(1)
    expect(outcomes[0].status).toBe('unable')
    expect(outcomes[0].reason).toBe('no-price-data')
    expect(await repository.getOutcomeByOpinionId('opinion-null')).toBeDefined()
  })

  it.each([
    { entryPrice: 100, reason: 'no-price-data' },
    { entryPrice: undefined, reason: 'entry-unknown' },
  ])('retries missing prices and replaces the $reason outcome after recovery', async ({ entryPrice, reason }) => {
    await repository.saveOpinion(dueOpinion('opinion-retry', '600519.SH', { entryPrice }))
    let fetches = 0
    let history: Kline[] | null = null
    const fetcher = async (): Promise<Kline[] | null> => {
      fetches += 1
      return history
    }

    await service.evaluateDue(NOW_MS, fetcher)
    expect(await repository.listOutcomes()).toMatchObject([{ status: 'unable', reason }])

    history = barsForDue([100, 110], '600519.SH')
    const recovered = await service.evaluateDue(NOW_MS + 10_000, fetcher)
    expect(fetches).toBe(2)
    expect(recovered).toHaveLength(1)
    expect(recovered[0]).toMatchObject({
      status: 'evaluated',
      evaluatedAt: NOW_MS + 10_000,
      entryPrice: 100,
      exitPrice: 110,
    })
    expect(recovered[0].reason).toBeUndefined()

    const reloaded = new OutcomeRepository(new JsonFileStore(dir))
    expect(await reloaded.listOutcomes()).toEqual(recovered)
    expect(await service.evaluateDue(NOW_MS + 20_000, fetcher)).toEqual([])
    expect(fetches).toBe(2)
  })

  it('keeps one unable outcome while prices stay missing', async () => {
    await repository.saveOpinion(dueOpinion('opinion-missing', '600519.SH'))
    const responses: (Kline[] | null)[] = [null, [], null]
    let fetches = 0
    const fetcher = async (): Promise<Kline[] | null> => responses[fetches++]

    for (const offset of [0, 10_000, 20_000]) {
      await service.evaluateDue(NOW_MS + offset, fetcher)
      const reloaded = new OutcomeRepository(new JsonFileStore(dir))
      const outcomes = await reloaded.listOutcomes()
      expect(outcomes).toHaveLength(1)
      expect(outcomes[0]).toMatchObject({
        opinionId: 'opinion-missing',
        status: 'unable',
        reason: 'no-price-data',
        evaluatedAt: NOW_MS + offset,
      })
    }
    expect(fetches).toBe(3)
  })

  it('does not fetch again after a successful evaluation', async () => {
    await repository.saveOpinion(dueOpinion('opinion-done', '600519.SH'))
    let fetches = 0
    const fetcher = async (symbol: string): Promise<Kline[] | null> => {
      fetches += 1
      return barsForDue([100, 110], symbol)
    }

    const first = await service.evaluateDue(NOW_MS, fetcher)
    expect(first).toMatchObject([{ status: 'evaluated' }])
    expect(await service.evaluateDue(NOW_MS + 10_000, fetcher)).toEqual([])
    expect(fetches).toBe(1)
    expect(await new OutcomeRepository(new JsonFileStore(dir)).listOutcomes()).toEqual(first)
  })

  it.each([
    { entryPrice: 100, history: barsForDue([0], '600519.SH'), reason: 'no-window-data' },
    { entryPrice: 0, history: barsForDue([100, 110], '600519.SH'), reason: 'entry-unknown' },
  ])('does not retry $reason when price history was available', async ({ entryPrice, history, reason }) => {
    await repository.saveOpinion(dueOpinion('opinion-final', '600519.SH', { entryPrice }))
    let fetches = 0
    const fetcher = async (): Promise<Kline[] | null> => {
      fetches += 1
      return history
    }

    const first = await service.evaluateDue(NOW_MS, fetcher)
    expect(first).toMatchObject([{ status: 'unable', reason }])
    expect(await service.evaluateDue(NOW_MS + 10_000, fetcher)).toEqual([])
    expect(fetches).toBe(1)
    expect(await repository.listOutcomes()).toMatchObject([{ status: 'unable', reason, evaluatedAt: NOW_MS }])
  })

  const untrustedBars: { label: string; overrides: Partial<Kline> }[] = [
    { label: 'another symbol', overrides: { symbol: 'MSFT.US' } },
    { label: 'an unverified timestamp', overrides: { timestampUnverified: true } },
  ]

  it.each(untrustedBars)('stores an outcome that ignores a bar with $label', async ({ overrides }) => {
    await repository.saveOpinion(dueOpinion('opinion-mixed', 'AAPL.US'))
    const [first, second, stray] = barsForDue([100, 110, 40])

    await service.evaluateDue(NOW_MS, async () => [first, second, { ...stray, ...overrides }])

    const reloaded = new OutcomeRepository(new JsonFileStore(dir))
    expect(await reloaded.getOutcomeByOpinionId('opinion-mixed')).toMatchObject({
      status: 'evaluated',
      entryPrice: 100,
      exitPrice: 110,
      returnPercent: 10,
      directionCorrect: true,
      maximumDrawdown: 0,
    })
  })

  it.each(untrustedBars)('stores no-window-data when every bar has $label', async ({ overrides }) => {
    await repository.saveOpinion(dueOpinion('opinion-untrusted', 'AAPL.US'))
    const bars = barsForDue([100, 110]).map((bar) => ({ ...bar, ...overrides }))

    await service.evaluateDue(NOW_MS, async () => bars)

    const reloaded = new OutcomeRepository(new JsonFileStore(dir))
    const stored = await reloaded.getOutcomeByOpinionId('opinion-untrusted')
    expect(stored).toMatchObject({ status: 'unable', reason: 'no-window-data', entryPrice: 100 })
    expect(stored?.exitPrice).toBeUndefined()
    expect(stored?.returnPercent).toBeUndefined()
  })

  it('stores an evaluated outcome for a provider alias of the same listing', async () => {
    await repository.saveOpinion(dueOpinion('opinion-alias', 'AAPL.US'))

    await service.evaluateDue(NOW_MS, async () => barsForDue([100, 110], 'AAPL'))

    const reloaded = new OutcomeRepository(new JsonFileStore(dir))
    expect(await reloaded.getOutcomeByOpinionId('opinion-alias')).toMatchObject({
      status: 'evaluated',
      exitPrice: 110,
    })
  })
})
