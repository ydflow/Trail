import type { ResearchReport, ResearchStance, ResearchVerdict } from '@finagent/core'
import { isStrategyId, RESEARCH_STRATEGIES } from '../strategies/index.ts'

/**
 * Deterministic Markdown renderer for a ResearchReport (spec §54 Export).
 *
 * Pure function — no I/O, no `Date.now()`, no locale-dependent formatting —
 * so main-process IPC handlers and tests get byte-identical output for the
 * same report. The evidence list is the source-of-truth layer: every claim
 * stays linked to the capability run that produced it.
 */

export interface MarkdownOptions {
  checks?: import('@finagent/core').ReportChecks
  /** Append the evidence list (section title + claim + capability + run id + retrieval time). Default true. */
  includeEvidence?: boolean
  /** Print the research strategy badge line. Default true. */
  includeStrategy?: boolean
}

export const STANCE_LABEL: Record<ResearchStance, string> = {
  bullish: 'Bullish',
  bearish: 'Bearish',
  neutral: 'Neutral',
}

export const VERDICT_LABEL: Record<ResearchVerdict, string> = {
  positive: 'Positive',
  negative: 'Negative',
  neutral: 'Neutral',
  unavailable: 'Unavailable',
}

/** Display name of a research strategy id, or undefined for unknown/none. */
export function strategyName(strategyId: string | undefined): string | undefined {
  if (!strategyId || !isStrategyId(strategyId)) return undefined
  return RESEARCH_STRATEGIES[strategyId].name
}

function pushList(lines: string[], points: string[]): void {
  lines.push('')
  if (points.length === 0) {
    lines.push('_None listed._')
    return
  }
  for (const point of points) {
    const [first = '', ...rest] = point.split(/\r\n|\r|\n/)
    lines.push(`- ${first}`)
    for (const line of rest) {
      lines.push(line.trim() === '' ? '' : `  ${line}`)
    }
  }
}

export function reportToMarkdown(report: ResearchReport, options: MarkdownOptions = {}): string {
  const { includeEvidence = true, includeStrategy = true } = options
  const lines: string[] = []

  lines.push(`# ${report.symbol} — Research Report`)
  lines.push('')

  if (report.runStatus === 'partial') {
    const missing = report.capabilityRuns
      .filter((run) => run.status !== 'success')
      .map((run) => `${run.capabilityId} (${run.status})`)
    lines.push(`**PARTIAL REPORT**${missing.length > 0 ? ` · Data not retrieved: ${missing.join(', ')}` : ''}`)
    lines.push('')
  }

  const meta: string[] = []
  const strategy = strategyName(report.strategyId)
  if (includeStrategy && strategy) meta.push(`Strategy: ${strategy}`)
  const generatedAt = new Date(report.generatedAt)
  if (Number.isFinite(generatedAt.getTime())) meta.push(`Generated ${generatedAt.toISOString()}`)
  if (report.plan) {
    const { cutoff, timeZone, allowedSources } = report.plan.request
    lines.push(['**LOCAL FACTS**', ...meta].join(' · '))
    lines.push('', `Sources: ${allowedSources.join(', ')} · ${cutoff ? cutoff + ' ' + timeZone : 'Current data'}`)
  } else {
    const stance = `**${STANCE_LABEL[report.stance].toUpperCase()}**`
    lines.push([stance, `Confidence: ${Math.round(report.confidence * 100)}%`, ...meta].join(' · '))
  }
  lines.push('')
  lines.push(report.summary)
  lines.push('')

  lines.push('## Sections')
  for (const section of report.sections) {
    lines.push('')
    lines.push(`### ${section.title} — ${VERDICT_LABEL[section.verdict]}`)
    lines.push('')
    lines.push(section.summary || '_No summary._')
  }

  lines.push('')
  lines.push('## Bull Case')
  pushList(lines, report.bullCase)
  lines.push('')
  lines.push('## Bear Case')
  pushList(lines, report.bearCase)
  lines.push('')
  lines.push('## Catalysts')
  pushList(lines, report.catalysts)
  lines.push('')
  lines.push('## Risks')
  pushList(lines, report.risks)

  if (includeEvidence) {
    lines.push('')
    lines.push('## Evidence')
    let hasCitedCheck = false
    const checks = options.checks
    if (checks && checks.reportId === report.id && !checks.blocked) {
      lines.push('', 'Report ' + report.id + ' · ' + report.runStatus)
      // Do not export the local PDF, snippets, names, paths, queries or user annotations.
      const citations = [...checks.claims, ...(checks.trend?.points ?? [])]
      for (const [index, check] of citations.entries()) {
        if (!check.cited) continue
        const locations = check.sources.map(s => s.ref
          ? [
              s.period, s.basis,
              s.page != null ? 'p.' + s.page : undefined,
              s.table != null ? 'T' + s.table : undefined,
              s.row != null ? 'R' + s.row : undefined,
              s.column != null ? 'C' + s.column : undefined,
              s.currency, s.version,
            ].filter(Boolean).join(' ')
          : s.provider === 'tushare' && (s.basis === 'ytd' || s.basis === 'balance')
            ? [s.provider, s.field, s.period, s.basis, s.published, s.runId, s.version].join(' ')
            : [s.runId, s.field, s.version].join(' '))
        lines.push('', '- [' + (index + 1) + '] ' + check.field + ' · ' + check.semantic +
          ' · ' + (check.formula ?? '—') + ' · ' + locations.join(' / '))
        hasCitedCheck = true
      }
    }
    const refs = report.sections.flatMap((section) =>
      section.evidence.map((ref) => ({
        sectionTitle: section.title,
        claim: ref.claim,
        capabilityId: ref.capabilityId,
        runId: ref.runId,
        fetchedAt: ref.fetchedAt,
      }))
    )
    if (!hasCitedCheck && refs.length === 0) {
      lines.push('')
      lines.push('_None listed._')
    } else {
      for (const ref of refs) {
        lines.push('')
        const fetchedAt = typeof ref.fetchedAt === 'number' ? new Date(ref.fetchedAt) : undefined
        const timestamp = fetchedAt && Number.isFinite(fetchedAt.getTime())
          ? ` · Fetched ${fetchedAt.toISOString()}`
          : ''
        lines.push(`- ${ref.sectionTitle}: ${ref.claim || '(claim not recorded)'} — ${ref.capabilityId} (run ${ref.runId})${timestamp}`)
      }
    }
  }

  return `${lines.join('\n').trim()}\n`
}
