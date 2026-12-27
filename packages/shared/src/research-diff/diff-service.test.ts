import { describe, expect, it } from 'bun:test'
import type {
  EvidenceRef,
  ResearchChange,
  ResearchReport,
  ResearchSection,
} from '@finagent/core'
import { buildDiff, diffIdFor, thesisImpactFromDiff } from './diff-service.ts'
import { createMarketIntradayCapability } from '../capabilities/manifests/market-intraday.ts'
import { createMarketKlineCapability } from '../capabilities/manifests/market-kline.ts'
import { createMarketQuoteCapability } from '../capabilities/manifests/market-quote.ts'
import { createCompanyRatingsCapability, createMarketTradesCapability } from '../capabilities/manifests/phase-two.ts'

function evidence(capabilityId: string, runId: string, summary: string): EvidenceRef {
  return {
    capabilityId,
    runId,
    claim: `evidence from ${capabilityId}`,
    fetchedAt: 1_700_000_000_000,
    summary,
  }
}

function section(
  key: string,
  verdict: ResearchSection['verdict'],
  title: string,
  summary: string,
  evidenceRefs: EvidenceRef[] = []
): ResearchSection {
  return { key, title, verdict, summary, evidence: evidenceRefs }
}

function report(
  id: string,
  overrides: Partial<ResearchReport> = {}
): ResearchReport {
  return {
    id,
    symbol: 'NVDA.US',
    generatedAt: 1_700_000_000_000,
    strategyId: 'growth-momentum',
    summary: 'synthesis summary',
    stance: 'bullish',
    confidence: 0.7,
    sections: [],
    bullCase: [],
    bearCase: [],
    catalysts: [],
    risks: [],
    capabilityRuns: [],
    runStatus: 'completed',
    ...overrides,
  }
}

/** The canonical fixture pair: every change class present, all deterministic. */
function fixturePair(): { previous: ResearchReport; current: ResearchReport } {
  const previous = report('report-prev', {
    generatedAt: 1_700_000_000_000,
    confidence: 0.7,
    sections: [
      section('valuation', 'positive', 'Valuation', 'Cheap', [
        evidence('company.valuation', 'run-valu-prev', 'Valuation\n-----------------\nSymbol: NVDA.US\nPE: 25.3'),
      ]),
      section('technical', 'neutral', 'Technical', 'Flat', [
        evidence('market.quote', 'run-quote-prev', '[up] NVDA.US: $120.00\nChange: +1.20 (+1.00%)'),
      ]),
      section('analyst-rating', 'positive', 'Analyst Rating', 'Buy', [
        evidence('company.ratings', 'run-rating-prev', 'Ratings for NVDA.US: consensus buy target $140.00.'),
      ]),
    ],
    bullCase: ['AI demand'],
    bearCase: ['Margin pressure'],
    catalysts: ['Earnings beat'],
    risks: ['Competition'],
    capabilityRuns: [
      { runId: 'run-valu-prev', capabilityId: 'company.valuation', status: 'success', fetchedAt: 1_700_000_000_000 },
      { runId: 'run-quote-prev', capabilityId: 'market.quote', status: 'success', fetchedAt: 1_700_000_000_000 },
      { runId: 'run-rating-prev', capabilityId: 'company.ratings', status: 'success', fetchedAt: 1_700_000_000_000 },
    ],
  })

  const current = report('report-cur', {
    generatedAt: 1_700_086_400_000,
    confidence: 0.4,
    sections: [
      section('valuation', 'negative', 'Valuation', 'Expensive', [
        evidence('company.valuation', 'run-valu-cur', 'Valuation\n-----------------\nSymbol: NVDA.US\nPE: 24.1'),
      ]),
      section('technical', 'positive', 'Technical', 'Uptrend', [
        evidence('market.quote', 'run-quote-cur', '[up] NVDA.US: $126.00\nChange: +6.00 (+5.00%)'),
      ]),
      section('analyst-rating', 'positive', 'Analyst Rating', 'Strong Buy', [
        evidence('company.ratings', 'run-rating-cur', 'Ratings for NVDA.US: consensus strong_buy target $150.00.'),
      ]),
      section('earnings', 'neutral', 'Earnings', 'Fresh earnings data', [
        evidence('company.earnings', 'run-eps-cur', 'EPS forecasts for NVDA.US, next mean EPS 1.20.'),
      ]),
    ],
    bullCase: ['AI demand', 'New data center win'],
    bearCase: ['Margin pressure'],
    catalysts: [],
    risks: ['Competition', 'Regulatory scrutiny'],
    capabilityRuns: [
      { runId: 'run-valu-cur', capabilityId: 'company.valuation', status: 'success', fetchedAt: 1_700_086_400_000 },
      { runId: 'run-quote-cur', capabilityId: 'market.quote', status: 'success', fetchedAt: 1_700_086_400_000 },
      { runId: 'run-rating-cur', capabilityId: 'company.ratings', status: 'success', fetchedAt: 1_700_086_400_000 },
      { runId: 'run-eps-cur', capabilityId: 'company.earnings', status: 'success', fetchedAt: 1_700_086_400_000 },
    ],
  })

  return { previous, current }
}

