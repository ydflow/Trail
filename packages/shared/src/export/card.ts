import type { ResearchReport, ResearchSection, ResearchStance, ResearchVerdict } from '@finagent/core'
import { strategyName } from './markdown.ts'

/**
 * Share-card renderer for a ResearchReport (spec §54).
 *
 * Produces a self-contained SVG snapshot plus the equivalent plain text for
 * clipboard copy. Pure and deterministic: identical input → identical bytes.
 *
 * PRIVACY (spec §55): the card renders ONLY report content — symbol, stance,
 * confidence, section verdicts, the top risk and the date. Portfolio size,
 * positions, account balances or any other user-account data never appear
 * because the report domain carries none; `redactForShare` (privacy.ts) is
 * the defensive backstop for reports that somehow carry account-like fields.
 */

export interface ShareCard {
  svg: string
  /** Plain-text mirror of the card content for copy-to-clipboard. */
  text: string
}

const PROJECT_URL = 'https://github.com/ydflow/Trail'

const CARD_WIDTH = 640
const CARD_HEIGHT = 460

const FONT_FAMILY = "'SF Mono', 'JetBrains Mono', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', 'Microsoft YaHei', ui-monospace, monospace"

const STANCE_LABEL: Record<ResearchStance, string> = {
  bullish: 'BULLISH',
  bearish: 'BEARISH',
  neutral: 'NEUTRAL',
}

const STANCE_TONE: Record<ResearchStance, string> = {
  bullish: '#34d399',
  bearish: '#f87171',
  neutral: '#a3aab8',
}

const VERDICT_LABEL: Record<ResearchVerdict, string> = {
  positive: 'Positive',
  negative: 'Negative',
  neutral: 'Neutral',
  unavailable: 'Unavailable',
}

const VERDICT_TONE: Record<ResearchVerdict, string> = {
  positive: '#34d399',
  negative: '#f87171',
  neutral: '#a3aab8',
  unavailable: '#fbbf24',
}

/** Keys whose section verdicts the card prefers, in display order. */
const PREFERRED_SECTION_KEYS = ['growth', 'valuation', 'risk'] as const

/** Escape a string for safe embedding in XML/SVG content. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Up to three sections for the card: growth/valuation/risk-like keys first
 * (in that preference order), then remaining sections in report order.
 * Deterministic and total — always returns the same pick for the same report.
 */
export function pickShareSections(report: ResearchReport): ResearchSection[] {
  const chosen: ResearchSection[] = []
  const seen = new Set<ResearchSection>()
  for (const key of PREFERRED_SECTION_KEYS) {
    const section = report.sections.find((s) => s.key.toLowerCase().includes(key) && !seen.has(s))
    if (section) {
      chosen.push(section)
      seen.add(section)
    }
  }
  const rest = report.sections.filter((s) => !seen.has(s))
  return [...chosen, ...rest].slice(0, 3)
}

const RISK_LINE_CHARS = 56
const RISK_LINE_PX = 576
const RISK_FONT_PX = 13
const WIDE_CHAR_WIDTH = (RISK_LINE_CHARS * RISK_FONT_PX) / RISK_LINE_PX

const graphemes = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })
const NO_BREAK_PAIR = /^[\p{Ps}\p{Pi}]|[\p{Pe}\p{Pf}\p{Po}]$/u

function isWide(char: string): boolean {
  return (char.codePointAt(0) ?? 0) >= 0x2e80
}

function textWidth(text: string): number {
  let width = 0
  for (const { segment } of graphemes.segment(text)) width += isWide(segment) ? WIDE_CHAR_WIDTH : 1
  return width
}

function canBreakBetween(previous: string, next: string): boolean {
  return next === ' ' || ((isWide(previous) || isWide(next)) && !NO_BREAK_PAIR.test(previous + next))
}

/** Split text into lines of at most `maxChars` (word-boundary aware). */
export function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = []
  let current = ''
  let previous = ''
  let breakAt = 0
  for (const { segment } of graphemes.segment(text.trim().replace(/\s+/g, ' '))) {
    if (canBreakBetween(previous, segment)) breakAt = current.length
    if (current && segment !== ' ' && textWidth(current + segment) > maxChars) {
      const end = breakAt || current.length
      lines.push(current.slice(0, end).trimEnd())
      current = current.slice(end).trimStart()
      breakAt = 0
    }
    current += segment
    previous = segment
  }
  if (current) lines.push(current)
  return lines
}

/** UTC ISO string, or undefined when `ms` is not a representable Date. */
function utcIso(ms: number): string | undefined {
  const date = new Date(ms)
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined
}

