import { describe, expect, it } from 'bun:test'
import type { CheckedClaim, ReportChecks, ResearchReport } from '@finagent/core'
import { redactForShare, reportToMarkdown, strategyName, type MarkdownOptions } from './index.ts'
import { reportFixture } from './test-helpers.ts'

describe('reportToMarkdown', () => {
  it('renders title, stance, confidence and strategy badge', () => {
    const md = reportToMarkdown(reportFixture())
    expect(md).toContain('# AAPL.US — Research Report')
    expect(md).toContain('**BULLISH**')
    expect(md).toContain('Confidence: 82%')
    expect(md).toContain('Strategy: Growth')
    expect(md).toContain('Generated 2026-07-14T')
  })

  it('renders the summary and every section with verdict + summary', () => {
    const md = reportToMarkdown(reportFixture())
    expect(md).toContain('## Sections')
    for (const section of reportFixture().sections) {
      expect(md).toContain(`### ${section.title} — ${section.verdict === 'positive' ? 'Positive' : section.verdict === 'negative' ? 'Negative' : 'Neutral'}`)
      expect(md).toContain(section.summary)
    }
  })

  it('renders bull/bear/catalysts/risks bullets', () => {
    const md = reportToMarkdown(reportFixture())
    expect(md).toContain('## Bull Case')
    expect(md).toContain('- Services margin expansion.')
    expect(md).toContain('## Bear Case')
    expect(md).toContain('- Compression risk if AI capex disappoints.')
    expect(md).toContain('## Catalysts')
    expect(md).toContain('- Next earnings print.')
    expect(md).toContain('## Risks')
    expect(md).toContain('- Supply chain concentration.')
  })

  it('keeps multi-paragraph risks inside the same list item', () => {
    const expected = [
      '## Risks',
      '',
      '- Demand has slowed.',
      '',
      '  Check the renewal rate next quarter.',
      '- Component prices increased.',
    ].join('\n')

    const lf = reportToMarkdown(reportFixture({
      risks: [
        'Demand has slowed.\n\nCheck the renewal rate next quarter.',
        'Component prices increased.',
      ],
    }))
    expect(lf).toContain(expected)

    const crlf = reportToMarkdown(reportFixture({
      risks: [
        'Demand has slowed.\r\n\r\nCheck the renewal rate next quarter.',
        'Component prices increased.',
      ],
    }))
    expect(crlf).toContain(expected)
  })

  it('links every evidence claim to its capability and run id', () => {
    const md = reportToMarkdown(reportFixture())
    expect(md).toContain('## Evidence')
    expect(md).toContain('- Growth: Services revenue grew 18% YoY. — company.financials (run run_g1)')
    expect(md).toContain('- Valuation: P/E at the 95th percentile. — company.valuation (run run_v1)')
  })

  it('renders each evidence retrieval time in UTC', () => {
    const report = reportFixture()
    report.sections[0].evidence[0].fetchedAt = Date.parse('2026-07-10T02:00:00Z')
    report.sections[1].evidence[0].fetchedAt = Date.parse('2026-07-11T04:00:00Z')

    const md = reportToMarkdown(report)
    expect(md).toContain('(run run_g1) · Fetched 2026-07-10T02:00:00.000Z')
    expect(md).toContain('(run run_v1) · Fetched 2026-07-11T04:00:00.000Z')
  })

  it('omits invalid evidence retrieval times', () => {
    const report = reportFixture()
    report.sections[0].evidence[0].fetchedAt = Number.NaN
    report.sections[1].evidence[0].fetchedAt = Number.MAX_SAFE_INTEGER

    const md = reportToMarkdown(report)
    expect(md).toContain('(run run_g1)')
    expect(md).toContain('(run run_v1)')
    expect(md).not.toContain('Fetched')
  })

  it('omits unavailable retrieval times when exporting a saved report', () => {
    const report = reportFixture()
    report.sections[0].evidence[0].fetchedAt = Number.NaN
    const savedReport = JSON.parse(JSON.stringify(report))
    expect(savedReport.sections[0].evidence[0].fetchedAt).toBeNull()

    const evidenceLines = reportToMarkdown(savedReport).split('\n')
    expect(evidenceLines.find((line) => line.includes('(run run_g1)'))).not.toContain('Fetched')
    expect(evidenceLines.find((line) => line.includes('(run run_v1)'))).toContain('Fetched')
  })

  it('omits the evidence list when includeEvidence is false', () => {
    const md = reportToMarkdown(reportFixture(), { includeEvidence: false })
    expect(md).not.toContain('## Evidence')
    expect(md).not.toContain('run run_g1')
    expect(md).not.toContain('Fetched')
  })

  it('omits the strategy badge when includeStrategy is false or strategy is unknown', () => {
    expect(reportToMarkdown(reportFixture(), { includeStrategy: false })).not.toContain('Strategy: Growth')
    expect(reportToMarkdown(reportFixture({ strategyId: undefined }))).not.toContain('Strategy:')
    expect(strategyName('not-a-strategy')).toBeUndefined()
  })

  it('never emits undefined/NaN placeholders', () => {
    const md = reportToMarkdown(reportFixture({ confidence: 0, sections: [] }))
    expect(md).not.toContain('undefined')
    expect(md).not.toContain('NaN')
    expect(md).toContain('Confidence: 0%')
  })

  describe('verification evidence', () => {
    const report = reportFixture({ sections: [], risks: [] })
    const source = {
      field: 'revenue', symbol: report.symbol, period: '2025', version: 'v1',
      ref: { documentId: 'doc1', segmentId: 'segment1' },
      path: '/private/filings/annual.pdf', name: 'annual.pdf', snippet: 'Confidential excerpt',
    }
    const claim: CheckedClaim = {
      id: 'claim1', field: source.field, status: 'supported', semantic: 'supported',
      cited: true, sources: [{ ...source, page: 4 }],
    }
    const checks: ReportChecks = { reportId: report.id, blocked: false, claims: [claim] }

    function evidence(options: ReportChecks) {
      const md = reportToMarkdown(report, { checks: options })
      expect(md).not.toContain('/private/filings')
      expect(md).not.toContain(source.name)
      expect(md).not.toContain(source.snippet)
      return md.split('## Evidence\n')[1].split('\n## ')[0]
    }

    it('keeps paragraph page and version without missing coordinates', () => {
      const section = evidence(checks)
      expect(section).not.toContain('undefined')
      expect(section).toContain('2025 p.4 v1')
      expect(section).not.toContain('_None listed._')
    })

    it('counts cited table trend points as evidence', () => {
      const table = { ...source, basis: 'ytd' as const, page: 5, table: 1, row: 2, column: 3, currency: 'USD' }
      const section = evidence({
        ...checks, claims: [],
        trend: { periods: ['2025'], points: [{ ...claim, sources: [table] }] },
      })
      expect(section).toContain('2025 ytd p.5 T1 R2 C3 USD v1')
      expect(section).not.toContain('_None listed._')
    })

    it('preserves zero coordinates and omits absent page and row', () => {
      const section = evidence({ ...checks, claims: [{ ...claim, sources: [{ ...source, table: 0, column: 0 }] }] })
      expect(section).toContain('2025 T0 C0 v1')
      expect(section).not.toContain('undefined')
    })

    it('marks evidence empty when no check is eligible for export', () => {
      for (const options of [
        { ...checks, blocked: true },
        { ...checks, reportId: 'other' },
        { ...checks, claims: [{ ...claim, cited: false }] },
      ]) {
        const section = evidence(options)
        expect(section).not.toContain(claim.field)
        expect(section).toContain('_None listed._')
      }
    })
  })

  describe('run status', () => {
    const error = 'ENOENT /Users/me/filings/annual.pdf account=88001234 query=600519 revenue'
    const partial = reportFixture({
      symbol: '600519.SH',
      runStatus: 'partial',
      sections: [],
      capabilityRuns: [{ runId: 'run_f1', capabilityId: 'company.financials', status: 'unavailable', error }],
    })
    const checks: ReportChecks = { reportId: partial.id, blocked: false, claims: [] }
    const variants: MarkdownOptions[] = [{ checks }, { checks, includeEvidence: false }, {}, { includeEvidence: false }]

    function opening(report: ResearchReport, options?: MarkdownOptions) {
      return reportToMarkdown(redactForShare(report), options).split(report.summary)[0]
    }

    it('opens a partial report with its status and the missing data for every option', () => {
      for (const options of variants) {
        const md = reportToMarkdown(redactForShare(partial), options)
        expect(md).toStartWith([
          '# 600519.SH — Research Report',
          '',
          '**PARTIAL REPORT** · Data not retrieved: company.financials (unavailable)',
          '',
          '**BULLISH** · ',
        ].join('\n'))
        for (const detail of ['ENOENT', '/Users/me', '88001234', 'query=']) expect(md).not.toContain(detail)
        expect(md.includes('## Evidence')).toBe(options.includeEvidence !== false)
        expect(md.includes(`Report ${partial.id} · partial`)).toBe(!!options.checks && options.includeEvidence !== false)
      }
    })

    it('lists failed, unavailable and timed-out capabilities but not successful ones', () => {
      const header = opening({
        ...partial,
        capabilityRuns: [
          { runId: 'run_q1', capabilityId: 'market.quote', status: 'success' },
          { runId: 'run_v1', capabilityId: 'company.valuation', status: 'failed', error },
          ...partial.capabilityRuns,
          { runId: 'run_n1', capabilityId: 'research.news', status: 'cancelled', error: 'timed out after 100ms' },
        ],
      })
      expect(header).toContain(
        'Data not retrieved: company.valuation (failed), company.financials (unavailable), research.news (cancelled)\n'
      )
      expect(header).not.toContain('market.quote')
      expect(header).not.toContain('timed out')
    })

    it('shows only the status when a partial report has no missing data', () => {
      const header = opening({ ...partial, capabilityRuns: reportFixture().capabilityRuns })
      expect(header).toContain('\n**PARTIAL REPORT**\n')
      expect(header).not.toContain('Data not retrieved')
    })

    it('adds no status line to a completed report', () => {
      for (const options of variants) {
        const header = opening(reportFixture(), options)
        expect(header).toStartWith('# AAPL.US — Research Report\n\n**BULLISH** · ')
        expect(header).not.toMatch(/partial|not retrieved/i)
      }
    })
  })

  it('marks empty bullet lists instead of silently dropping them', () => {
    const md = reportToMarkdown(reportFixture({ bullCase: [], risks: [] }))
    expect(md).toContain('## Bull Case')
    expect(md).toContain('_None listed._')
    expect(md).toContain('## Risks')
  })

  it('omits an invalid generated time and keeps the rest of the report', () => {
    const valid = reportToMarkdown(reportFixture())
    const generated = ` · Generated ${new Date(reportFixture().generatedAt).toISOString()}`
    expect(valid).toContain(generated)

    for (const generatedAt of [1e16, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(reportToMarkdown(reportFixture({ generatedAt }))).toBe(valid.replace(generated, ''))
    }
  })

  it('leaves no trailing separator when a local facts header has no metadata', () => {
    const plan = { request: { allowedSources: ['market'], timeZone: 'UTC' } } as ResearchReport['plan']
    const md = reportToMarkdown(reportFixture({ generatedAt: 1e16, plan }), { includeStrategy: false })
    expect(md).toContain('\n**LOCAL FACTS**\n')
  })

  it('keeps the Unix epoch as a valid generated time', () => {
    const md = reportToMarkdown(reportFixture({ generatedAt: 0 }))
    expect(md).toContain('Generated 1970-01-01T00:00:00.000Z')
  })

  it('is deterministic — identical reports render identical bytes', () => {
    const report = reportFixture()
    expect(reportToMarkdown(report)).toBe(reportToMarkdown(report))
  })
})
