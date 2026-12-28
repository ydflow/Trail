import { describe, expect, it } from 'bun:test'
import type {
  EvidenceRef,
  ResearchChange,
  ResearchReport,
  ResearchSection,
  ResearchSynthesizer,
} from '@finagent/core'
import { buildDiff, diffIdFor, thesisImpactFromDiff } from './diff-service.ts'
import { createMarketIntradayCapability } from '../capabilities/manifests/market-intraday.ts'
import { createMarketKlineCapability } from '../capabilities/manifests/market-kline.ts'
import { createMarketQuoteCapability } from '../capabilities/manifests/market-quote.ts'
import { createCompanyRatingsCapability, createMarketTradesCapability } from '../capabilities/manifests/phase-two.ts'
import { createCapabilityRegistry } from '../capabilities/index.ts'
import { createAgentSynthesizer, parseSynthesisJson } from '../research/agent-synth.ts'
import { CAPABILITY_TITLES } from '../research/planner.ts'
import { ResearchRunner } from '../research/runner.ts'
import { LocalResearchSynthesizer } from '../research/synthesizer-local.ts'
import { fakeCap } from '../research/test-helpers.ts'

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

describe('buildDiff rating from ratings evidence', () => {
  const news = (runId: string, headline: string) =>
    evidence('research.news', runId, `600519.SH News\n-----------------\n- ${headline} (1/2/2026, 9:30:00 AM)`)
  const ratings = (runId: string, consensus: string) =>
    evidence('company.ratings', runId, `Ratings for 600519.SH: consensus ${consensus}.`)
  const build = (id: string, refs: EvidenceRef[]) =>
    report(id, {
      symbol: '600519.SH',
      sections: refs.map((ref) => section(ref.capabilityId, 'neutral', ref.capabilityId, 'summary', [ref])),
    })
  const previousNews = news('news-prev', 'Investors sell shares after update')
  const currentNews = news('news-cur', 'Investors buy shares after update')
  const previousHold = ratings('ratings-prev', 'hold')

  it('ignores buy and sell in headlines when the consensus stays hold in any evidence order', () => {
    const currentHold = ratings('ratings-cur', 'hold')
    for (const { prev, cur } of [
      { prev: [previousNews, previousHold], cur: [currentNews, currentHold] },
      { prev: [previousHold, previousNews], cur: [currentHold, currentNews] },
      { prev: [previousNews, previousHold], cur: [currentHold, currentNews] },
    ]) {
      const diff = buildDiff(build('prev', prev), build('cur', cur))
      expect(diff.changes).toEqual([])
      expect(diff.material).toBe(false)
    }
  })

  it('reports no rating change when a report has news but no rating', () => {
    for (const { prev, cur } of [
      { prev: [previousNews], cur: [currentNews] },
      { prev: [previousNews], cur: [currentNews, ratings('ratings-cur', 'buy')] },
      { prev: [previousNews, previousHold], cur: [currentNews] },
    ]) {
      const diff = buildDiff(build('prev', prev), build('cur', cur))
      expect(diff.changes.find((c) => c.label === 'Rating')).toBeUndefined()
      expect(diff.material).toBe(false)
    }
  })

  it('keeps a hold to buy change and cites the current ratings run in any evidence order', () => {
    const currentBuy = ratings('ratings-cur', 'buy')
    for (const { prev, cur } of [
      { prev: [previousNews, previousHold], cur: [currentNews, currentBuy] },
      { prev: [previousHold, previousNews], cur: [currentBuy, currentNews] },
    ]) {
      const diff = buildDiff(build('prev', prev), build('cur', cur))
      expect(diff.changes).toEqual([
        {
          category: 'analyst-rating',
          label: 'Rating',
          before: 'Hold',
          after: 'Buy',
          direction: 'improved',
          material: true,
          evidence: ['capability:company.ratings run:ratings-cur fetchedAt:1700000000000'],
        },
      ])
    }
  })
})