/** The first risk bullet, trimmed to at most two card lines. */
function keyRiskLines(report: ResearchReport): string[] {
  const risk = report.risks[0]
  if (!risk) return []
  const lines = wrapText(risk, RISK_LINE_CHARS)
  if (lines.length <= 2) return lines
  const [first, second] = lines
  return [first, `${wrapText(second, RISK_LINE_CHARS - 1)[0]}…`]
}

export function reportToShareCard(report: ResearchReport): ShareCard {
  const sections = pickShareSections(report)
  const strategy = strategyName(report.strategyId)
  const generated = utcIso(report.generatedAt)
  const label = report.plan ? 'LOCAL FACTS' : STANCE_LABEL[report.stance]
  const detail = report.plan
    ? (report.plan.cutoffMs == null ? 'Current sources' : (utcIso(report.plan.cutoffMs) ?? 'Unknown'))
    : Math.round(report.confidence * 100) + '% confidence'
  const riskLines = keyRiskLines(report)

  const verdictRows = sections
    .map((section, index) => {
      const y = 164 + index * 34
      return [
        `<text x="32" y="${y}" font-size="15" fill="#c9d1dc" font-family="${FONT_FAMILY}">${escapeXml(section.title)}</text>`,
        `<text x="608" y="${y}" text-anchor="end" font-size="15" font-weight="600" fill="${VERDICT_TONE[section.verdict]}" font-family="${FONT_FAMILY}">${VERDICT_LABEL[section.verdict]}</text>`,
      ].join('\n')
    })
    .join('\n')

  const strategyLine = strategy
    ? `<text x="32" y="92" font-size="13" fill="#8b93a1" font-family="${FONT_FAMILY}">${escapeXml(strategy)}</text>`
    : ''
  const dateLine = generated
    ? `<text x="608" y="96" text-anchor="end" font-size="12" fill="#6b7480" font-family="${FONT_FAMILY}">${escapeXml(generated)}</text>`
    : ''

  const riskBlock =
    riskLines.length === 0
      ? `<text x="32" y="310" font-size="13" fill="#8b93a1" font-family="${FONT_FAMILY}">No key risks flagged.</text>`
      : riskLines
          .map(
            (line, index) =>
              `<text x="32" y="${310 + index * 24}" font-size="13" fill="#c9d1dc" font-family="${FONT_FAMILY}">${escapeXml(line)}</text>`
          )
          .join('\n')

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" role="img" aria-label="Trail research snapshot for ${escapeXml(report.symbol)}">`,
    `  <rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" rx="20" fill="#10141a"/>`,
    `  <rect width="${CARD_WIDTH}" height="6" fill="${STANCE_TONE[report.stance]}"/>`,
    `  <text x="32" y="54" font-size="34" font-weight="700" fill="#f5f7fa" font-family="${FONT_FAMILY}">${escapeXml(report.symbol)}</text>`,
    `  <text x="608" y="54" text-anchor="end" font-size="18" font-weight="700" fill="${STANCE_TONE[report.stance]}" font-family="${FONT_FAMILY}">${label}</text>`,
    `  <text x="608" y="78" text-anchor="end" font-size="13" fill="#8b93a1" font-family="${FONT_FAMILY}">${detail}</text>`,
    strategyLine,
    dateLine,
    `  <line x1="32" y1="124" x2="608" y2="124" stroke="#232a33" stroke-width="1"/>`,
    verdictRows,
    `  <text x="32" y="280" font-size="11" letter-spacing="1.5" fill="#6b7480" font-family="${FONT_FAMILY}">KEY RISK</text>`,
    riskBlock,
    `  <line x1="32" y1="384" x2="608" y2="384" stroke="#232a33" stroke-width="1"/>`,
    `  <text x="32" y="418" font-size="13" font-weight="700" fill="#f5f7fa" font-family="${FONT_FAMILY}">Trail</text>`,
    `  <text x="608" y="418" text-anchor="end" font-size="11" fill="#6b7480" font-family="${FONT_FAMILY}">Research snapshot</text>`,
    '</svg>',
  ].join('\n')

  const textLines: string[] = [
    `${report.symbol} — ${label} · ${detail}`,
  ]
  const meta: string[] = []
  if (strategy) meta.push(strategy)
  if (generated) meta.push(`Generated ${generated}`)
  if (meta.length > 0) textLines.push(meta.join(' · '))
  for (const section of sections) {
    textLines.push(`${section.title}: ${VERDICT_LABEL[section.verdict]}`)
  }
  textLines.push(report.risks[0] ? `Key risk: ${report.risks[0]}` : 'Key risk: none flagged')
  textLines.push('— Trail research snapshot', PROJECT_URL)

  return { svg, text: textLines.join('\n') }
}
