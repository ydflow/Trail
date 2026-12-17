/** Values in the search model are in physical units except for the two paths,
 * sigma and covariance, which use coordinates scaled by the search bounds. */
export type TuningArm = 'fixed' | 'random' | 'diagonal' | 'full';
export interface SearchState {
  mean: number[]; sigma: number; cov: number[][]; pc: number[]; ps: number[];
  generation: number; rng: number;
}
export interface TuningPoint {
  values: number[]; loss: number; recall: number; retained: number; correct: number; cited: number;
  units: number; digest: string;
}
export interface TuningRound {
  seed: number; arm: TuningArm; before: SearchState; after?: SearchState; samples: TuningPoint[];
}
export type TuneSource = { methodId?: string; experiment: string; combination: 'C00' | 'C04' };
export type TuneInput = TuneSource & (
  | { action: 'start' | 'load' }
  | { action: 'advance'; id: string; revision: number });
export interface TuneRun {
  id: string; parent: string; revision: number; reserved: number; state: 'paused' | 'failed' | 'complete';
  rounds: TuningRound[]; error?: 'interrupted' | 'runtime' | 'budget' | 'invalid';
  comparisons?: { arm: TuningArm; mean: number; sd: number; worst: number; means: number[]; best: number[]; units: number }[];
  decision?: 'keep' | 'review';
}
export interface TuneView {
  run: TuneRun | null; bounds: number[][]; seeds: number[]; total: number; population: number; generations: number;
}
