import type { FilingReference } from './filings.ts';

/** Only immutable IDs and the decision travel with a report. Resolve PDFs again on each read. */
export interface VerificationRecord {
  version: 1;
  body: string;
  runId: string;
  blocked: boolean;
  sources: Array<{ documentId: string; version: string }>;
  parentId?: string;
  action?: 'draft' | 'correct' | 'withdraw' | 'discard';
  field?: string;
}

export type FactBasis = 'quarter' | 'ytd' | 'balance' | 'spot' | 'ttm' | 'ratio';
export type VerificationStatus = 'supported' | 'contradicted' | 'insufficient_evidence';
export interface CheckSource {
  version: string;
  field: string;
  symbol: string;
  period: string;
  basis?: FactBasis;
  currency?: string;
  unit?: string;
  value?: string;
  runId?: string;
  provider?: string;
  fetchedAt?: number;
  ref?: FilingReference;
  published?: string;
  page?: number;
  printedPage?: number;
  table?: number;
  row?: number;
  column?: number;
}
export interface Calculation {
  status: VerificationStatus;
  reason?: 'zero' | 'basis' | 'missing' | 'version' | 'invalid' | 'unsupported' | 'conflict';
  formula?: string;
  denominator?: string;
  expected?: string;
  draft?: string;
  unit?: string;
}
export interface CheckedClaim extends Calculation {
  id: string;
  field: string;
  sources: CheckSource[];
  /** Exact locations in the generated text, including repeated summary references. */
  section?: number;
  inSummary?: boolean;
  editable?: boolean;
  cited: boolean;
  semantic: VerificationStatus;
}
export interface ReportChecks {
  reportId: string;
  blocked: boolean;
  claims: CheckedClaim[];
  /** Year-over-year comparisons derived on read from the pinned statement snapshot. */
  trend?: { periods: string[]; points: CheckedClaim[] };
}
export type CheckCommand =
  | { action: 'read'; reportId: string }
  | { action: 'discard'; reportId: string }
  | { action: 'withdraw'; reportId: string; topic: import('./retrieval.ts').ReviewTopic }
  | { action: 'draft'; reportId: string; claimId: string; value: string }
  | { action: 'correct'; reportId: string; claimId: string };
