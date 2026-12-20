import type { JudgmentChange, JudgmentGraph } from './judgments.ts';
import type { ResearchReportVersion } from './research.ts';

export interface ReviewChoice {
  key: string;
  choice: 'accept' | 'keep' | 'edit' | 'later';
  reason?: string;
  text?: string;
}
export interface ReviewEntry extends ReviewChoice {
  id: string;
  symbol: string;
  reportId: string;
  previousId: string;
  version: number;
  method?: string;
  sourceId: string;
  parent?: string;
  at: number;
  origin: string;
  triggerId?: string;
}
export interface ArchiveItem extends ResearchReportVersion {
  previousId?: string;
  pending: number;
  unavailable?: boolean;
  group: string;
}
export interface ReviewPair {
  current: JudgmentGraph;
  previous?: JudgmentGraph;
  rows: JudgmentChange[];
  superseded: string[];
  canonical: boolean;
  origin: string;
  revision: string;
  draft: ReviewChoice[];
  history: ReviewEntry[];
  pending: number;
}
export type ReviewCommand =
  | { action: 'index' }
  | { action: 'group'; symbol: string; group: string }
  | { action: 'read'; reportId: string; previousId?: string }
  | { action: 'draft' | 'commit'; reportId: string; previousId: string; revision: string; choices: ReviewChoice[] };

export interface ReviewResult { pair?: ReviewPair; index?: ArchiveItem[] }
