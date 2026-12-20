import type { SearchState, TuningArm } from '@finagent/core';

export const bounds = [[0, .5], [.1, 1], [.22, .55], [.1, .4]];
export const population = 4;
const n = bounds.length;
const scale = bounds.map(([a,b]) => b - a);
const identity = (size: number) => Array.from({ length: size }, (_,i) =>
  Array.from({ length: size }, (_,j): number => Number(i === j)));
export function legal(x: number[]) {
  return x.length === n && bounds.every(([lo,hi],i) => Number.isFinite(x[i]) && x[i] >= lo && x[i] <= hi)
    && x[2] + x[3] <= .88;
}
export function initial(seed: number): SearchState {
  return { mean: [0, 1, .4, .35], sigma: .28, cov: identity(n), pc: Array(n).fill(0), ps: Array(n).fill(0),
    generation: 0, rng: seed };
}

// Jacobi rotations of a small symmetric matrix. The symmetric square root
// (and its inverse) keep successive CSA steps in a common coordinate system.
export function root(cov: number[][]) {
  const size = cov.length;
  const a = cov.map(row => [...row]);
  const b = identity(size);
  if (a.some((row,i) => row.length !== size || row.some((x,j) =>
    !Number.isFinite(x) || Math.abs(x - a[j][i]) > 1e-10))) throw Error('covariance');
  for (let sweep = 0; sweep < 32; ++sweep) {
    let converged = true;
    for (let p = 0; p < size; ++p) for (let q = p+1; q < size; ++q) {
      if (Math.abs(a[p][q]) < 1e-14) continue;
      converged = false;
      const angle = Math.atan2(2*a[p][q], a[q][q] - a[p][p]) / 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      for (const row of [...a, ...b]) {
        [row[p], row[q]] = [c*row[p] - s*row[q], s*row[p] + c*row[q]];
      }
      for (let k = 0; k < size; ++k) {
        [a[p][k], a[q][k]] = [c*a[p][k] - s*a[q][k], s*a[p][k] + c*a[q][k]];
      }
    }
    if (converged) break;
    if (sweep === 31) throw Error('decomposition');
  }
  const d = a.map((row,i) => Math.sqrt(row[i]));
  if (d.some(x => !Number.isFinite(x) || x <= 0)) throw Error('covariance');
  return (x: number[], inverse = false) => {
    const z = d.map((v,j) => b.reduce((s,row,i) => s + row[j]*x[i], 0) * (inverse ? 1/v : v));
    return b.map(row => row.reduce((s,v,i) => s + v*z[i], 0));
  };
}

export function ask(state: SearchState, arm: TuningArm) {
  const { mean, sigma, cov } = state;
  let rng = state.rng;
  if (!legal(mean) || !Number.isFinite(sigma) || sigma <= 0) throw Error('bounds');
  const random = () => ((rng = (Math.imul(1664525, rng) + 1013904223) >>> 0) + .5) / 4294967296;
  const normal = () => Math.sqrt(-2*Math.log(random())) * Math.cos(2*Math.PI*random());
  const transform = root(cov);
  const points: number[][] = [];
  for (let i = 0; i < 2048 && points.length < population; ++i) {
    const x = arm === 'fixed' ? [...mean] : arm === 'random' ? bounds.map(([lo],j) => lo + scale[j]*random())
      : transform(mean.map(normal)).map((v,j) => mean[j] + scale[j]*sigma*v);
    if (legal(x)) points.push(x);
  }
  if (points.length !== population) throw Error('sampling');
  return { points, rng };
}

// Positive recombination weights, rank-one + rank-mu covariance and cumulative
// step size adaptation. Hansen, The CMA Evolution Strategy: A Tutorial, §3–4.
export function tell(state: SearchState, arm: TuningArm, batch: ReturnType<typeof ask>, loss: number[]): SearchState {
  const { points, rng } = batch;
  if (points.length !== population || !points.every(legal) || loss.length !== population ||
      !loss.every(Number.isFinite)) throw Error('observations');
  const generation = state.generation + 1;
  if (arm === 'fixed' || arm === 'random') return { ...state, generation, rng };
  const { mean, cov, sigma } = state;
  const mu = Math.floor(population / 2);
  const ranked = points.map((x,i) => ({ x, loss: loss[i] })).sort((a,b) => a.loss - b.loss).slice(0,mu);
  const raw = ranked.map((_,i) => Math.log((mu+.5)/(i+1)));
  const weights = raw.map(v => v/raw.reduce((s,x) => s+x, 0));
  const eff = 1 / weights.reduce((s,x) => s + x*x, 0);
  const cc = (4+eff/n)/(n+4+2*eff/n), cs = (eff+2)/(n+eff+5);
  const c1 = 2/((n+1.3)**2+eff);
  const cmu = Math.min(1-c1, 2*(eff-2+1/eff)/((n+2)**2+eff));
  const damp = 1 + 2*Math.max(0, Math.sqrt((eff-1)/(n+1))-1) + cs;
  const chi = Math.sqrt(n)*(1 - 1/(4*n) + 1/(21*n*n));
  const steps = ranked.map(({x}) => x.map((v,j) => (v-mean[j])/(scale[j]*sigma)));
  const weighted = (f: (v: number[]) => number) => steps.reduce((s,v,i) => s + weights[i]*f(v), 0);
  const step = mean.map((_,i) => weighted(v => v[i]));
  const whitened = root(cov)(step, true);
  const ps = state.ps.map((v,i) => (1-cs)*v + Math.sqrt(cs*(2-cs)*eff)*whitened[i]);
  const length = Math.hypot(...ps);
  const h = Number(length / Math.sqrt(1-(1-cs)**(2*generation)) < (1.4+2/(n+1))*chi);
  const pc = state.pc.map((v,i) => (1-cc)*v + h*Math.sqrt(cc*(2-cc)*eff)*step[i]);
  const next = cov.map((row,i) => row.map((v,j) => arm === 'diagonal' && i !== j ? 0 :
    (1-c1-cmu + c1*(1-h)*cc*(2-cc))*v + c1*pc[i]*pc[j] + cmu*weighted(y => y[i]*y[j])));
  root(next);
  return { rng, generation, ps, pc, cov: next, sigma: sigma*Math.exp(cs/damp*(length/chi-1)),
    mean: mean.map((v,i) => v + sigma*scale[i]*step[i]) };
}