function findChange(diff: { changes: ResearchChange[] }, predicate: (c: ResearchChange) => boolean): ResearchChange {
  const match = diff.changes.find(predicate)
  expect(match).toBeDefined()
  return match as ResearchChange
}

const verdict = (category: string) => (c: ResearchChange) => c.label === 'Verdict' && c.category === category

describe('buildDiff', () => {
  it('classifies a verdict flip as material worsened', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const flip = findChange(diff, verdict('valuation'))
    expect(flip).toMatchObject({
      category: 'valuation',
      label: 'Verdict',
      before: 'positive',
      after: 'negative',
      direction: 'worsened',
      material: true,
    })
  })

  it('classifies a non-flip verdict improvement', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const improved = findChange(diff, verdict('technical'))
    expect(improved).toMatchObject({
      category: 'technical',
      before: 'neutral',
      after: 'positive',
      direction: 'improved',
      material: false,
    })
  })

  it('extracts PE ratio change from evidence summaries (deterministic)', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const pe = findChange(diff, (c) => c.label === 'PE ratio')
    expect(pe).toMatchObject({
      category: 'valuation',
      before: 25.3,
      after: 24.1,
      direction: 'improved',
      material: false,
    })
  })

  it('separates ratings target price from quote price in any evidence order', () => {
    const prevRatings = evidence('company.ratings', 'rprev', 'Ratings for NVDA.US: consensus buy target $140.00.')
    const curRatings = evidence('company.ratings', 'rcur', 'Ratings for NVDA.US: consensus buy target $150.00.')
    const prevQuote = evidence('market.quote', 'qprev', '[up] NVDA.US: $120.00')
    const curQuote = evidence('market.quote', 'qcur', '[up] NVDA.US: $126.00')
    const buildReport = (id: string, refs: EvidenceRef[]) =>
      report(id, { sections: [section('market', 'neutral', 'Market', 'summary', refs)] })
    for (const { prev, cur, hasPrice } of [
      { prev: [prevRatings], cur: [curRatings], hasPrice: false },
      { prev: [prevRatings, prevQuote], cur: [curRatings, curQuote], hasPrice: true },
      { prev: [prevQuote, prevRatings], cur: [curQuote, curRatings], hasPrice: true },
    ]) {
      const diff = buildDiff(buildReport('prev', prev), buildReport('cur', cur))
      expect(findChange(diff, (c) => c.label === 'Target price')).toMatchObject({
        before: 140,
        after: 150,
        evidence: [expect.stringContaining('capability:company.ratings run:rcur')],
      })
      if (hasPrice) {
        expect(findChange(diff, (c) => c.label === 'Price')).toMatchObject({
          before: 120,
          after: 126,
          evidence: [expect.stringContaining('capability:market.quote run:qcur')],
        })
      } else {
        expect(diff.changes.find((c) => c.label === 'Price')).toBeUndefined()
      }
    }
  })

  it('flags a 5% price move as material via the Price change', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const price = findChange(diff, (c) => c.label === 'Price')
    expect(price).toMatchObject({
      category: 'technical',
      before: 120,
      after: 126,
      direction: 'improved',
      material: true,
    })
  })

  it('uses market evidence for mainland prices even when a rating comes first', () => {
    const mainland = (id: string, target: string) => report(id, {
      symbol: '600519.SH',
      strategyId: 'event-driven',
      sections: [
        section('analyst-rating', 'positive', 'Rating', 'Buy', [
          evidence('company.ratings', id, `Ratings for 600519.SH: consensus buy target ${target}.`),
        ]),
      ],
    })
    const previous = mainland('previous', '$140.00')
    const current = mainland('current', '¥150.00')
    const ratings = buildDiff(previous, current)
    expect(ratings.changes.map(change => change.label)).toEqual(['Target price'])
    expect(ratings.material).toBe(false)

    previous.sections.push(section('technical', 'neutral', 'Quote', 'Flat', [
      evidence('market.quote', 'quote-1', '[up] 600519.SH: $120.00'),
    ]))
    current.sections.push(section('technical', 'neutral', 'Quote', 'Flat', [
      evidence('market.quote', 'quote-2', '[up] 600519.SH: ¥121.00'),
    ]))
    const withQuotes = buildDiff(previous, current)
    expect(findChange(withQuotes, c => c.label === 'Price')).toMatchObject({ before: 120, after: 121, material: false })
    expect(findChange(withQuotes, c => c.label === 'Target price')).toMatchObject({ before: 140, after: 150 })
  })

  it('compares a prior dollar-formatted summary with a corrected mainland quote and target', () => {
    const { previous, current } = fixturePair()
    for (const report of [previous, current]) {
      report.symbol = '600519.SH'
      for (const ref of report.sections.flatMap(section => section.evidence)) {
        ref.summary = ref.summary?.replace('NVDA.US', report.symbol)
        if (report === current) ref.summary = ref.summary?.replaceAll('$', '¥')
      }
    }
    const diff = buildDiff(previous, current)
    expect(findChange(diff, c => c.label === 'Price')).toMatchObject({ before: 120, after: 126 })
    expect(findChange(diff, c => c.label === 'Target price')).toMatchObject({ before: 140, after: 150 })
  })

  it('extracts rating label change and target price change', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const rating = findChange(diff, (c) => c.label === 'Rating')
    expect(rating).toMatchObject({
      category: 'analyst-rating',
      before: 'Buy',
      after: 'Strong Buy',
      direction: 'improved',
      material: true,
    })
    const target = findChange(diff, (c) => c.label === 'Target price')
    expect(target).toMatchObject({ before: 140, after: 150, direction: 'improved', material: false })
  })

  it('marks a new earnings section as new material', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const added = findChange(diff, (c) => c.label === 'Section' && c.direction === 'new')
    expect(added).toMatchObject({ category: 'earnings', direction: 'new', material: true })
  })

  it('emits a confidence delta change (material at 0.3)', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const confidence = findChange(diff, (c) => c.label === 'Confidence')
    expect(confidence).toMatchObject({
      category: 'sentiment',
      before: 0.7,
      after: 0.4,
      direction: 'worsened',
      material: true,
    })
  })

  it('marks the diff material for a 0.25 confidence delta despite binary float error', () => {
    const diff = buildDiff(report('old', { confidence: 0.32 }), report('new', { confidence: 0.57 }))
    const confidence = findChange(diff, (c) => c.label === 'Confidence')
    expect(confidence).toMatchObject({ before: 0.32, after: 0.57, direction: 'improved', material: true })
    expect(diff.material).toBe(true)

    const reversed = buildDiff(report('old', { confidence: 0.57 }), report('new', { confidence: 0.32 }))
    expect(findChange(reversed, (c) => c.label === 'Confidence')).toMatchObject({ direction: 'worsened', material: true })
    expect(reversed.material).toBe(true)

    const below = buildDiff(report('old', { confidence: 0.32 }), report('new', { confidence: 0.5699 }))
    expect(findChange(below, (c) => c.label === 'Confidence')).toMatchObject({ material: false })
    expect(below.material).toBe(false)
  })

  it('diffs the bull/catalyst/risk lists', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const bullAdded = findChange(diff, (c) => c.label === 'Bull case point' && c.direction === 'new')
    expect(bullAdded).toMatchObject({ category: 'growth', after: 'New data center win', material: false })
    const catalystRemoved = findChange(diff, (c) => c.label === 'Catalyst' && c.direction === 'removed')
    expect(catalystRemoved).toMatchObject({ category: 'growth', before: 'Earnings beat', material: false })
    const riskAdded = findChange(diff, (c) => c.label === 'Risk' && c.direction === 'new')
    expect(riskAdded).toMatchObject({ category: 'risk', after: 'Regulatory scrutiny', material: true })
  })

  it('emits one new risk per distinct text and counts it once in the summary', () => {
    const current = report('c', { risks: ['Supply disruption', 'Supply disruption'] })
    const diff = buildDiff(report('p'), current)

    expect(diff.changes).toMatchObject([
      { label: 'Risk', after: 'Supply disruption', direction: 'new', material: true },
    ])
    expect(diff.summary).toBe('1 material change(s): Risk (risk).')
    expect(current.risks).toEqual(['Supply disruption', 'Supply disruption'])
  })

  it('emits one removed risk per distinct text and counts it once in the summary', () => {
    const previous = report('p', { risks: ['Supply disruption', 'Supply disruption'] })
    const diff = buildDiff(previous, report('c'))

    expect(diff.changes).toMatchObject([
      { label: 'Risk', before: 'Supply disruption', direction: 'removed' },
    ])
    expect(diff.summary).toBe('1 minor change(s) since the previous report — nothing material.')
    expect(previous.risks).toEqual(['Supply disruption', 'Supply disruption'])
  })

  it('keeps distinct risk changes in first appearance order', () => {
    const risks = ['Supply disruption', 'Regulatory scrutiny', 'Supply disruption']
    const added = buildDiff(report('p'), report('c', { risks }))
    const removed = buildDiff(report('p', { risks }), report('c'))

    expect(added.changes.map((item) => item.after)).toEqual(['Supply disruption', 'Regulatory scrutiny'])
    expect(removed.changes.map((item) => item.before)).toEqual(['Supply disruption', 'Regulatory scrutiny'])
  })

  it('ignores duplicate count changes when risk text exists in both reports', () => {
    const addedDuplicate = buildDiff(
      report('p', { risks: ['Supply disruption'] }),
      report('c', { risks: ['Supply disruption', 'Supply disruption'] })
    )
    const removedDuplicate = buildDiff(
      report('p', { risks: ['Supply disruption', 'Supply disruption'] }),
      report('c', { risks: ['Supply disruption'] })
    )

    expect(addedDuplicate.changes).toEqual([])
    expect(removedDuplicate.changes).toEqual([])
    expect(addedDuplicate.summary).toBe('No changes since the previous report.')
    expect(removedDuplicate.summary).toBe('No changes since the previous report.')
  })

  it('attaches run ids + fetchedAt as evidence on section changes', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const flip = findChange(diff, verdict('valuation'))
    expect(flip.evidence).toHaveLength(1)
    expect(flip.evidence[0]).toContain('capability:company.valuation')
    expect(flip.evidence[0]).toContain('run:run-valu-cur')
    expect(flip.evidence[0]).toMatch(/fetchedAt:\d+/)
    const confidence = findChange(diff, (c) => c.label === 'Confidence')
    expect(confidence.evidence.some((e) => e.includes('run:run-quote-cur'))).toBe(true)
  })

  it('computes the diff material flag from its changes', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    expect(diff.material).toBe(true)
    expect(diff.symbol).toBe('NVDA.US')
    expect(diff.previousReportId).toBe('report-prev')
    expect(diff.currentReportId).toBe('report-cur')
    expect(diff.generatedAt).toBe(current.generatedAt)
  })

  it('produces a stable deterministic id for a report pair', () => {
    const { previous, current } = fixturePair()
    const first = buildDiff(previous, current)
    const second = buildDiff(previous, current)
    expect(first.id).toBe(second.id)
    expect(first.id).toBe(diffIdFor('report-prev', 'report-cur'))
    expect(diffIdFor('a', 'b')).not.toBe(diffIdFor('b', 'a'))
  })

  it('returns no changes for identical reports', () => {
    const base = fixturePair().previous
    const diff = buildDiff(base, report('report-dup', { ...base, id: 'report-dup' }))
    expect(diff.changes).toEqual([])
    expect(diff.material).toBe(false)
  })

  it('does not diff summary prose', () => {
    const { previous, current } = fixturePair()
    const currentProse = { ...current, summary: 'A completely different summary text that changed.' }
    const diff = buildDiff(previous, currentProse)
    const verdictChanges = diff.changes.filter((c) => c.label === 'Verdict')
    expect(verdictChanges).toHaveLength(2)
    // The prose flip alone must not add a change.
    expect(diff.changes.some((c) => c.label === 'Summary')).toBe(false)
  })
})

