import type { FilingReference, FilingScope } from './filings.ts';

/** The caller must select originals. An empty selection means no access. */
export interface FilingQuery extends FilingScope {
  query: string;
  documentIds: string[];
}
export type DocumentQuery = FilingQuery | { reportId: string; query: string; cutoffMs?: number };

export interface FilingHit {
  ref: FilingReference;
  version: string;
  period?: string;
  published: string;
  page: number;
  table?: number;
  row?: number;
  column?: number;
  unit?: string;
  heading?: string;
  excerpt: string;
  score: number;
  related: boolean;
  manual?: boolean;
}
export interface KeywordSearch {
  terms: string[];
  expanded: string[];
  documents: number;
  hits: FilingHit[];
  stop: 'located' | 'insufficient' | 'structured' | 'outside';
  elapsedMs: number;
  cutoffMs: number;
}
export interface RetrievalTrace {
  method: 'fts5-bm25-v1';
  elapsedMs: number;
  /** References only. Resolve their content and recheck access again before display. */
  matches: FilingReference[];
}
