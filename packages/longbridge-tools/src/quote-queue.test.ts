import { expect, it, mock } from 'bun:test';
import { QuoteQueue } from './quote-queue.ts';
import { parseQuoteResponse } from './parser.ts';

const called: string[] = [];
let unblock: () => void;
const blocked = new Promise<void>(resolve => { unblock = resolve; });
mock.module('execa', () => ({
  execa: async (_: string, args: string[]) => {
    called.push(args.join(' '));
    if (args[0] !== '--version') await blocked;
    return { stdout: args[1] ?? '' };
  },
}));
const { executeLongBridge } = await import('./executor.ts');

it('keeps the regular price distinct from nested pre-market, post-market and overnight quotes', () => {
  const sample = {
    symbol: 'TSLA.US', last_done: '220', prev_close: '200',
    pre_market_quote: { last_done: '205' }, post_market_quote: { last_done: '218' },
    overnight_quote: { last_done: '214' },
  };
  expect(parseQuoteResponse(JSON.stringify([sample]))).toMatchObject({ lastPrice: 220, changePercent: 10 });
  expect(parseQuoteResponse(JSON.stringify({ ...sample, last: 207, last_price: 209 }))).toMatchObject({ lastPrice: 209 });
  expect(() => parseQuoteResponse(JSON.stringify({ ...sample, last_done: null }))).toThrow();
});

it('bounds concurrent quote launches across commands, releases slots and never starts expired work', async () => {
  const names = ['quote', 'depth', 'kline', 'intraday', 'trades'];
  const first = names.map(name => executeLongBridge([name, '700.HK']));
  const args = ['quote', 'AAPL.US'];
  const queued = executeLongBridge(args);
  args[1] = 'changed';
  const timedOut = executeLongBridge(['quote', 'expired'], { timeout: 30 }).catch(error => error.code);
  try {
    await executeLongBridge(['--version']);
    expect(called).toEqual([...names.map(name => name + ' 700.HK'), '--version']);
    expect(await timedOut).toBe('LONGBRIDGE_TIMEOUT');
  } finally {
    unblock();
    await Promise.all(first);
  }
  expect(await queued).toBe('AAPL.US');
  expect(called).not.toContain('quote expired');
});

it('rejects pre-cancelled and rate-limited reads without consuming a launch', async () => {
  const queue = new QuoteQueue();
  let started = 0;
  const run = (signal?: AbortSignal) => queue.run('quote', 5000, async () => String(++started), signal);
  await expect(run(AbortSignal.abort())).rejects.toMatchObject({ code: 'LONGBRIDGE_ABORTED' });
  await Promise.all(Array.from({ length: 10 }, () => run()));
  const controller = new AbortController();
  const queued = run(controller.signal);
  controller.abort();
  await expect(queued).rejects.toMatchObject({ code: 'LONGBRIDGE_ABORTED' });
  expect(started).toBe(10);
});

it('paces a burst across a rolling second in FIFO order, including failed launches and mixed verbs', async () => {
  let now = 0;
  const queue = new QuoteQueue(() => now = performance.now());
  const started: number[] = [];
  const order: number[] = [];
  const jobs = Array.from({ length: 20 }, (_, i) =>
    queue.run(i % 2 ? 'quote' : 'kline', 5000, async () => {
      started.push(now);
      order.push(i);
      if (i % 3 === 0) throw new Error('upstream');
      return String(i);
    }));
  const outcomes = await Promise.allSettled(jobs);
  expect(outcomes.filter(s => s.status === 'rejected')).toHaveLength(7);
  expect(order).toEqual(Array.from({ length: 20 }, (_, i) => i));
  for (let i = 10; i < started.length; i++) expect(started[i]!).toBeGreaterThanOrEqual(started[i - 10]! + 1000);
});

it('does not queue account, setup or calendar commands behind quote data', async () => {
  const gate = new QuoteQueue();
  let done!: () => void;
  const wait = new Promise<void>(resolve => { done = resolve; });
  const occupied = Array.from({ length: 5 }, () => gate.run('depth', 1000, async () => { await wait; return ''; }));
  try {
    for (const verb of ['assets', 'positions', 'auth', 'finance-calendar', '--version']) {
      expect(await gate.run(verb, 30, async () => verb)).toBe(verb);
    }
  } finally {
    done();
    await Promise.all(occupied);
  }
});

it('uses the full budget immediately and deducts only the time spent waiting for a slot', async () => {
  let now = 1234.25;
  const queue = new QuoteQueue(() => now++);
  const budgets: number[] = [];
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const busy = Array.from({ length: 5 }, () => queue.run('depth', 5000, async budget => {
    budgets.push(budget);
    await pending;
    return '';
  }));
  const queuedAt = now;
  const queued = queue.run('quote', 5000, async budget => {
    budgets.push(budget);
    return '';
  });
  now = queuedAt + 500.5;
  release();
  await Promise.all([...busy, queued]);
  expect(budgets).toEqual([5000, 5000, 5000, 5000, 5000, 4500]);
});