describe('thesisImpactFromDiff', () => {
  it('invalidates a bullish thesis when a verdict flips negative', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const impact = thesisImpactFromDiff(diff, { stance: 'bullish' })
    expect(impact.direction).toBe('invalidated')
    expect(impact.summary).toContain('flipped to negative')
  })

  it('strengthens a bullish thesis when a verdict flips positive', () => {
    const { previous, current } = fixturePair()
    // Valuation flips negative in the fixture; flip it back for this case.
    const previousSections = previous.sections.map((s) => (s.key === 'valuation' ? { ...s, verdict: 'negative' as const } : s))
    const currentSections = current.sections.map((s) => (s.key === 'valuation' ? { ...s, verdict: 'positive' as const } : s))
    const diff = buildDiff(
      { ...previous, sections: previousSections },
      { ...current, sections: currentSections },
      { thesis: { id: 't1', symbol: 'NVDA.US', stance: 'bullish', summary: '', bullCase: [], bearCase: [], catalysts: [], risks: [], evidenceRefs: [], createdAt: 0, updatedAt: 0, lastReviewedAt: 0 } }
    )
    expect(diff.thesisImpact?.direction).toBe('strengthened')
  })

  it('weakened when a verdict flips without a thesis stance to test', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current)
    const impact = thesisImpactFromDiff(diff)
    expect(impact.direction).toBe('weakened')
  })

  it('weakened on a material new risk', () => {
    const previous = report('p', { risks: [] })
    const current = report('c', { risks: ['Regulatory scrutiny'], confidence: 0.5 })
    const diff = buildDiff(previous, current)
    expect(thesisImpactFromDiff(diff, { stance: 'bullish' }).direction).toBe('weakened')
  })

  it('strengthened on material improvements (price up ≥ 5%)', () => {
    const previous = report('p', {
      confidence: 0.5,
      sections: [section('technical', 'positive', 'Technical', 'Up', [evidence('market.quote', 'run-q1', '[up] NVDA.US: $100.00')])],
    })
    const current = report('c', {
      confidence: 0.5,
      sections: [section('technical', 'positive', 'Technical', 'Up', [evidence('market.quote', 'run-q2', '[up] NVDA.US: $112.00')])],
    })
    const diff = buildDiff(previous, current)
    const price = findChange(diff, (c) => c.label === 'Price')
    expect(price.material).toBe(true)
    expect(thesisImpactFromDiff(diff, { stance: 'bullish' }).direction).toBe('strengthened')
  })

  it('unchanged without any material change', () => {
    const base = report('p', { confidence: 0.5 })
    const diff = buildDiff(base, report('c', { confidence: 0.5 }))
    const impact = thesisImpactFromDiff(diff, { stance: 'bullish' })
    expect(impact.direction).toBe('unchanged')
  })

  it('renders the impact on the diff when a thesis is provided', () => {
    const { previous, current } = fixturePair()
    const diff = buildDiff(previous, current, {
      thesis: { id: 't1', symbol: 'NVDA.US', stance: 'bullish', summary: '', bullCase: [], bearCase: [], catalysts: [], risks: [], evidenceRefs: [], createdAt: 0, updatedAt: 0, lastReviewedAt: 0 },
    })
    expect(diff.thesisImpact).toBeDefined()
    expect(diff.thesisImpact?.direction).toBe('invalidated')
  })

  it('leaves thesisImpact undefined when no thesis exists', () => {
    const { previous, current } = fixturePair()
    expect(buildDiff(previous, current).thesisImpact).toBeUndefined()
  })
})

