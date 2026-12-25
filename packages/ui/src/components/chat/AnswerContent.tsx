import React, { useMemo } from 'react';
import type { AnswerBlock, Message } from '@finagent/core';
import { CITATION_MARKER_START, isCitationSourceId, parseAnswerBlock, parseCitationSegments } from '@finagent/core';
import { parseAnswerSegments, splitLiteralSpans } from './blocks/parseAnswerSegments';
import { AnswerBlockView } from './blocks/AnswerBlockView';
import { MarkdownContent } from './MarkdownContent';
import { CitationsContext } from './citationsContext';
import { assignCitationNumbers, collectCitationSources, type CitationIndex } from '../../lib/citations';

/** Don't flash an incomplete citation and its internal ID between deltas. */
function streamingText(content: string) {
  const start = content.lastIndexOf(CITATION_MARKER_START[0]);
  if (start < 0) return content;
  const tail = content.slice(start);
  if (CITATION_MARKER_START.startsWith(tail) ||
    (tail.startsWith(CITATION_MARKER_START) && isCitationSourceId(tail.slice(CITATION_MARKER_START.length)))) {
    return content.slice(0, start);
  }
  return content;
}

/**
 * Copilot answer renderer: Markdown text interleaved with typed financial
 * answer blocks and inline citation markers. Works identically for
 * the live streaming answer and for persisted messages — blocks and markers
 * are part of the message content itself, so a reload rebuilds them from the
 * same bytes. Text segments render through the existing hardened Markdown
 * pipeline (`streaming` coalesces token bursts).
 *
 * When the owning message is provided, citation markers and block evidence ids
 * share one `[n]` numbering space and deep-link into the SourceInspector; a
 * marker without a backing tool call renders muted and inert.
 */
export const AnswerContent: React.FC<{
  content: string;
  streaming?: boolean;
  focused?: boolean;
  sourceIndex?: CitationIndex;
  className?: string;
  /** Owning message, used to resolve citation ids into numbered sources. */
  message?: Message;
  /** Deep-link handler for resolved citations (opens the SourceInspector). */
  onOpenSource?: (sourceId: string) => void;
}> = ({ content, streaming, focused, sourceIndex, className = '', message, onOpenSource }) => {
  const segments = useMemo(() => parseAnswerSegments(streaming ? streamingText(content) : content), [content, streaming]);
  // Citations resolve whenever the message carries evidence records — not only
  // when the text contains inline markers: a deterministic local-backend answer
  // has no markers but its typed blocks still reference real tool calls.
  const hasCitations = content.includes(CITATION_MARKER_START) || Boolean(sourceIndex?.sources.length || message?.toolCalls?.length);
  const baseClass = `break-words text-[14px] leading-relaxed ${className}`;

  const citations = useMemo(() => {
    if (!hasCitations) return null;
    const sources = sourceIndex ?? (message ? collectCitationSources(message) : null);
    const knownIds = sources ? new Set(sources.sources.map((source) => source.id)) : null;
    const inlineOrder: string[] = [];
    for (const segment of segments) {
      if (segment.kind !== 'text') continue;
      // Markers inside code or link text are literal examples, not citations.
      const prose = splitLiteralSpans(segment.text).flatMap(span => span.kind === 'prose' ? parseCitationSegments(span.text) : []);
      for (const part of prose) {
        if (part.kind !== 'citation' || inlineOrder.includes(part.sourceId)) continue;
        // Unknown ids never enter the numbering space — they render muted.
        if (!knownIds || knownIds.has(part.sourceId)) inlineOrder.push(part.sourceId);
      }
    }
    const blocks = segments
      .filter((segment): segment is Extract<typeof segment, { kind: 'block' }> => segment.kind === 'block')
      .flatMap((segment) => parseAnswerBlockBodies(segment.body))
      .map((block) => (knownIds ? filterBlockEvidenceIds(block, knownIds) : block));
    const numbers = assignCitationNumbers(inlineOrder, blocks);
    return { numbers, sources };
  }, [segments, hasCitations, message, sourceIndex]);

  const contextValue = useMemo(
    () => ({
      numbers: citations?.numbers ?? new Map<string, number>(),
      sourceIds: citations?.sources ? new Set(citations.sources.sources.map((source) => source.id)) : null,
      sourceById: citations?.sources?.byId,
      ...(onOpenSource && citations?.sources ? { onOpenSource: (sourceId: string) => onOpenSource(sourceId) } : {}),
    }),
    [citations, onOpenSource]
  );

  return (
    <CitationsContext.Provider value={contextValue}>
      <div className={`markdown-content ${baseClass}`}>
        {segments.map((segment, index) =>
          segment.kind === 'text' ? (
            <MarkdownContent key={index} answer={focused ? 'full' : 'panel'} content={segment.text} streaming={streaming} />
          ) : (
            <AnswerBlockView key={index} body={segment.body} closed={segment.closed} />
          )
        )}
      </div>
    </CitationsContext.Provider>
  );
};

/** Parse a closed fence body; invalid bodies yield nothing (AnswerBlockView shows its own degradation). */
function parseAnswerBlockBodies(body: string): AnswerBlock[] {
  const result = parseAnswerBlock(body);
  return result.ok && result.block ? [result.block] : [];
}

/** Drop evidence ids that do not resolve against the message's sources. */
function filterBlockEvidenceIds(block: AnswerBlock, knownIds: Set<string>): AnswerBlock {
  const filter = (ids: string[] | undefined) => ids?.filter((id) => knownIds.has(id));
  const filtered = { ...block, evidenceIds: filter(block.evidenceIds) };
  if (block.type === 'metric_grid' && filtered.type === 'metric_grid') {
    return {
      ...filtered,
      metrics: block.metrics.map((metric, index) => ({
        ...metric,
        evidenceIds: filter(block.metrics[index]?.evidenceIds),
      })),
    };
  }
  return filtered;
}
