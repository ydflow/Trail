import { covariance } from './portfolio.ts';
import { mean } from '../../../skills/series.ts';

const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const dot = (a: number[], b: number[]) => total(a.map((x, i) => x * b[i]!));
const normalize = (xs: number[]) => {
  const s = total(xs);
  if (!(s > 0 && Number.isFinite(s))) return;
  return xs.map(x => x / s);
};

// Solve a positive-definite covariance system without inverting it. Singular inputs have no unique solution.
function solve(matrix: number[][], rhs: number[]) {
  const lower: number[][] = matrix.map(() => []);
  const y: number[] = [], x: number[] = [];
  const scale = Math.max(...matrix.map((row, i) => row[i]!));
  for (const [i, row] of matrix.entries()) {
    for (let j = 0; j <= i; j++) {
      let residual = row[j]!;
      for (let k = 0; k < j; k++) residual -= lower[i]![k]! * lower[j]![k]!;
      if (i === j && residual <= scale * 1e-12) return;
      lower[i]![j] = i === j ? Math.sqrt(residual) : residual / lower[j]![j]!;
    }
    y.push((rhs[i]! - dot(y, lower[i]!)) / lower[i]![i]!);
  }
  for (let i = matrix.length - 1; i >= 0; i--) {
    let residual = y[i]!;
    for (let j = i + 1; j < matrix.length; j++) residual -= lower[j]![i]! * x[j]!;
    x[i] = residual / lower[i]![i]!;
  }
  return x;
}

export function allocation(data: number[][], rf: number) {
  if (!data.length || !Number.isFinite(rf) || data.some(row => row.length !== data[0]!.length || row.length < 60)) return;
  const rows = data.map(r => r.slice(-252));
  const expected = rows.map(r => mean(r) * 252);
  const matrix = rows.map(x => rows.map(y => covariance(x, y) * 252));
  const inverseVol = normalize(matrix.map((r, i) => 1 / Math.sqrt(r[i]!)));
  const unit = solve(matrix, rows.map(() => 1));
  const excess = solve(matrix, expected.map(r => r - rf));
  const minimum = unit && normalize(unit), tangency = excess && normalize(excess);
  return { observations: rows[0]!.length, expected, matrix, inverseVol, minimum, tangency };
}

type Point = { expected: number; volatility: number };

// Distances use annualized fractions on both axes. The input is a finite set of feasible frontier points.
export function efficiencyGap(current: Point, feasible: Point[]) {
  const valid = (p: Point) => Number.isFinite(p.expected) && p.volatility >= 0 && Number.isFinite(p.volatility);
  if (!valid(current) || !feasible.length || !feasible.every(valid)) return;
  return Math.min(...feasible.map(p => Math.hypot(p.expected - current.expected, p.volatility - current.volatility)));
}

export function twoAssetFrontier(data: number[][], steps = 100) {
  if (data.length !== 2 || !Number.isInteger(steps) || steps < 1 || steps > 10000) return [];
  const m = allocation(data, 0);
  if (!m) return [];
  const grid = Array.from({ length: steps + 1 }, (_, i) => {
    const weights = [i / steps, 1 - i / steps];
    const variance = dot(weights, m.matrix.map(row => dot(row, weights)));
    return { weights, expected: dot(weights, m.expected), volatility: Math.sqrt(Math.max(0, variance)) };
  }).sort((a, b) => a.volatility - b.volatility || b.expected - a.expected);
  let best = -Infinity;
  return grid.filter(p => {
    if (p.expected <= best) return false;
    best = p.expected;
    return true;
  });
}
