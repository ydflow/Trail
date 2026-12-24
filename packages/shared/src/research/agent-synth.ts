import type { ResearchSynthesis, ResearchSynthesisInput, ResearchSynthesizer } from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';
import { scrubInjectedPhrases } from './sanitize.ts';

/**
 * Agent-backed synthesizer boundary. The runner is injected by the Lead at
 * integration (it drives the agent kernel in a research session); here we
 * only define the contract, the JSON parser, and the honest fallback.
 */

export type ResearchAgentRunner = (
  input: ResearchSynthesisInput,
  signal?: AbortSignal
) => Promise<ResearchSynthesis>;

const STANCE_VALUES = new Set(['bullish', 'bearish', 'neutral']);
const VERDICT_VALUES = new Set(['positive', 'negative', 'neutral', 'unavailable']);

/**
 * Parse an agent's textual synthesis output into a strictly-validated
 * `ResearchSynthesis`. Accepts raw JSON or a fenced ` ```json ` block.
 * Throws `SYNTHESIS_PARSE_ERROR` on any shape violation.
 */
export function parseSynthesisJson(text: string): ResearchSynthesis {
  const candidate = extractJson(text);
  if (!candidate || typeof candidate !== 'object') {
    throw createCodeError(
      'SYNTHESIS_PARSE_ERROR',
      'Synthesis output did not contain a JSON object.'
    );
  }
  const value = candidate as Record<string, unknown>;

  if (typeof value.summary !== 'string' || value.summary.length === 0) {
    throw createCodeError('SYNTHESIS_PARSE_ERROR', 'Missing "summary" string.');
  }
  if (typeof value.stance !== 'string' || !STANCE_VALUES.has(value.stance)) {
    throw createCodeError('SYNTHESIS_PARSE_ERROR', 'Invalid or missing "stance".');
  }
  if (typeof value.confidence !== 'number' || !Number.isFinite(value.confidence)) {
    throw createCodeError('SYNTHESIS_PARSE_ERROR', 'Missing numeric "confidence".');
  }
  const confidence = Math.min(1, Math.max(0, value.confidence));

  if (!Array.isArray(value.sections)) {
    throw createCodeError('SYNTHESIS_PARSE_ERROR', 'Missing "sections" array.');
  }
  const sections = value.sections.map((section, index) => {
    if (!section || typeof section !== 'object') {
      throw createCodeError('SYNTHESIS_PARSE_ERROR', `sections[${index}] is not an object.`);
    }
    const entry = section as Record<string, unknown>;
    if (typeof entry.key !== 'string' || typeof entry.title !== 'string') {
      throw createCodeError('SYNTHESIS_PARSE_ERROR', `sections[${index}] missing key/title.`);
    }
    if (typeof entry.verdict !== 'string' || !VERDICT_VALUES.has(entry.verdict)) {
      throw createCodeError('SYNTHESIS_PARSE_ERROR', `sections[${index}] has invalid verdict.`);
    }
    if (typeof entry.summary !== 'string') {
      throw createCodeError('SYNTHESIS_PARSE_ERROR', `sections[${index}] missing summary.`);
    }
    return {
      key: entry.key,
      title: entry.title,
      verdict: entry.verdict as ResearchSynthesis['sections'][number]['verdict'],
      summary: entry.summary,
    };
  });

  return {
    summary: scrub(value.summary),
    stance: value.stance as ResearchSynthesis['stance'],
    confidence,
    sections: sections.map((section) => ({ ...section, summary: scrub(section.summary) })),
    bullCase: stringArray(value.bullCase, 'bullCase').map(scrub),
    bearCase: stringArray(value.bearCase, 'bearCase').map(scrub),
    catalysts: stringArray(value.catalysts, 'catalysts').map(scrub),
    risks: stringArray(value.risks, 'risks').map(scrub),
  };
}

/**
 * Security: synthesis prose can echo injection phrasing copied from untrusted
 * source text (the model was instructed not to, but output is the last line of
 * defense). Sentences repeating known injection phrasing are dropped; a value
 * emptied entirely by scrubbing falls back to its original — the parser's
 * non-empty contract must hold even for fully-injected prose.
 */
function scrub(text: string): string {
  const scrubbed = scrubInjectedPhrases(text).text;
  return scrubbed.length > 0 ? scrubbed : text;
}

/**
 * Wrap an agent runner as a `ResearchSynthesizer` with a deterministic local
 * fallback: any failure (agent unavailable, malformed output, parse error)
 * degrades to the honest local synthesizer — never fabricated prose.
 */
export function createAgentSynthesizer(
  run: ResearchAgentRunner,
  options: { onFallback?: (error: unknown) => void } = {}
): ResearchSynthesizer {
  const fallback = new LocalResearchSynthesizer();
  return {
    async synthesize(input, signal) {
      // Plan grants cover only the scoped role projection, never this generic agent.
      if (input.plan) return fallback.synthesize(input, signal);
      try {
        return await run(input, signal);
      } catch (error) {
        if (signal?.aborted) throw error;
        try { options.onFallback?.(error); } catch { /* Diagnostics cannot prevent fallback. */ }
        const synthesis = await fallback.synthesize(input, signal);
        const notice = 'Model synthesis unavailable; this report uses local rules applied to the saved evidence.';
        return { ...synthesis, summary: `${notice} ${synthesis.summary}`, risks: [notice, ...synthesis.risks] };
      }
    },
  };
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();

  // Try the whole reply first: a JSON string value may itself contain a
  // Markdown code fence, which the fence match below would cut through.
  const direct = tryParse(trimmed);
  if (direct !== undefined) return direct;

  // Fenced Markdown blocks around the JSON. The first closing fence is tried
  // first (the common case), then the last one: the first covers a fenced
  // block followed by a later unrelated fence, and the last covers a code
  // fence inside a JSON string value. A reply that has both, plus trailing
  // prose containing "}", is not handled here; the {...} fallback below may
  // still recover it when the trailing text has no "}".
  const opening = trimmed.indexOf('```');
  if (opening >= 0) {
    const start = opening + 3;
    const first = trimmed.indexOf('```', start);
    for (const end of new Set([first, trimmed.lastIndexOf('```')])) {
      if (end < start) continue;
      const parsed = tryParse(trimmed.slice(start, end).replace(/^json/, '').trimStart());
      if (parsed !== undefined) return parsed;
    }
  }

  // Last resort: find the first balanced-looking {...} span.
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return tryParse(trimmed.slice(start, end + 1));
  }
  return undefined;
}

function tryParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function stringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw createCodeError('SYNTHESIS_PARSE_ERROR', `Missing or invalid "${field}" string array.`);
  }
  return value as string[];
}