describe('buildDiff data gaps', () => {
  type Verdict = ResearchSection['verdict']
  const maotai = (id: string, sections: ResearchSection[]) =>
    report(id, {
      symbol: '600519.SH',
      sections,
      runStatus: sections.some((s) => s.verdict === 'unavailable') ? 'partial' : 'completed',
    })
  const valuation = (id: string, verdict: Verdict, fetched = verdict !== 'unavailable') =>
    maotai(id, [
      section('company.valuation', verdict, 'Valuation', verdict, fetched ? [
        evidence('company.valuation', `run-${id}`, 'Valuation for 600519.SH'),
      ] : []),
    ])

  for (const [before, after, direction] of [
    ['positive', 'unavailable', 'interrupted'],
    ['negative', 'unavailable', 'interrupted'],
    ['neutral', 'unavailable', 'interrupted'],
    ['unavailable', 'positive', 'restored'],
    ['unavailable', 'negative', 'restored'],
    ['unavailable', 'neutral', 'restored'],
  ] as const) {
    it(`reports ${before} to ${after} as ${direction} data`, () => {
      const diff = buildDiff(valuation('prev', before), valuation('cur', after))
      expect(diff.changes).toMatchObject([
        { category: 'valuation', label: 'Verdict', before, after, direction, material: false },
      ])
      expect(diff.material).toBe(false)
      expect(thesisImpactFromDiff(diff, { stance: 'bullish' }).direction).toBe('unchanged')
    })
  }

  for (const [before, after, direction, material] of [
    ['positive', 'negative', 'worsened', true],
    ['negative', 'positive', 'improved', true],
    ['positive', 'neutral', 'worsened', false],
    ['neutral', 'positive', 'improved', false],
    ['neutral', 'negative', 'worsened', false],
    ['negative', 'neutral', 'improved', false],
  ] as const) {
    it(`keeps ${before} to ${after} as ${direction} with its evidence`, () => {
      const diff = buildDiff(valuation('prev', before), valuation('cur', after))
      expect(diff.changes).toMatchObject([{ label: 'Verdict', before, after, direction, material }])
      expect(diff.changes[0].evidence).toEqual([
        'capability:company.valuation run:run-cur fetchedAt:1700000000000',
      ])
    })
  }

  it('does not call a missing verdict a data gap when the data was fetched', () => {
    for (const [before, after] of [['positive', 'unavailable'], ['unavailable', 'negative']] as const) {
      const diff = buildDiff(valuation('prev', before, true), valuation('cur', after, true))
      expect(diff.changes).toMatchObject([{ before, after, direction: 'incomparable', material: false }])
    }
  })

  it('does not call a missing verdict a data gap when every capability succeeded', () => {
    const view = (id: string, verdict: Verdict) =>
      report(id, { sections: [section('valuation', verdict, 'Valuation', verdict)] })
    const [viewed, silent] = [view('viewed', 'positive'), view('silent', 'unavailable')]
    expect(buildDiff(viewed, silent).changes).toMatchObject([{ direction: 'incomparable', material: false }])
    expect(buildDiff(silent, viewed).changes).toMatchObject([{ direction: 'incomparable', material: false }])
  })

  it('reports a data gap when the section of a failed capability is left out', () => {
    const fetched = maotai('fetched', [
      section('company.earnings', 'positive', 'Earnings', 'Beat', [evidence('company.earnings', 'run-earnings', 'EPS')]),
    ])
    const failed = report('failed', {
      symbol: '600519.SH',
      runStatus: 'partial',
      capabilityRuns: [{ runId: 'run-failed', capabilityId: 'company.earnings', status: 'failed' }],
    })
    expect(buildDiff(fetched, failed).changes).toMatchObject([
      { label: 'Section', before: 'Earnings', direction: 'interrupted', material: false },
    ])
    expect(buildDiff(failed, fetched).changes).toMatchObject([
      { label: 'Section', after: 'Earnings', direction: 'restored', material: false },
    ])
    expect(buildDiff(maotai('unplanned', []), fetched).changes).toMatchObject([{ direction: 'new', material: true }])
  })

  it('reports lost and regained data even when neither report has a verdict', () => {
    const fetched = valuation('fetched', 'unavailable', true)
    const missing = valuation('missing', 'unavailable')
    expect(buildDiff(fetched, missing).changes).toMatchObject([{ direction: 'interrupted', material: false }])
    expect(buildDiff(missing, fetched).changes).toMatchObject([{ direction: 'restored', material: false }])
    expect(buildDiff(fetched, fetched).changes).toEqual([])
  })

  it('emits no change when both reports lack the data', () => {
    const earnings = maotai('earnings', [section('company.earnings', 'unavailable', 'Earnings', 'No data')])
    for (const diff of [
      buildDiff(valuation('prev', 'unavailable'), valuation('cur', 'unavailable')),
      buildDiff(maotai('prev', []), earnings),
      buildDiff(earnings, maotai('cur', [])),
    ]) {
      expect(diff.changes).toEqual([])
      expect(diff.material).toBe(false)
    }
  })
})

