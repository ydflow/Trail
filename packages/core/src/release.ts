import type { LabConfig } from './evolution.ts';
import type { MethodRecipe } from './learning.ts';
import type { MethodReplay, TrialMetrics } from './method-replay.ts';
import type { ResearchReport } from './research.ts';

export interface ReleaseEvidence {
  dataset: string; snapshot: string; digest: string; id: string;
  metrics: TrialMetrics[]; checks: MethodReplay['checks']; failed: string[]; operations: number;
}
export type RolloutStage = 'blocked' | 'qualified' | 'frozen' | 'checking' | 'verified' | 'submitted' |
  'rejected' | 'active' | 'paused' | 'rolledBack';
export interface ReleaseVersion {
  id: string; version: number; parent: string; createdAt: number; stage: RolloutStage;
  source: 'draft' | 'practice' | 'lab'; sourceId: string; sourceHash: string;
  recipe: MethodRecipe; config: LabConfig; model: string; scorer: string; policy: string;
  dev: ReleaseEvidence; regression?: ReleaseEvidence; holdout?: ReleaseEvidence;
  cohort?: string; freeze?: string; approval?: string; token?: string;
}
export interface RolloutTask {
  id: string; version: number; pin?: string; at: number; sample: number; question: string; symbol: string;
  runId?: string; reportId?: string; digest?: string; state: 'running' | 'paused' | 'complete' | 'failed';
  targets?: string[]; added?: number; confirmed?: boolean; feedback?: 'helpful' | 'revise';
}
export type ReleaseControl = 'freeze' | 'open' | 'submit' | 'pause' | 'resume' | 'rollback';
export type ReleaseInput =
  | { action: 'load' }
  | { action: 'practice'; revision: number }
  | { action: 'evaluate'; revision: number; methodId: string }
  | { action: 'nominate'; revision: number; experiment: string; methodId?: string; combinations: boolean }
  | { action: ReleaseControl; revision: number; id: string }
  | { action: 'approve' | 'reject'; revision: number; id: string; token: string }
  | { action: 'apply'; id: string; pause: boolean; sample: number }
  | { action: 'continue' | 'report'; task: string }
  | { action: 'feedback'; task: string; value: 'helpful' | 'revise' };
export interface ReleaseView {
  revision: number; versions: ReleaseVersion[]; tasks: RolloutTask[];
  events: { action: ReleaseInput['action']; at: number; version: number; task?: string }[];
  report?: ResearchReport;
}
