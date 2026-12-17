import type { MethodRecipe } from './learning.ts';
import type { TrialAnswer, TrialIssue } from './method-replay.ts';

/** Closed, offline search space. A version's exceptions stay fixed during a run. */
export interface LabConfig {
  trigger: MethodRecipe['trigger'] | 'auto';
  target: MethodRecipe['target'] | 'auto';
}
export type LabReason = 'duplicate' | 'invalid' | 'complexity' | 'leak' | 'inactive' | 'budget' |
  'unstable' | 'regression' | 'flat' | 'dominated' | 'baseline' | 'selected' | 'pending';
export type LabHypothesis = 'control' | 'source' | 'coverage' | 'simplify' | 'explore';
export interface LabTrace extends TrialAnswer {
  id: string;
  steps: { lane: string; called: boolean; state: string; candidates: string; scores?: number[] }[];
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
export type LabInput =
  | { action: 'start'; methodId?: string; seed: number }
  | { action: 'load'; methodId?: string; id?: string }
  | { action: 'advance' | 'retry'; methodId?: string; id: string; revision: number };
export interface LabView {
  run: LabRun | null;
  history: { id: string; createdAt: number; seed: number }[];
  source: MethodRecipe;
  manifest: LabRun['manifest'];
}
