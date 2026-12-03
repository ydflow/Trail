import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import type { ResearchDiff } from '@finagent/core'
import { JsonFileStore } from '../storage/json-file-store.ts'
import { withWriteLock } from '../storage/write-lock.ts'
import { createGate, ObservedReadStore, PausedReadStore, RejectOnceStore, within } from '../storage/write-lock.test-utils.ts'
import { diffIdFor } from './diff-service.ts'
import { ResearchDiffRepository } from './repository.ts'

let dir = ''
let store: JsonFileStore

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'finagent-diff-'))
  store = new JsonFileStore(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

function diff(id: string, symbol: string, generatedAt: number, previousReportId = 'prev'): ResearchDiff {
  return {
    id,
    symbol,
    previousReportId,
    currentReportId: id,
    generatedAt,
    changes: [],
    material: false,
    summary: 'test diff',
  }
}

describe('ResearchDiffRepository', () => {
  it('round-trips a diff across repository instances (restart)', async () => {
    const saved = diff('d1', 'NVDA.US', 1_700_000_000_000)
    await new ResearchDiffRepository(store).save(saved)

    const repo = new ResearchDiffRepository(new JsonFileStore(dir))
    expect(await repo.get('d1')).toEqual(saved)
    expect(await repo.get('missing')).toBeUndefined()
  })

  it('returns the latest diff per symbol', async () => {
    const repo = new ResearchDiffRepository(store)
    await repo.save(diff('d-old', 'NVDA.US', 1_700_000_000_000))
    await repo.save(diff('d-new', 'NVDA.US', 1_700_086_400_000))
    await repo.save(diff('d-aaple', 'AAPL.US', 1_700_086_400_000))

    const latest = await repo.getBySymbol('NVDA.US')
    expect(latest?.id).toBe('d-new')
    expect((await repo.getBySymbol('nvda.us'))?.id).toBe('d-new')
    expect((await repo.getBySymbol('AAPL.US'))?.id).toBe('d-aaple')
    expect(await repo.getBySymbol('MSFT.US')).toBeUndefined()
  })

  it('upserts by id instead of duplicating', async () => {
    const repo = new ResearchDiffRepository(store)
    await repo.save(diff('d1', 'NVDA.US', 1_700_000_000_000))
    await repo.save(diff('d1', 'NVDA.US', 1_700_086_400_000))
    expect(await repo.list()).toHaveLength(1)
    expect((await repo.get('d1'))?.generatedAt).toBe(1_700_086_400_000)
  })

  it('persists a full diff with changes and thesisImpact', async () => {
    const full: ResearchDiff = {
      ...diff('d-full', 'NVDA.US', 1_700_000_000_000),
      material: true,
      changes: [
        {
          category: 'valuation',
          label: 'Verdict',
          before: 'positive',
          after: 'negative',
          direction: 'worsened',
          material: true,
          evidence: ['capability:company.valuation run:r1 fetchedAt:1700000000000'],
        },
      ],
      thesisImpact: { direction: 'invalidated', summary: 'verdict flipped' },
    }
    const repo = new ResearchDiffRepository(store)
    await repo.save(full)
    expect(await repo.get('d-full')).toEqual(full)
  })

  it('keeps the stable id derivable from the report pair', () => {
    expect(diffIdFor('report-a', 'report-b')).toBe(diffIdFor('report-a', 'report-b'))
    expect(diffIdFor('report-a', 'report-b')).not.toBe(diffIdFor('report-b', 'report-a'))
  })

  it('persists concurrent saves across stores and retains newest-first order', async () => {
    const firstStore = new PausedReadStore(dir, 'research-diffs.json')
    const secondStore = new ObservedReadStore(join(dir, '.'))
    const older = diff('older', 'TEST.US', 1_700_000_000_000)
    const newer = diff('newer', 'TEST.US', 1_700_086_400_000)
    const first = new ResearchDiffRepository(firstStore).save(older)
    await within(firstStore.captured.promise)
    const second = new ResearchDiffRepository(secondStore).save(newer)
    const settled = Promise.allSettled([first, second])
    try {
      if (secondStore.readStarts > 0) await second
    } finally {
      firstStore.resume.release()
      await settled
    }
    expect(await settled).toEqual([
      { status: 'fulfilled', value: undefined }, { status: 'fulfilled', value: undefined },
    ])
    const reopened = new ResearchDiffRepository(new JsonFileStore(dir))
    expect(await reopened.list()).toEqual([newer, older])
    expect(JSON.parse(await readFile(firstStore.resolve('research-diffs.json'), 'utf8'))).toEqual({ diffs: [newer, older] })
    expect(await reopened.getBySymbol('test.us')).toEqual(newer)
  })

  it('waits for the shared resolved-file lock before reading', async () => {
    const observed = new ObservedReadStore(dir)
    const entered = createGate()
    const release = createGate()
    const holder = withWriteLock(observed.resolve('research-diffs.json'), async () => { entered.release(); await release.promise })
    await entered.promise
    const save = new ResearchDiffRepository(observed).save(diff('queued', 'TEST.US', 1_700_000_000_000))
    let readsWhileHeld = -1
    try {
      await Promise.resolve()
      await Promise.resolve()
      readsWhileHeld = observed.readStarts
    } finally {
      release.release()
      await Promise.all([holder, save])
    }
    expect(readsWhileHeld).toBe(0)
  })

  it('does not block a separate root using the same relative filename', async () => {
    const firstStore = new PausedReadStore(join(dir, 'one'), 'research-diffs.json')
    const first = new ResearchDiffRepository(firstStore).save(diff('one', 'TEST.US', 1_700_000_000_000))
    await within(firstStore.captured.promise)
    const other = new ResearchDiffRepository(new JsonFileStore(join(dir, 'two')))
    const saved = diff('two', 'TEST.US', 1_700_000_000_000)
    const second = other.save(saved)
    const settled = Promise.allSettled([first, second])
    try {
      await within(second)
      expect(await other.list()).toEqual([saved])
    } finally {
      firstStore.resume.release()
      await settled
    }
  })

  it('releases the lock after a rejected write without losing the next save', async () => {
    const failure = new Error('Expected fixture write failure')
    const first = new ResearchDiffRepository(new RejectOnceStore(dir, failure)).save(diff('failed', 'TEST.US', 1_700_000_000_000))
    const saved = diff('saved', 'TEST.US', 1_700_000_000_000)
    const second = new ResearchDiffRepository(new JsonFileStore(dir)).save(saved)
    const results = await within(Promise.allSettled([first, second]))
    expect(results[0]).toEqual({ status: 'rejected', reason: failure })
    expect(results[1]).toEqual({ status: 'fulfilled', value: undefined })
    expect(await new ResearchDiffRepository(new JsonFileStore(dir)).list()).toEqual([saved])
  })
})
