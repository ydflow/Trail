import type { FilingBounds, FilingCommand, FilingReference, FilingResponse, FilingSegment, ResearchRequestV1 } from '@finagent/core';
import type { FinagentClient } from '../../client';

export const referenceLimit = 12;
export const validSymbol = (value: string) => /^\d{6}\.(SH|SZ)$/.test(value);
export const sameReference = (a: FilingReference, b: FilingReference) =>
  a.documentId === b.documentId && a.segmentId === b.segmentId;

export function toggleReference(refs: FilingReference[], target: FilingReference) {
  if (refs.some(item => sameReference(item, target))) return refs.filter(item => !sameReference(item, target));
  return refs.length < referenceLimit ? [...refs, target] : refs;
}

export function updateScope<T extends Pick<ResearchRequestV1, 'allowedSources' | 'filingRefs'>>(request: T, changed: boolean): T {
  if (!changed && request.allowedSources.includes('company') && request.filingRefs?.length) return request;
  const next = { ...request };
  delete next.filingRefs;
  return next;
}

export function referencedSegment(reply: FilingResponse, ref: FilingReference, symbol: string) {
  if (reply.document?.id !== ref.documentId || reply.document.symbol !== symbol) return;
  return reply.segments?.find(segment => segment.id === ref.segmentId && segment.page === reply.page);
}

export function rowHeading(cell: FilingSegment, segments: FilingSegment[] = []) {
  if (cell.kind !== 'cell' || cell.table == null || cell.row == null || !cell.column || cell.column <= 1) return;
  return segments.find(item => item.kind === 'cell' && item.page === cell.page &&
    item.table === cell.table && item.row === cell.row && item.column === 1)?.text;
}

type Point = Pick<FilingBounds, 'x' | 'y'>;
export function dragBounds(a: Point, b: Point): FilingBounds | undefined {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const x = clamp(Math.min(a.x, b.x));
  const y = clamp(Math.min(a.y, b.y));
  const width = clamp(Math.max(a.x, b.x)) - x;
  const height = clamp(Math.max(a.y, b.y)) - y;
  if (width > 0 && height > 0) return { x, y, width, height };
}

export type FilingsClient = NonNullable<FinagentClient['filings']>;
export function issueKey(code?: string) {
  return 'filings.' + (code && /^FILING_[A-Z_]+$/.test(code) ? code : 'FILING_IO');
}
export const requestError = (code: string) => code.startsWith('FILING_') ? issueKey(code) : 'research.' + code;

// Surface a bounded diagnostic, never the underlying storage error or a local path.
export class FilingIssue extends Error {}
export const issue = (error: unknown) => error instanceof FilingIssue ? error.message : issueKey();

export async function send(api: FilingsClient, command: FilingCommand | File[]) {
  const result = Array.isArray(command) ? await api.drop(command) : await api.command(command);
  if (!result.ok) throw new FilingIssue(issueKey(result.error.code));
  return result.data;
}
