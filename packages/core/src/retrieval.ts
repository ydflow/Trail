import type { FilingReference, FilingScope } from './filings.ts';

/** The caller must select originals. An empty selection means no access. */
export type FilingDecision = 'single' | 'multi';
export interface FilingQuery extends FilingScope {
  decision?: FilingDecision;
  decisionRoute?: import('./decision-models.ts').DecisionRoute;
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
  note?: string;
  manual?: boolean;
}
export interface DecisionStep {
  lane: 'initial' | 'A' | 'B';
  round: number;
  state: 'pending' | 'judged' | 'disabled' | 'failed' | 'empty' | 'interrupted';
  called: boolean;
  elapsedMs: number;
  // Only store the order fingerprint and scores. Re-open the same authorized
  // originals before showing any excerpt, query expansion or source location.
  candidates: string;
  scores?: number[];
}
export interface DecisionLedger {
  snapshot?: string;
  steps: DecisionStep[];
}
export interface SearchRound {
  query: string;
  terms: string[];
  expanded: string[];
  bridge?: string;
  source?: FilingReference;
  elapsedMs: number;
  choices: { hit: FilingHit; score?: number; reason: 'keep' | 'lower' | 'duplicate' | 'below' | 'keyword' }[];
}
export interface DecisionPath {
  method: 'keyword' | FilingDecision;
  model?: string;
  cloud?: boolean;
  stop: 'disabled' | 'failed' | 'empty' | 'noNew' | 'limit' | 'noBridge' | 'budget' | 'interrupted';
  calls: number;
  rounds: SearchRound[];
}
export interface KeywordSearch {
  path?: DecisionPath;
  terms: string[];
  expanded: string[];
  documents: number;
  hits: FilingHit[];
  stop: 'located' | 'insufficient' | 'structured' | 'outside';
  elapsedMs: number;
  cutoffMs: number;
}
export type ReviewTopic = 'demand' | 'terms';
export interface ProbeBranch {
  lane: 'A' | 'B';
  target: 'receipts' | 'settlement' | 'revenue';
  state: DecisionStep['state'];
  called: boolean;
  elapsedMs: number;
  hits: FilingReference[];
  duplicates: number;
  accepted: FilingReference[];
}
export interface ProbeTrace {
  stop: 'compared' | 'budget' | 'unavailable' | 'noGap';
  before: { open: ReviewTopic[]; evidence: FilingReference[]; confirmedTerms?: FilingReference };
  branches: ProbeBranch[];
}
/** This delta contains no company, amount, user text or document identifiers. */
export interface ProbeReview {
  before: ReviewTopic[];
  open: ReviewTopic[];
  withdrawn: ReviewTopic[];
  discarded: boolean;
  added: number;
  termsConfirmed: boolean;
  results: Array<{ target: ProbeBranch['target']; state: DecisionStep['state']; useful: boolean }>;
}
export interface RetrievalTrace {
  probe?: ProbeTrace;
  method: 'fts5-bm25-v1' | 'decision-v1' | 'sag2-v1';
  decisions?: DecisionLedger;
  elapsedMs: number;
  /** References only. Resolve their content and recheck access again before display. */
  matches: FilingReference[];
}
