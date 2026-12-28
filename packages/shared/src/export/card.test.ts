import { describe, expect, it } from 'bun:test'
import type { ResearchReport } from '@finagent/core'
import { escapeXml, pickShareSections, reportToShareCard, wrapText } from './index.ts'
import { reportFixture } from './test-helpers.ts'

const FORBIDDEN = ['portfolio', 'account', 'position', 'holding', 'balance']

describe('reportToShareCard', () => {
  it('renders symbol, stance, confidence, strategy and Trail footer', () => {
    const { svg, text } = reportToShareCard(reportFixture())
    expect(svg).toContain('AAPL.US')
    expect(svg).toContain('BULLISH')
    expect(svg).toContain('82% confidence')
    expect(svg).toContain('Growth')
    expect(svg).toContain('Trail')
    expect(text).toContain('AAPL.US — BULLISH · 82% confidence')
    expect(text).toContain('— Trail research snapshot')
  })

  it('shows the top-3 preferred section verdicts (growth/valuation/risk first)', () => {
    const { svg } = reportToShareCard(reportFixture())
    expect(svg).toContain('Growth</text>')
    expect(svg).toContain('Valuation</text>')
    expect(svg).toContain('Fundamentals</text>')
    // The fourth section must not appear on the card.
    expect(svg).not.toContain('Technical</text>')
    // Verdict labels per section.
    expect(svg).toContain('>Positive</text>')
    expect(svg).toContain('>Negative</text>')
  })

  it('renders the key risk line', () => {
    const { svg, text } = reportToShareCard(reportFixture())
    expect(svg).toContain('KEY RISK')
    // Long risks wrap across card lines; the plain text keeps the full line.
    expect(svg).toContain('Valuation remains expensive; any growth hiccup')
    expect(text).toContain('Key risk: Valuation remains expensive; any growth hiccup hits the multiple.')
  })

  it('falls back to a no-risk note when the report has no risks', () => {
    const { svg } = reportToShareCard(reportFixture({ risks: [] }))
    expect(svg).toContain('No key risks flagged.')
  })

  it('is a well-formed svg document', () => {
    const { svg } = reportToShareCard(reportFixture())
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true)
    expect(svg).toContain('viewBox="0 0 640 460"')
    expect(svg).toContain('aria-label="Trail research snapshot for AAPL.US"')
  })

  it('escapes XML-sensitive characters', () => {
    const card = reportToShareCard(
      reportFixture({
        symbol: 'X&Y.US',
        risks: ['Margin < 10% & guidance cut > 5%'],
      })
    )
    expect(card.svg).not.toContain('< 10%')
    expect(card.svg).toContain('&amp;')
    expect(card.svg).toContain('&lt;')
    expect(card.svg).toContain('&gt;')
    expect(escapeXml('<a b="c">&')).toBe('&lt;a b=&quot;c&quot;&gt;&amp;')
  })

  it('never contains portfolio/account data (spec §55)', () => {
    const { svg, text } = reportToShareCard(reportFixture())
    const combined = `${svg}\n${text}`.toLowerCase()
    for (const word of FORBIDDEN) {
      expect(combined).not.toContain(word)
    }
  })

  it('truncates a long key risk to two card lines', () => {
    const longRisk = 'A'.repeat(60) + ' ' + 'B'.repeat(60) + ' ' + 'C'.repeat(60)
    const { svg } = reportToShareCard(reportFixture({ risks: [longRisk] }))
    expect(svg).toContain('…')
  })

  it('is deterministic — identical reports render identical bytes', () => {
    const report = reportFixture()
    const first = reportToShareCard(report)
    const second = reportToShareCard(report)
    expect(first.svg).toBe(second.svg)
    expect(first.text).toBe(second.text)
  })

  it('exports svg and text when generatedAt is invalid', () => {
    for (const generatedAt of [1e16, -1e16, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const { svg, text } = reportToShareCard(reportFixture({ generatedAt }))
      expect(svg).toContain('AAPL.US')
      expect(text).toContain('AAPL.US')
      expect(svg).toContain('BULLISH')
      expect(svg).toContain('82% confidence')
      expect(text).toContain('AAPL.US — BULLISH · 82% confidence')
      expect(svg).toContain('Valuation remains expensive; any growth hiccup')
      expect(text).toContain('Key risk: Valuation remains expensive; any growth hiccup hits the multiple.')
      expect(svg).not.toContain('Invalid Date')
      expect(text).not.toContain('Invalid Date')
      expect(svg).not.toMatch(/ · \s*$/m)
      expect(text).not.toMatch(/ · \s*$/m)
      expect(text).not.toContain('Growth ·')
      expect(text).not.toContain('Generated')
      expect(svg).not.toContain('y="96"')
    }
  })

  it('exports svg and text when plan.cutoffMs is invalid', () => {
    for (const cutoffMs of [1e16, -1e16, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const plan = {
        request: { allowedSources: ['market'], timeZone: 'UTC' },
        cutoffMs,
      } as ResearchReport['plan']
      const { svg, text } = reportToShareCard(reportFixture({ plan }))
      expect(svg).toContain('AAPL.US')
      expect(text).toContain('AAPL.US')
      expect(svg).toContain('LOCAL FACTS')
      expect(text).toContain('LOCAL FACTS')
      expect(svg).toContain('Valuation remains expensive; any growth hiccup')
      expect(text).toContain('Key risk: Valuation remains expensive; any growth hiccup hits the multiple.')
      expect(svg).toContain('Unknown')
      expect(text).toContain('Unknown')
      expect(svg).not.toContain('Invalid Date')
      expect(text).not.toContain('Invalid Date')
      expect(svg).not.toContain('Current sources')
      expect(text).not.toContain('Current sources')
      // Invalid cutoff must not drop a still-valid generatedAt.
      const generated = new Date(reportFixture().generatedAt).toISOString()
      expect(svg).toContain(generated)
      expect(text).toContain(`Generated ${generated}`)
    }
  })

  it('does not substitute the current time for invalid timestamps', () => {
    const now = new Date()
    const today = now.toISOString().slice(0, 10)
    const fullIso = now.toISOString()
    const fixtureGenerated = new Date(reportFixture().generatedAt).toISOString()
    const invalidGenerated = reportFixture({ generatedAt: 1e16 })
    const firstGenerated = reportToShareCard(invalidGenerated)
    const secondGenerated = reportToShareCard(invalidGenerated)
    expect(firstGenerated.svg).toBe(secondGenerated.svg)
    expect(firstGenerated.text).toBe(secondGenerated.text)
    // generatedAt is omitted from its own slot; the rest of the card has no date.
    expect(firstGenerated.svg).not.toContain('y="96"')
    expect(firstGenerated.text).not.toContain('Generated')
    expect(firstGenerated.svg).not.toContain(today)
    expect(firstGenerated.text).not.toContain(today)
    expect(firstGenerated.svg).not.toContain(fullIso)
    expect(firstGenerated.text).not.toContain(fullIso)

    const plan = {
      request: { allowedSources: ['market'], timeZone: 'UTC' },
      cutoffMs: 1e16,
    } as ResearchReport['plan']
    const invalidCutoff = reportFixture({ plan })
    const firstCutoff = reportToShareCard(invalidCutoff)
    const secondCutoff = reportToShareCard(invalidCutoff)
    expect(firstCutoff.svg).toBe(secondCutoff.svg)
    expect(firstCutoff.text).toBe(secondCutoff.text)
    // Assert the cutoff/as-of slot and the preserved generatedAt separately.
    // The fixture date may equal "today" under a frozen clock, so the whole
    // card must not be required to exclude that date.
    const cutoffLine = firstCutoff.svg.split('\n').find((line) => line.includes('y="78"'))
    expect(cutoffLine).toContain('>Unknown</text>')
    expect(cutoffLine).not.toContain(today)
    expect(cutoffLine).not.toContain(fullIso)
    expect(firstCutoff.text.split('\n')[0]).toBe('AAPL.US — LOCAL FACTS · Unknown')
    expect(firstCutoff.svg).toContain(fixtureGenerated)
    expect(firstCutoff.text).toContain(`Generated ${fixtureGenerated}`)
  })

  it('keeps valid epoch timestamps, omitted cutoff, and the default fixture output', () => {
    const epochGenerated = reportToShareCard(reportFixture({ generatedAt: 0 }))
    expect(epochGenerated.svg).toContain('1970-01-01T00:00:00.000Z')
    expect(epochGenerated.text).toContain('Generated 1970-01-01T00:00:00.000Z')

    const epochPlan = {
      request: { allowedSources: ['market'], timeZone: 'UTC' },
      cutoffMs: 0,
    } as ResearchReport['plan']
    const epochCutoff = reportToShareCard(reportFixture({ plan: epochPlan }))
    expect(epochCutoff.svg).toContain('1970-01-01T00:00:00.000Z')
    expect(epochCutoff.text).toContain('1970-01-01T00:00:00.000Z')
    expect(epochCutoff.svg).not.toContain('Current sources')
    expect(epochCutoff.text).not.toContain('Current sources')

    const omittedPlan = {
      request: { allowedSources: ['market'], timeZone: 'UTC' },
    } as ResearchReport['plan']
    const omittedCutoff = reportToShareCard(reportFixture({ plan: omittedPlan }))
    expect(omittedCutoff.svg).toContain('Current sources')
    expect(omittedCutoff.text).toContain('Current sources')

    const normal = reportToShareCard(reportFixture())
    const generated = new Date(reportFixture().generatedAt).toISOString()
    expect(normal.svg).toContain(generated)
    expect(normal.text).toContain(`Growth · Generated ${generated}`)
    expect(normal.text).toContain('AAPL.US — BULLISH · 82% confidence')
  })
})

describe('pickShareSections', () => {
  it('prefers growth/valuation/risk-like sections, then report order', () => {
    const report = reportFixture()
    const picked = pickShareSections(report)
    expect(picked.map((s) => s.key)).toEqual(['growth', 'valuation', 'fundamentals'])
  })

  it('falls back to the first sections when none match the preference keys', () => {
    const report = reportFixture({
      sections: [
        { key: 'momentum', title: 'Momentum', verdict: 'positive', summary: 'a', evidence: [] },
        { key: 'news', title: 'News', verdict: 'neutral', summary: 'b', evidence: [] },
        { key: 'technical', title: 'Technical', verdict: 'negative', summary: 'c', evidence: [] },
      ],
    })
    expect(pickShareSections(report).map((s) => s.key)).toEqual(['momentum', 'news', 'technical'])
  })

  it('caps at three sections', () => {
    expect(pickShareSections(reportFixture())).toHaveLength(3)
  })
})

describe('wrapText', () => {
  it('splits on word boundaries at the max width', () => {
    expect(wrapText('one two three four', 9)).toEqual(['one two', 'three', 'four'])
  })

  it('keeps over-long single words on their own line', () => {
    expect(wrapText('supercalifragilistic', 5)).toEqual(['supercalifragilistic'])
  })

  it('returns an empty array for empty input', () => {
    expect(wrapText('', 10)).toEqual([])
  })
})