describe('buildDiff price from K-line summary', () => {
  it('reads the latest close from a multi-line K-line summary', () => {
    const klineSummary = (closes: string[]) =>
      [
        'NVDA.US K-Line (1d)',
        '-----------------',
        ...closes.map((close, index) => `day${index + 1}: O$220.00 H$230.00 L$218.00 C$${close} V1000`),
      ].join('\n')
    const klineSection = (id: string, closes: string[]) =>
      section('technical', 'neutral', 'Technical', 'Range', [
        evidence('market.kline', id, klineSummary(closes)),
      ])
    const previous = report('report-kline-prev', {
      sections: [klineSection('run-kline-prev', ['226.32', '220.10', '217.23'])],
      capabilityRuns: [{ runId: 'run-kline-prev', capabilityId: 'market.kline', status: 'success', fetchedAt: 1_700_000_000_000 }],
    })
    const current = report('report-kline-cur', {
      sections: [klineSection('run-kline-cur', ['226.32', '220.10', '217.23', '214.13'])],
      capabilityRuns: [{ runId: 'run-kline-cur', capabilityId: 'market.kline', status: 'success', fetchedAt: 1_700_086_400_000 }],
    })

    const diff = buildDiff(previous, current)
    const price = findChange(diff, (c) => c.category === 'technical' && c.label === 'Price')
    expect(price.before).toBe(217.23)
    expect(price.after).toBe(214.13)
    expect(price.evidence).toEqual(['capability:market.kline run:run-kline-cur fetchedAt:1700000000000'])
  })
})

