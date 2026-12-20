export type DrillSet = 'development' | 'regression';
export type TrialArm = 'off' | 'current' | 'candidate';
export type TrialInput = { action: 'run' | 'latest'; set: DrillSet; methodId: string };
export type TrialVerdict = 'changed' | 'unknown' | 'value' | 'causal';
export type TrialRisk = 'company' | 'future' | 'abstain' | 'scorer' | 'strategy' | 'runtime' | 'snapshot' | 'budget';
export type TrialIssue = 'citation' | 'decision' | 'miss' | 'block' | 'unsupported' | 'unstable';
export interface TrialAnswer {
  runId: string;
  symbol: string;
  answer: string;
  verdict: TrialVerdict;
  citation?: { segment: string; quote: string; published: string; documentId: string };
  plan: string;
  model: string;
  snapshot: string;
  scorer: string;
  strategy: string;
  method?: string;
  calls: string[];
  targets: string[];
  ranks: number;
  latencyMs: number;
  cost: number;
}
export interface TrialObservation {
  arm: TrialArm;
  requested: string;
  runs: TrialAnswer[];
  risks: TrialRisk[];
  issues: TrialIssue[];
}
export interface TrialCase {
  id: string;
  symbol: string;
  cutoff: string;
  event: string;
  template: string;
  question: string;
  required: boolean;
  anchor: boolean;
  expected: TrialVerdict;
  evidence?: string;
  observations: TrialObservation[];
}
export interface TrialMetrics {
  arm: TrialArm;
  valid: number;
  invalid: number;
  recalled: number;
  required: number;
  retained: number;
  anchors: number;
  correct: number;
  cited: number;
  citations: number;
  missed: number;
  blocked: number;
  supported: number;
  unsupported: number;
  stable: number;
  p95: number | null;
  cost: number;
}
export interface MethodReplay {
  id: string;
  set: DrillSet;
  version: number;
  at: number;
  config: {
    dataset: string; snapshot: string; scorer: string; model: string; candidate: string; baseline: string;
    budget: { toolCalls: number; modelCalls: number; searchIterations: number }; repetitions: number;
  };
  cases: TrialCase[];
  metrics: TrialMetrics[];
  errors: Partial<Record<TrialRisk, number>>;
  checks: Record<'complete' | 'gain' | 'keep' | 'accuracy' | 'safety' | 'expense' | 'repeat', boolean>;
  sealed: true;
  eligible: false;
}
