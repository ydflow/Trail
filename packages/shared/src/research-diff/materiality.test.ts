import { describe, expect, it } from 'bun:test'
import type { ResearchChange } from '@finagent/core'
import {
  isMaterial,
  MATERIAL_CONFIDENCE_DELTA,
  MATERIAL_PRICE_MOVE_PCT,
} from './materiality.ts'

function change(overrides: Partial<ResearchChange>): ResearchChange {
  return {
    category: 'technical',
    label: 'Price',
    direction: 'improved',
    material: false,
    evidence: [],
    ...overrides,
  }
}

describe('isMaterial', () => {
  it('marks price moves at/above MATERIAL_PRICE_MOVE_PCT as material', () => {
    expect(isMaterial(change({ before: 100, after: 104.9 }))).toBe(false)
    expect(isMaterial(change({ before: 100, after: 105 }))).toBe(true)
    expect(isMaterial(change({ before: 100, after: 95 }))).toBe(true)
    expect(isMaterial(change({ before: 100, after: 95.1 }))).toBe(false)
    expect(MATERIAL_PRICE_MOVE_PCT).toBe(5)
  })

  it('includes exactly 5% rises and declines across price scales', () => {
    expect(isMaterial(change({ before: 0.2, after: 0.21 }))).toBe(true)
    expect(isMaterial(change({ before: 0.2, after: 0.19 }))).toBe(true)
    expect(isMaterial(change({ before: 2.2, after: 2.31 }))).toBe(true)
    expect(isMaterial(change({ before: 9, after: 9.45 }))).toBe(true)
    expect(isMaterial(change({ before: 12.5, after: 13.125 }))).toBe(true)
    expect(isMaterial(change({ before: 12.5, after: 11.875 }))).toBe(true)
    expect(isMaterial(change({ before: ' 0.20 ', after: '0.21' }))).toBe(true)
  })

  it('keeps price moves just below 5% immaterial', () => {
    expect(isMaterial(change({ before: 0.2, after: 0.209 }))).toBe(false)
    expect(isMaterial(change({ before: 0.2, after: 0.191 }))).toBe(false)
    expect(isMaterial(change({ before: 0.2, after: 0.2099 }))).toBe(false)
    expect(isMaterial(change({ before: 0.2, after: 0.209999999999 }))).toBe(false)
    expect(isMaterial(change({ before: 0.2, after: 0.20999999999999996 }))).toBe(false)
    expect(isMaterial(change({ before: 0.2, after: 0.19000000000000003 }))).toBe(false)
  })

  it('never treats a missing or zero base price as material', () => {
    expect(isMaterial(change({ before: undefined, after: 105 }))).toBe(false)
    expect(isMaterial(change({ before: 0, after: 10 }))).toBe(false)
    expect(isMaterial(change({ before: '100', after: '110' }))).toBe(true)
  })

  it('does not turn missing price values into material drops to zero', () => {
    expect(isMaterial(change({ before: 100, after: undefined }))).toBe(false)
    expect(isMaterial(change({ before: 100, after: '' }))).toBe(false)
    expect(isMaterial(change({ before: 100, after: '  ' }))).toBe(false)
  })

  it('marks verdict flips (positive ↔ negative) as material', () => {
    expect(
      isMaterial(
        change({
          label: 'Verdict',
          category: 'valuation',
          before: 'positive',
          after: 'negative',
          direction: 'worsened',
        })
      )
    ).toBe(true)
    expect(
      isMaterial(
        change({
          label: 'Verdict',
          category: 'valuation',
          before: 'negative',
          after: 'positive',
          direction: 'improved',
        })
      )
    ).toBe(true)
  })

  it('does not mark non-flip verdict transitions as material', () => {
    expect(
      isMaterial(
        change({
          label: 'Verdict',
          category: 'technical',
          before: 'positive',
          after: 'neutral',
          direction: 'worsened',
        })
      )
    ).toBe(false)
    expect(
      isMaterial(
        change({
          label: 'Verdict',
          category: 'technical',
          before: 'neutral',
          after: 'positive',
          direction: 'improved',
        })
      )
    ).toBe(false)
    expect(
      isMaterial(
        change({
          label: 'Verdict',
          category: 'technical',
          before: 'unavailable',
          after: 'positive',
          direction: 'improved',
        })
      )
    ).toBe(false)
  })

  it('marks rating label changes as material', () => {
    expect(
      isMaterial(
        change({
          label: 'Rating',
          category: 'analyst-rating',
          before: 'Buy',
          after: 'Sell',
          direction: 'worsened',
        })
      )
    ).toBe(true)
    expect(
      isMaterial(
        change({
          label: 'Rating',
          category: 'analyst-rating',
          before: 'Buy',
          after: 'Buy',
          direction: 'unchanged',
        })
      )
    ).toBe(false)
  })

  it('marks confidence deltas at/above MATERIAL_CONFIDENCE_DELTA as material', () => {
    expect(MATERIAL_CONFIDENCE_DELTA).toBe(0.25)
    expect(
      isMaterial(
        change({
          label: 'Confidence',
          category: 'sentiment',
          before: 0.5,
          after: 0.74,
          direction: 'improved',
        })
      )
    ).toBe(false)
    expect(
      isMaterial(
        change({
          label: 'Confidence',
          category: 'sentiment',
          before: 0.5,
          after: 0.75,
          direction: 'improved',
        })
      )
    ).toBe(true)
    expect(
      isMaterial(
        change({
          label: 'Confidence',
          category: 'sentiment',
          before: 0.5,
          after: 0.25,
          direction: 'worsened',
        })
      )
    ).toBe(true)
  })

  it('marks a 0.25 confidence delta as material despite binary float error', () => {
    // 0.57 - 0.32 === 0.24999999999999994 in IEEE-754 floats
    expect(
      isMaterial(
        change({ label: 'Confidence', category: 'sentiment', before: 0.32, after: 0.57, direction: 'improved' })
      )
    ).toBe(true)
    expect(
      isMaterial(
        change({ label: 'Confidence', category: 'sentiment', before: 0.57, after: 0.32, direction: 'worsened' })
      )
    ).toBe(true)
    expect(
      isMaterial(
        change({ label: 'Confidence', category: 'sentiment', before: 0.04, after: 0.29, direction: 'improved' })
      )
    ).toBe(true)
    expect(
      isMaterial(
        change({ label: 'Confidence', category: 'sentiment', before: 0.32, after: 0.5699, direction: 'improved' })
      )
    ).toBe(false)
  })

  it('does not turn missing confidence values into material drops to zero', () => {
    expect(isMaterial(change({ label: 'Confidence', before: 0.7, after: undefined }))).toBe(false)
    expect(isMaterial(change({ label: 'Confidence', before: 0.7, after: '' }))).toBe(false)
    expect(isMaterial(change({ label: 'Confidence', before: 0.7, after: '  ' }))).toBe(false)
  })

  it('marks new risks and new earnings sections as material', () => {
    expect(
      isMaterial(
        change({
          category: 'risk',
          label: 'Risk',
          direction: 'new',
          after: 'Regulatory scrutiny',
        })
      )
    ).toBe(true)
    expect(
      isMaterial(
        change({
          category: 'earnings',
          label: 'Section',
          direction: 'new',
          after: 'Earnings',
        })
      )
    ).toBe(true)
    expect(
      isMaterial(
        change({
          category: 'growth',
          label: 'Catalyst',
          direction: 'new',
          after: 'New catalyst',
        })
      )
    ).toBe(false)
    expect(
      isMaterial(
        change({
          category: 'risk',
          label: 'Risk',
          direction: 'removed',
          before: 'Competition',
        })
      )
    ).toBe(false)
  })
})