describe('buildDiff price from intraday summary', () => {
  async function intradaySummary(symbol: string, points: Array<{ timestamp: number; price: number; volume?: number }>): Promise<string> {
    const cap = createMarketIntradayCapability({
      getIntraday: async (s: string) => points.map((p) => ({ symbol: s, volume: 1, ...p })),
    } as never)
    const result = await cap.execute({ symbol }, { now: () => 1_700_000_000_000 })
    return result.summary ?? ''
  }

  function intradaySection(id: string, summary: string) {
    return section('technical', 'neutral', 'Technical', 'Intraday', [
      evidence('market.intraday', id, summary),
    ])
  }

  it('uses the last intraday price from the real summary', async () => {
    const previous = report('report-intraday-prev', {
      sections: [intradaySection('run-intraday-prev', await intradaySummary('600519.SH', [
        { timestamp: 1_717_918_200, price: 100 },
        { timestamp: 1_717_918_260, price: 103 },
      ]))],
      capabilityRuns: [{ runId: 'run-intraday-prev', capabilityId: 'market.intraday', status: 'success', fetchedAt: 1_700_000_000_000 }],
    })
    const current = report('report-intraday-cur', {
      sections: [intradaySection('run-intraday-cur', await intradaySummary('600519.SH', [
        { timestamp: 1_717_999_000, price: 101 },
        { timestamp: 1_717_999_060, price: 99 },
      ]))],
      capabilityRuns: [{ runId: 'run-intraday-cur', capabilityId: 'market.intraday', status: 'success', fetchedAt: 1_700_086_400_000 }],
    })

    const diff = buildDiff(previous, current)
    const price = findChange(diff, (c) => c.category === 'technical' && c.label === 'Price')
    expect(price.before).toBe(103)
    expect(price.after).toBe(99)
    expect(price.direction).toBe('worsened')
    expect(price.evidence).toEqual(['capability:market.intraday run:run-intraday-cur fetchedAt:1700000000000'])
  })

  it('compares intraday prices by last tick, including edge cases', async () => {
    const build = async (id: string, points: Array<{ timestamp: number; price: number }>) =>
      report(id, {
        sections: [intradaySection(id, await intradaySummary('600519.SH', points))],
        capabilityRuns: [{ runId: id, capabilityId: 'market.intraday', status: 'success', fetchedAt: 1_700_000_000_000 }],
      })

    const firstSameLastDifferent = buildDiff(
      await build('prev-first-same', [{ timestamp: 1, price: 100 }, { timestamp: 2, price: 103 }]),
      await build('cur-first-same', [{ timestamp: 3, price: 100 }, { timestamp: 4, price: 99 }]),
    )
    expect(findChange(firstSameLastDifferent, (c) => c.label === 'Price')).toMatchObject({
      before: 103,
      after: 99,
      direction: 'worsened',
    })

    const lastSameFirstDifferent = buildDiff(
      await build('prev-last-same', [{ timestamp: 1, price: 100 }, { timestamp: 2, price: 103 }]),
      await build('cur-last-same', [{ timestamp: 3, price: 101 }, { timestamp: 4, price: 103 }]),
    )
    expect(lastSameFirstDifferent.changes.find((c) => c.label === 'Price')).toBeUndefined()

    const singlePoint = buildDiff(
      await build('prev-single', [{ timestamp: 1, price: 100 }]),
      await build('cur-single', [{ timestamp: 2, price: 99 }]),
    )
    expect(findChange(singlePoint, (c) => c.label === 'Price')).toMatchObject({
      before: 100,
      after: 99,
    })

    const emptySummary = buildDiff(
      await build('prev-empty', []),
      await build('cur-empty', []),
    )
    expect(emptySummary.changes.find((c) => c.label === 'Price')).toBeUndefined()
  })
})

