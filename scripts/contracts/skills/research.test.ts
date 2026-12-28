import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exampleCommands, root } from './cli.ts';
import { parseEpsForecastResponse } from '../../../packages/longbridge-tools/src/parser.ts';
import { formatMoney, formatPercent } from '../../../packages/ui/src/lib/money.ts';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import { consensus, deviationFromEstimate, improving, isMoatStrength, momentum60, netWorth, onChain, plan } from '../../../skills/longbridge-research/scripts/research.ts';

it('recomputes the blind consensus case from frozen forecasts without substituting guidance or the median', () => {
  const data = [['2', '1.99'], ['-1', '-0.91'], ['1', '1.08'], ['1.40', undefined]];
  const rows = parseEpsForecastResponse(JSON.stringify({ items: data.map(([forecast_eps_mean, forecast_eps_median], i) => ({
    forecast_eps_mean, forecast_eps_median, forecast_end_date: Date.UTC(2026, 3 * i + 3, 0) / 1000,
  })) })).map((row, i) => ({ ...row, actual: [2.04, -.8, 1.09][i], guidance: i === 3 ? 1.5 : undefined }));
  const result = consensus(rows, 1.2, 2, [27, 21], 20)!;
  const [q1, q2, q3, q4] = result.history;
  expect(scoreSkillCase('longbridge-research', { ...result, q1Beat: q1?.direction === 'Beat', q2SurprisePct: q2?.pct,
    q3SurprisePct: q3?.pct, q4Assessable: q4 !== undefined }).errors).toEqual({});
  expect(q1!.direction).toBe('In-Line');
  expect(consensus(rows, 1.4, 3, [], 0)).toMatchObject({
    revision: 'FLAT', pead: 'NEUTRAL', indicativeOnly: false, targetGapPct: undefined,
  });
  expect(consensus([], 1, 3, [], 0)).toBeUndefined();
  expect(() => consensus([...rows].reverse(), 1, 2, [], 0)).toThrow();
  const down = rows.map(r => ({ ...r, actual: r.epsMean - .1 }));
  expect(consensus(down, 2, 1, [], 0)?.pead).toBe('NEGATIVE');
  expect(consensus([down[0]!, { ...down[1]!, actual: undefined }, down[2]!], 2, 1, [], 0)?.pead).toBe('NEUTRAL');
});

it('handles negative and zero baselines and separates the exact KPI comparison from the consensus band', () => {
  expect(deviationFromEstimate(-1.1, -1)!.pct).toBeCloseTo(-10);
  expect(deviationFromEstimate(2.04, 2)?.direction).toBe('Beat');
  expect(deviationFromEstimate(2.04001, 2, 2)?.direction).toBe('Beat');
  expect(deviationFromEstimate(1.96, 2, 2)?.direction).toBe('In-Line');
  expect(deviationFromEstimate(1.95999, 2, 2)?.direction).toBe('Miss');
  expect(deviationFromEstimate(3, 0, 2)).toEqual({ delta: 3, pct: undefined, direction: undefined });
  expect(deviationFromEstimate(undefined, 2)).toBeUndefined();
});

it('renders unavailable values distinctly from actual zeros and validates the moat scale independently of judgment', () => {
  for (const value of [undefined, NaN, Infinity]) {
    expect(formatMoney(value, 'CNY')).toBe('—');
    expect(formatPercent(value)).toBe('—');
  }
  expect(formatMoney(0, 'CNY')).not.toBe('—');
  expect(formatPercent(0)).not.toBe('—');
  expect(['Wide', 'Narrow', 'None', 'Unknown', '', null].map(isMoatStrength)).toEqual([true, true, true, false, false, false]);
});

it('compares exactly 60 price intervals and distinguishes revenue acceleration from margin expansion', () => {
  for (const name of ['investment-ideas', 'post-investment', 'stock-research']) {
    const source = readFileSync(join(root, 'longbridge-research/references', name + '.md'), 'utf8');
    const daily = exampleCommands(source).find(line => line.includes('kline ') && line.includes('--period day'));
    expect(daily, name).toMatch(/--count 61\b/);
  }
  const closes = [1000, 10, ...Array(59).fill(8), 12];
  expect(momentum60(closes)).toBeCloseTo(.2);
  expect(momentum60(closes.slice(2))).toBeUndefined();
  expect(momentum60([...closes, 0])).toBeUndefined();
  const result = improving([100, 110, 132], [.2, .18]);
  expect(result.acceleration).toBeCloseTo(.1);
  expect(result.expansion).toBeCloseTo(-.02);
  expect(improving([0, 110, 121], [.2, .21]).acceleration).toBeUndefined();
});

it('uses strict on-chain thresholds and the historical sample, without treating missing history as zero', () => {
  const past = Array.from({ length: 11 }, (_, i) => i);
  expect(onChain(3, 9, past, 1)).toEqual({ mvrv: 'middle', nvtAboveP90: false, spentOutputs: 'flat' });
  expect(onChain(3.01, 9.1, past, 1.01)).toEqual({ mvrv: 'high', nvtAboveP90: true, spentOutputs: 'profit' });
  expect(onChain(.99, 10, [], .99)).toEqual({ mvrv: 'low', nvtAboveP90: undefined, spentOutputs: 'loss' });
  expect(onChain(1, 1, past, 1).mvrv).toBe('middle');
});

it('converts each balance and liability before aggregation, refusing missing or invalid exchange rates', () => {
  const accounts = [{ currency: 'CNY', investment: 120, cash: 20, liability: 100 },
    { currency: 'HKD', investment: 100, cash: 40, liability: 20 }];
  expect(netWorth(accounts, 'CNY', { HKD: .9 })).toBe(148);
  expect(netWorth(accounts, 'CNY', { HKD: 0 })).toBeUndefined();
  expect(netWorth(accounts, 'CNY', {})).toBeUndefined();
});

it('projects end-of-month contributions and solves the first achievable month including flat and negative rates', () => {
  const fund = { target: 300, saved: 100 };
  expect(plan(100, 220, 10, 0, 6, 40, fund)).toEqual({
    savingsRate: .25, retirementGap: 60, educationGap: 200, monthsToGoal: 12, yearsToGoal: 1,
  });
  expect(plan(100, 121, 0, .1, 24, 0, fund)).toMatchObject({ monthsToGoal: 24, savingsRate: undefined });
  expect(plan(100, 90, 0, -.1, 12, 1, fund).yearsToGoal).toBe(0);
  expect(plan(0, 120, 0, .1, 12, 1, fund).yearsToGoal).toBeUndefined();
  expect(plan(100, 1000, 1, -.2, 12, 1, fund).yearsToGoal).toBeUndefined();
  for (const monthlyRate of [-.01, 0, .01]) {
    let balance = 100;
    const annual = (1 + monthlyRate) ** 12 - 1;
    for (let n = 1; n <= 240; n++) {
      balance = balance * (1 + monthlyRate) + 10;
      const result = plan(100, balance - .0001, 10, annual, n, 50, fund);
      expect(result.monthsToGoal).toBe(n);
      expect(result.retirementGap).toBeCloseTo(-.0001, 6);
    }
  }
});
