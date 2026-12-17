import type { RetrievalTrace } from './retrieval.ts';
import type { MethodRecipe } from './learning.ts';
import type { TrialAnswer, TrialIssue } from './method-replay.ts';

/** Closed, offline search space. A version's exceptions stay fixed during a run. */
export interface LabComponents {
  expansion: boolean;
  counter: boolean;
  tool: 'single' | 'multi';
  ranker: 'dice' | 'cosine';
}
export interface LabConfig extends Partial<LabComponents> {
  trigger: MethodRecipe['trigger'] | 'auto';
  target: MethodRecipe['target'] | 'auto';
}
export type LabReason = 'duplicate' | 'invalid' | 'complexity' | 'leak' | 'inactive' | 'budget' |
  'unstable' | 'regression' | 'flat' | 'dominated' | 'modelOnly' | 'baseline' | 'selected' | 'pending';
export type LabHypothesis = 'control' | 'source' | 'coverage' | 'simplify' | 'explore' | 'factorial' | 'skillSwap' | 'toolSwap' | 'modelSwap' | 'ablation';
export interface LabTrace extends TrialAnswer {
  id: string;
  steps: { lane: string; called: boolean; state: string; candidates: string; scores?: number[] }[];
  execution?: {
    trigger: LabConfig['trigger'];
    target: LabConfig['target'];
    verdict: string;
    retrieval: 'single' | 'multi';
    method: RetrievalTrace['method'];
    modelCalls: number;
    searchIterations: number;
    gap: boolean;
  };
  allocation?: { lane: string; limit: number; used: number; extended: number; rejected: number }[];
  verified: boolean;
  tool: string;
  units: number;
}
export interface LabMetrics {
  recalled: number; required: number; retained: number; anchors: number; correct: number;
  cited: number; citations: number; stable: number; unsupported: number; noise: number;
  average: number; p95: number; leaks: number; count: number;
}
export interface LabCandidate {
  id: string;
  parent?: string;
  generation: number;
  rank?: number;
  hypothesis: LabHypothesis;
  config: LabConfig;
  changes: (keyof LabConfig)[];
  reason: LabReason;
  traces: LabTrace[];
  issues: Record<string, TrialIssue[]>;
  reserved: number;
  metrics?: LabMetrics;
}
export interface LabRun {
  id: string;
  createdAt: number;
  manifest: {
    version: string; seed: number; source: string; revision: number; snapshot: string;
    dataset: string; scorer: string; model: string; size: number; repeats: number;
    limits: { toolCalls: number; modelCalls: number; searchIterations: number; average: number; p95: number };
  };
  state: 'paused' | 'failed' | 'complete';
  revision: number;
  attempts: { candidate: string; index: number; units: number; cause: 'interrupted' | 'runtime' }[];
  candidates: LabCandidate[];
  sealed: true;
  eligible: false;
}
export type LabInput = { combinations?: boolean } & (
  | { action: 'start'; methodId?: string; seed: number }
  | { action: 'load'; methodId?: string; id?: string }
  | { action: 'advance' | 'retry'; methodId?: string; id: string; revision: number });
export interface LabView {
  questions: Record<string, string>;
  run: LabRun | null;
  history: { id: string; createdAt: number; seed: number }[];
  source: MethodRecipe;
  manifest: LabRun['manifest'];
}
