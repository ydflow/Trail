import { describe, expect, it } from 'bun:test'
import type { ResearchReport } from '@finagent/core'
import { escapeXml, pickShareSections, redactForShare, reportToShareCard, wrapText } from './index.ts'
import { reportFixture } from './test-helpers.ts'

const FORBIDDEN = ['portfolio', 'account', 'position', 'holding', 'balance']
const graphemes = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })

function riskLines(svg: string) {
  const block = svg.slice(svg.indexOf('>KEY RISK<'), svg.indexOf('y1="384"'))
  return [...block.matchAll(/<text x="32" y="(\d+)"[^>]*>([^<]*)<\/text>/g)].map(([, y, content]) => ({
    y: Number(y),
    text: content!
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&'),
  }))
}

function expectInsideCard(lines: ReturnType<typeof riskLines>) {
  expect(lines.length).toBeGreaterThan(0)
  expect(lines.length).toBeLessThanOrEqual(2)
  for (const line of lines) {
    let right = 32
    for (const { segment } of graphemes.segment(line.text)) right += segment.codePointAt(0)! >= 0x2e80 ? 13 : 8.1
    expect(right).toBeLessThanOrEqual(608)
    expect(line.y).toBeLessThan(384 - 13)
  }
}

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

  it('ends the plain text with one fixed project link, also after redaction', () => {
    const report = { ...reportFixture({ symbol: '600519.SH' }), accountBalance: 12_345 }
    for (const source of [report, redactForShare(report)]) {
      const { svg, text } = reportToShareCard(source)
      expect(text.split('\n').slice(-2)).toEqual(['— Trail research snapshot', 'https://github.com/ydflow/Trail'])
      expect(text.match(/https?:/g)).toHaveLength(1)
      expect(text).not.toContain(report.id)
      expect(svg).not.toContain('github.com')
    }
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

  it('wraps an unbroken Chinese risk inside the card and keeps the full plain text', () => {
    const risk = '风险'.repeat(42)
    const report = reportFixture({ symbol: '600519.SH', risks: [risk] })
    for (const card of [reportToShareCard(report), reportToShareCard(redactForShare(report))]) {
      const lines = riskLines(card.svg)
      expectInsideCard(lines)
      expect(lines.map((line) => line.text)).toEqual(['风险'.repeat(22), '风险'.repeat(20)])
      expect(card.text).toContain(`Key risk: ${risk}\n`)
    }
  })

  it('marks a Chinese risk that needs more than two lines with an ellipsis', () => {
    const risk = '原材料价格上涨可能压缩毛利率，渠道库存偏高，终端需求恢复不及预期。'.repeat(4)
    const { svg, text } = reportToShareCard(reportFixture({ risks: [risk] }))
    const lines = riskLines(svg)
    expectInsideCard(lines)
    expect(lines).toHaveLength(2)
    expect(lines[1]!.text.endsWith('…')).toBe(true)
    expect(risk.startsWith(lines.map((line) => line.text).join('').slice(0, -1))).toBe(true)
    for (const line of lines) expect(line.text).not.toMatch(/^[，。]/)
    expect(text).toContain(`Key risk: ${risk}\n`)
  })

  it('wraps mixed Chinese and English without splitting English words', () => {
    const risk =
      '若Blackwell出货推迟，数据中心收入增速可能放缓；美国收紧export controls会影响中国区guidance，且hyperscaler资本开支在2027年回落时，valuation压力会进一步放大。'
    const { svg, text } = reportToShareCard(reportFixture({ risks: [risk] }))
    const lines = riskLines(svg)
    expectInsideCard(lines)
    expect(lines).toHaveLength(2)
    expect(lines[1]!.text.endsWith('…')).toBe(true)
    const words = new Set(risk.match(/[A-Za-z0-9]+/g))
    for (const word of lines.flatMap((line) => line.text.match(/[A-Za-z0-9]+/g) ?? [])) {
      expect(words.has(word)).toBe(true)
    }
    expect(text).toContain(`Key risk: ${risk}\n`)
  })

  it('keeps English risks to two lines of whole words', () => {
    const risk =
      'Counterparty concentration, internationalization expenditures, telecommunications infrastructure delays and foreign exchange'
    const { svg } = reportToShareCard(reportFixture({ risks: [risk] }))
    const lines = riskLines(svg)
    expectInsideCard(lines)
    expect(lines.map((line) => line.text)).toEqual([
      'Counterparty concentration, internationalization',
      'expenditures, telecommunications infrastructure delays…',
    ])
  })

  it('counts XML-sensitive characters once and never cuts an entity or a character', () => {
    const risk = '毛利率<10%&净利率>5%"𠮷👨‍👩‍👧é'.repeat(8)
    const { svg, text } = reportToShareCard(reportFixture({ risks: [risk] }))
    const lines = riskLines(svg)
    expectInsideCard(lines)
    expect(lines[1]!.text.endsWith('…')).toBe(true)
    const shown = lines.map((line) => line.text).join('').slice(0, -1)
    expect(risk.startsWith(shown)).toBe(true)
    const boundaries = [...graphemes.segment(risk)].map((part) => part.index)
    expect(boundaries).toContain(lines[0]!.text.length)
    expect(boundaries).toContain(shown.length)
    expect(svg).not.toMatch(/&(?!(?:amp|lt|gt|quot|apos);)/)
    expect(text).toContain(`Key risk: ${risk}\n`)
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

  it('breaks over-long single words at the max width', () => {
    expect(wrapText('a supercalifragilistic', 5)).toEqual(['a', 'super', 'calif', 'ragil', 'istic'])
  })

  it('keeps punctuation with the Chinese text it belongs to', () => {
    expect(wrapText('甲乙丙丁，戊己', 5.1)).toEqual(['甲乙丙', '丁，戊己'])
    expect(wrapText('甲乙丙《丁戊》', 5.1)).toEqual(['甲乙丙', '《丁戊》'])
  })

  it('returns an empty array for empty input', () => {
    expect(wrapText('', 10)).toEqual([])
  })
})