describe('buildDiff price across summary formats', () => {
  const day = 1_717_918_200
  const single = (capabilityId: string, id: string, summary = '') => report(id, {
    sections: [section('technical', 'neutral', 'Technical', 'Price', [evidence(capabilityId, id, summary)])],
  })

  async function summaries(symbol: string, price: number) {
    const bar = { symbol, timestamp: day, open: 1, high: 999, low: 1, close: price, volume: 1000 }
    const fetchers = {
      getQuote: async () => ({ ...bar, lastPrice: price, prevClose: 1, change: 1, changePercent: 1 }),
      getKline: async () => [{ ...bar, close: 5 }, bar],
      getIntraday: async () => [{ symbol, timestamp: day, price: 5, volume: 1.5 }, { symbol, timestamp: day + 60, price, volume: 2.5 }],
      getTrades: async () => [{ timestamp: day, price, volume: 10 }],
      getInstitutionRating: async () => ({ symbol, recommend: 'buy', target: price }),
    } as never
    const capabilities = [
      createMarketQuoteCapability(fetchers), createMarketKlineCapability(fetchers), createMarketIntradayCapability(fetchers),
      createMarketTradesCapability(fetchers), createCompanyRatingsCapability(fetchers),
    ]
    return Promise.all(capabilities.map(async cap => ({
      id: cap.id, summary: (await cap.execute({ symbol } as never, { now: () => day * 1000 })).summary ?? '',
    })))
  }

  for (const [symbol, unit] of [
    ['600519.SH', '¥'], ['0700.HK', 'HK$'], ['AAPL.US', '$'], ['C6L.SG', ''], ['BABA.HAS', ''], ['000001.SH', ''],
  ]) {
    it(`compares ${symbol} between the dollar format and the current one`, async () => {
      const former = (text: string) => unit
        ? text.replaceAll(unit, '$')
        : text.replace(/(: |[OHLC]|@ |target )(?=\d+\.\d{2}\b)/g, '$1$')
      const before = await summaries(symbol, 414.2)
      const after = await summaries(symbol, 420.5)
      for (const [index, { id, summary }] of before.entries()) {
        const old = single(id, 'old', former(summary))
        expect(old.sections[0].evidence[0].summary).toContain('$414.20')
        expect(summary).toContain(`${unit}414.20`)
        expect(buildDiff(old, single(id, 'same', summary)).changes).toEqual([])
        expect(buildDiff(old, single(id, 'new', after[index].summary)).changes).toMatchObject([{
          label: id === 'company.ratings' ? 'Target price' : 'Price', before: 414.2, after: 420.5, direction: 'improved',
        }])
      }
    })
  }

  it('reads the price that ends a point-in-time quote summary', () => {
    const cutoff = (symbol: string, price: string) =>
      `${symbol} · 1 available · 0 excluded · 2026-11-02T08:00:00.000Z · ${price}`
    for (const [symbol, price] of [['0700.HK', 'HK$420.50'], ['BABA.HAS', '420.50']]) {
      const diff = buildDiff(
        single('market.quote', 'old', cutoff(symbol, '$414.20')),
        single('market.quote', 'new', cutoff(symbol, price)),
      )
      expect(diff.changes).toMatchObject([{ label: 'Price', before: 414.2, after: 420.5 }])
    }
  })

  it('does not read a price from a summary without one', () => {
    for (const [id, summary] of [
      ['market.kline', 'C38U.SG K-Line (1d)\n-----------------'],
      ['market.intraday', 'C38U.SG Intraday\n-----------------'],
      ['market.trades', '0 recent trades for C38U.SG.'],
    ]) {
      expect(buildDiff(single(id, 'old', 'C38U.SG: $2.10'), single(id, 'new', summary)).changes).toEqual([])
    }
  })
})
