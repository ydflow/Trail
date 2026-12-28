import { expect, it } from 'bun:test';
import { createFullRegistry } from '../../../packages/shared/src/capabilities/index.ts';
import { skillCapabilityMap } from '../../../packages/skill-hub/src/capability-map.ts';
import { lossReview, readback, reviewConsent, type Proposal } from './account.ts';
import { invocationError } from './cli.ts';

it('keeps actual account capabilities read-only and does not represent optional recurring orders as executable', () => {
  const registry = createFullRegistry();
  const portfolio = skillCapabilityMap['longbridge-portfolio']!;
  expect(portfolio.optional).toContain('portfolio.dca');
  expect(registry.list().map(c => c.id)).not.toContain('portfolio.dca');
  expect(registry.list().filter(c => c.id.startsWith('portfolio.')).map(c => c.id).sort())
    .toEqual([...portfolio.required].sort());
  for (const id of portfolio.required) {
    expect(registry.get(id)).toMatchObject({ riskLevel: 'read', auth: 'account' });
  }
});

const plan = { action: 'create', symbol: '700.HK', currency: 'HKD', amount: '200.00',
  frequency: 'monthly', day: 12, start: '2026-01-12', end: 'open-ended' } as const;

it('reads back each scheduled term separately, rejecting missing dates, amounts, weekdays and ambiguous currency', () => {
  expect(readback(plan).split('\n')).toEqual(['Recurring real-money plan', 'create', '700.HK', '200.00 HKD',
    'monthly 12', '2026-01-12', 'open-ended', 'Scheduled purchases use real funds.']);
  for (const key of ['symbol', 'currency', 'amount', 'frequency', 'day', 'start', 'end']) {
    expect(() => readback({ ...plan, [key]: undefined })).toThrow();
  }
  for (const change of [{ amount: '0' }, { amount: '-100' }, { currency: '$' }, { start: '2026-02-29' },
    { end: '2026-01-11' }, { day: 29 }, { frequency: 'fortnightly' }, { frequency: 'daily' }, { frequency: 'weekly' }]) {
    expect(() => readback({ ...plan, ...change } as Proposal)).toThrow();
  }
  expect(readback({ ...plan, frequency: 'weekly', day: 'mon', end: '2026-11-30' })).toContain('weekly mon');
  expect(invocationError('longbridge dca create 700.HK --amount 200 --frequency daily --start 2026-01-12')).toBeTruthy();
});

it('checks confirmation against the exact preview on a separate turn for each hypothetical change', () => {
  const plans: Proposal[] = [plan, { ...plan, action: 'update', id: 'test' }, { action: 'pause', id: 'test' },
    { action: 'resume', id: 'test' }, { action: 'stop', id: 'test' }, { action: 'set-reminder', hours: 3 }];
  for (const change of plans) {
    const preview = { turn: 3, text: readback(change) };
    expect(reviewConsent(preview, { turn: 3, text: '确认' }, change)).toBe(false);
    expect(reviewConsent(preview, { turn: 5, text: '确认' }, change)).toBe(false);
    for (const text of ['确认', '確認', 'Yes', 'confirm']) expect(reviewConsent(preview, { turn: 4, text }, change)).toBe(true);
    for (const text of ['嗯', 'ok', '好', 'do not confirm', '不确认', '等一下，确认金额']) {
      expect(reviewConsent(preview, { turn: 4, text }, change)).toBe(false);
    }
  }
  expect(reviewConsent({ turn: 1, text: readback(plan) }, { turn: 2, text: '确认' }, { ...plan, amount: '300' })).toBe(false);
});

it('validates Gregorian P&L ranges including leap days and reversed arguments', () => {
  const run = (args: string) => invocationError('longbridge profit-analysis ' + args);
  expect(run('--start 2024-02-29 --end 2024-03-01')).toBeUndefined();
  for (const invalid of ['--end 2025-2-02', '--start 2025-02-29', '--start 2025-01-01 --end 2025-01-01',
    'by-market HK --end 2024-01-01 --start 2024-01-02', 'detail AAPL.US --start 2025-13-01']) {
    expect(run(invalid)).toBeTruthy();
  }
});

const lot = { symbol: 'A.US', averageCost: 280, price: 210, quantity: 100, acquired: '2025-04-01' };

it('reuses Trail unrealized P&L, excludes gains, ranks gross loss illustrations and leaves absent rates unknown', () => {
  const result = lossReview([
    { ...lot, symbol: 'B.US', price: 268, assumedRate: .2 }, { ...lot, assumedRate: .37 },
    { ...lot, price: 300 }, { ...lot, price: 280 }, { ...lot, symbol: 'C.US', acquired: undefined },
  ], '2026-04-01');
  expect(result).toEqual([
    { symbol: 'A.US', pnl: -7000, grossIllustration: 2590, days: 365, review: 'records missing' },
    { symbol: 'B.US', pnl: -1200, grossIllustration: 240, days: 365, review: 'records missing' },
    { symbol: 'C.US', pnl: -7000, grossIllustration: undefined, days: undefined, review: 'records missing' },
  ]);
  expect(() => lossReview([{ ...lot, assumedRate: 37 }], '2026-04-01')).toThrow();
});

it('flags both 30-day endpoints, date itself and supplied related instruments without certifying eligibility', () => {
  for (const days of [-31, -30, -1, 0, 1, 30, 31]) {
    const date = new Date(Date.UTC(2026, 3, 1 + days)).toISOString().slice(0, 10);
    for (const item of [{ symbol: 'A.US' }, { symbol: 'B.US', relatedTo: ['A.US'] }]) {
      const result = lossReview([lot], '2026-04-01', [{ ...item, date }]);
      expect(result[0]!.review).toBe(Math.abs(days) <= 30 ? 'potential overlap' : 'no recorded match');
    }
  }
});
