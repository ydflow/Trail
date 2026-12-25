import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy } from 'lucide-react';
import { parseCitationSegments } from '@finagent/core';
import type { CitationIndex } from '../../lib/citations';
import { parseAnswerSegments, splitLiteralSpans } from './blocks/parseAnswerSegments';

/** Copy the whole answer even if the reading preview is folded. Preserve
 * Markdown tables and export visible financial blocks instead of raw JSON. */
export function answerForClipboard(markdown: string, root: HTMLElement, sources: CitationIndex): string {
  const notes = new Map<string, string>();
  for (const chip of Array.from(root.querySelectorAll<HTMLElement>('[data-citation-id], [data-evidence-id]'))) {
    const id = chip.dataset.citationId ?? chip.dataset.evidenceId;
    const number = chip.textContent?.match(/^\[?(\d+)\]?$/)?.[1];
    if (id && number && sources.byId.has(id)) notes.set(id, number);
  }
  const blocks = root.querySelectorAll<HTMLElement>('[data-block-type], [data-testid="answer-block-invalid"]');
  let index = 0;
  const body = parseAnswerSegments(markdown).map(segment => {
    if (segment.kind === 'block') {
      const block = blocks[index++];
      return block?.innerText ?? block?.textContent ?? '';
    }
    return splitLiteralSpans(segment.text).map(span => span.kind === 'literal' ? span.text
      : parseCitationSegments(span.text).map(part => {
        if (part.kind === 'text') return part.text;
        const number = notes.get(part.sourceId);
        return number ? '[' + number + ']' : '[?]';
      }).join('')).join('');
  }).join('\n').trim();
  const references = Array.from(notes, ([id, number]) => {
    const source = sources.byId.get(id)!;
    return '[' + number + '] ' + [source.provider, source.title ?? source.toolName].filter(Boolean).join(' · ');
  });
  return references.length ? body + '\n\n' + references.join('\n') : body;
}

export function CopyAnswer({ markdown, contentRef, sources }: {
  markdown: string;
  contentRef: React.RefObject<HTMLDivElement>;
  sources: CitationIndex;
}) {
  return <CopyButton kind="answer" read={() => contentRef.current
    ? answerForClipboard(markdown, contentRef.current, sources) : ''} />;
}

/** Copy tab-separated financial values. Citation numbers and action labels
 * are UI, and must never be concatenated with a reported amount. */
export function tableForClipboard(table: HTMLTableElement): string {
  const copy = table.cloneNode(true) as HTMLTableElement;
  copy.querySelectorAll('button, [data-citation-id], [role="status"]').forEach(element => element.remove());
  return Array.from(copy.rows, row => Array.from(row.cells, cell =>
    (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
  ).join('\t')).join('\n');
}

export function CopyButton({ kind, read }: {
  kind: 'answer' | 'table' | 'code';
  read: (button: HTMLButtonElement) => string;
}) {
  const { t } = useTranslation();
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (!result) return;
    const timeout = setTimeout(() => setResult(null), result === 'failed' ? 3000 : 1600);
    return () => clearTimeout(timeout);
  }, [result]);
  const label = t(result === 'copied' ? 'agent.blocks.copied' :
    kind === 'table' ? 'agent.blocks.copy' : kind === 'code' ? 'agent.chat.copyCode' : 'agent.chat.copy');
  return <>
    <button type="button" className="focus-copy" data-testid={'copy-' + kind} title={label} aria-label={label} onClick={async event => {
      try {
        const value = read(event.currentTarget);
        if (!value) return;
        await navigator.clipboard.writeText(value);
        setResult('copied');
      } catch {
        setResult('failed');
      }
    }}>
      {result === 'copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
    </button>
    {result && <span role="status" className={result === 'copied' ? 'sr-only' : 'focus-copy-error'}>
      {result === 'copied' ? label : t('agent.chat.copyFailed')}
    </span>}
  </>;
}
