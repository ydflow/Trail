import { expect, test } from 'bun:test';
import { ask, initial, legal, root, tell } from './cma.ts';

test('bounded allocation and symmetric whitening', () => {
  expect(legal([0, 1, .4, .35])).toBe(true);
  for (const x of [[NaN, .2, .3, .2], [0, Infinity, .3, .2], [0, 2, .3, .3], [0, 1, .55, .4], [0], [0, 1, -.1, .1]]) {
    expect(legal(x)).toBe(false);
  }
  const transform = root([[2, 1], [1, 2]]);
  const y = transform([1, 0]);
  expect(y[0]).toBeCloseTo((Math.sqrt(3)+1)/2, 10);
  expect(transform(y, true)[1]).toBeCloseTo(0, 10);
  expect(() => root([[1,2],[2,1]])).toThrow();
});

test('seeded CMA adapts rank-one and rank-mu paths and resumes exactly', () => {
  const cost = ([a,b,c,d]: number[]) => (a + b - .64)**2 + (c - .3)**2 + (d - .23)**2;
  for (const arm of ['full', 'diagonal'] as const) {
    let state = initial(17);
    const start = cost(state.mean);
    for (let i = 0; i < 30; ++i) {
      const batch = ask(state, arm);
      expect(ask(JSON.parse(JSON.stringify(state)), arm)).toEqual(batch);
      expect(batch.points.every(legal)).toBe(true);
      state = tell(state, arm, batch, batch.points.map(cost));
    }
    expect(cost(state.mean)).toBeLessThan(start * .03);
    expect(state.sigma).toBeLessThan(initial(17).sigma);
    expect(state.cov[1][0] === 0).toBe(arm === 'diagonal');
    expect(state.cov[1][0]).toBeCloseTo(state.cov[0][1], 12);
    expect(() => tell(state, arm, ask(state, arm), [1,2,3,NaN])).toThrow();
  }
});