describe('buildDiff confidence and points next to data gaps', () => {
  const failing = ['market.quote', 'market.kline', 'company.valuation', 'company.financials', 'research.news']
  const local = new LocalResearchSynthesizer()
  const written = (confidence: number, bullCase: string[] = []) =>
    createAgentSynthesizer(async (input) =>
      parseSynthesisJson(JSON.stringify({ ...(await local.synthesize(input)), summary: 'Model view.', confidence, bullCase }))
    )
  const generate = async (
    runId: string,
    failed: string[],
    locale: 'zh-CN' | 'en-US' = 'zh-CN',
    { synthesizer = local, data = {} }: { synthesizer?: ResearchSynthesizer; data?: Record<string, unknown> } = {}
  ) => {
    const registry = createCapabilityRegistry(
      Object.keys(CAPABILITY_TITLES).map((id) => {
        const cap = fakeCap(id, failed.includes(id) ? 'fail' : 'success')
        if (!(id in data)) return cap
        return { ...cap, execute: async (...args) => ({ ...(await cap.execute(...args)), data: data[id] }) }
      })
    )
    const runner = new ResearchRunner({ registry, synthesizer })
    const { report: generated } = await runner.run({ symbol: 'NVDA.US', runId, locale })
    if (!generated) throw new Error('no report')
    return generated
  }
  const changesOf = (previous: ResearchReport, current: ResearchReport, label: string) =>
    buildDiff(previous, current).changes.filter((c) => c.label === label)

  for (const locale of ['zh-CN', 'en-US'] as const) {
    it(`reports an outage and its recovery in local ${locale} reports only as data gaps`, async () => {
      const healthy = await generate('healthy', [], locale)
      const outage = await generate('outage', failing, locale)
      expect(healthy.confidence - outage.confidence).toBeGreaterThanOrEqual(0.25)
      expect(healthy.bullCase).toHaveLength(2)
      for (const [previous, current, direction] of [
        [healthy, outage, 'interrupted'],
        [outage, healthy, 'restored'],
      ] as const) {
        const diff = buildDiff(previous, current)
        expect(diff.changes).toHaveLength(failing.length + 3)
        expect(new Set(diff.changes.map((c) => c.direction))).toEqual(new Set([direction]))
        expect(diff.material).toBe(false)
        expect(thesisImpactFromDiff(diff, { stance: 'bullish' }).direction).toBe('unchanged')
      }
    })
  }

  it('keeps a real change of view in local reports during an outage', async () => {
    const healthy = await generate('healthy', [])
    const outage = await generate('outage', ['market.quote'], 'zh-CN', {
      data: { 'market.kline': [{ close: 115 }, { close: 100 }] },
    })
    expect(changesOf(healthy, outage, 'Verdict')).toMatchObject([
      { before: 'positive', after: 'unavailable', direction: 'interrupted', material: false },
      { before: 'positive', after: 'negative', direction: 'worsened', material: true },
    ])
    expect(changesOf(healthy, outage, 'Bull case point')).toMatchObject([
      { before: '报价呈正向信号。', direction: 'interrupted' },
      { before: '日线呈正向信号。', direction: 'removed' },
    ])
    expect(changesOf(healthy, outage, 'Bear case point')).toMatchObject([
      { after: '日线呈负向信号。', direction: 'new' },
    ])
  })

  it('keeps every confidence change and point that a model wrote during an outage', async () => {
    const [healthy, outage] = [await generate('healthy', []), await generate('outage', failing)]
    const before = await generate('model-before', [], 'zh-CN', { synthesizer: written(healthy.confidence, ['Orders grew.']) })
    const after = await generate('model-after', failing, 'zh-CN', { synthesizer: written(outage.confidence) })
    for (const [previous, current] of [[before, after], [healthy, after], [before, outage]]) {
      expect(changesOf(previous, current, 'Confidence')).toMatchObject([{ direction: 'worsened', material: true }])
      expect(changesOf(current, previous, 'Confidence')).toMatchObject([{ direction: 'improved', material: true }])
    }
    expect(changesOf(before, after, 'Bull case point')).toMatchObject([{ before: 'Orders grew.', direction: 'removed' }])
    expect(changesOf(after, before, 'Bull case point')).toMatchObject([{ after: 'Orders grew.', direction: 'new' }])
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

  it.each([
    [
      'NVDA.US K-Line (1d)\n10/13: O$70 H$105 L$50 C$100 V300',
      'NVDA.US K-Line (1d)\n10/14: O$80.00 H$110.00 L$70.00 C$100.00 V400',
      'NVDA.US K-Line (1d)\n10/15: O$90.00 H$112.00 L$80.00 C$104.50 V500',
    ],
    [
      'NVDA.US K-Line (1d)\n10/13: O$70 H$105 L$50 C$90.50 V300\n10/14: O$80 H$110 L$70 C$100 V400',
      'NVDA.US K-Line (1d)\n10/14: O$80.00 H$110.00 L$70.00 C$97.25 V400\n10/15: O$90.00 H$112.00 L$80.00 C$100.00 V500',
      'NVDA.US K-Line (1d)\n10/15: O$90.00 H$112.00 L$80.00 C$100.00 V500\n10/16: O$95.00 H$115.00 L$85.00 C$104.50 V600',
    ],
    [
      '0700.HK K-Line (1d)\n10/13: O$70 H$105 L$50 C$100 V300',
      '0700.HK K-Line (1d)\n10/14: OHK$80 HHK$110 LHK$70 CHK$100 V400',
      '0700.HK K-Line (1d)\n10/15: OHK$90.00 HHK$112.00 LHK$80.00 CHK$104.50 V500',
    ],
    [
      'NVDA.US Intraday\n09:30: $70\n09:31: $100',
      'NVDA.US Intraday\n09:30: $80.00 (V: 300)\n09:31: $100.00 (V: 400)',
      'NVDA.US Intraday\n09:30: $90.00 (V: 300)\n09:31: $104.50 (V: 400)',
    ],
  ])('reads the latest price when an older report wrote it without decimals: %j', (old, same, moved) => {
    const id = old.includes('Intraday') ? 'market.intraday' : 'market.kline'
    expect(buildDiff(single(id, 'old', old), single(id, 'same', same)).changes).toEqual([])
    expect(buildDiff(single(id, 'old', old), single(id, 'moved', moved)).changes).toMatchObject([
      { label: 'Price', before: 100, after: 104.5, direction: 'improved' },
    ])
  })

  it('reads the price that ends a point-in-time quote summary', () => {
    const cutoff = (symbol: string, price: string) =>
      `${symbol} · 1 available · 0 excluded · 2026-11-02T08:00:00.000Z · ${price}`
    for (const [symbol, price] of [['0700.HK', 'HK$420.50'], ['BABA.HAS', '420.50'], ['300750.SZ', '¥420.50'], ['399001.SZ', '420.50']]) {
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
      ['market.kline', 'C52.SG K-Line (1d)\n-----------------'],
      ['market.intraday', 'C38U.SG Intraday\n-----------------'],
      ['market.trades', '0 recent trades for C38U.SG.'],
      ['market.kline', '300750.SZ · 5 available · 0 excluded · 2026-11-02T08:00:00.000Z'],
    ]) {
      expect(buildDiff(single(id, 'old', 'C38U.SG: $2.10'), single(id, 'new', summary)).changes).toEqual([])
    }
  })
})
