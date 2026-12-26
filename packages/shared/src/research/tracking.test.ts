import { test, expect, afterEach } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FilingSegment, JudgmentGraph, TrackingSpec } from '@finagent/core';
import { JsonFileStore } from '../storage/json-file-store.ts';
import type { FilingSource } from '../filings/facts.ts';
import { matches } from './disclosures.ts';
import { TrackingService, trial, parseCondition } from './tracking.ts';

const symbol = '600519.SH';
const start = Date.parse('2026-12-11T14:00:00+08:00');
const day = 86400000;
const paths: string[] = [];
afterEach(async () => { for (const path of paths.splice(0)) await rm(path, { recursive: true }); });
const spec: TrackingSpec = { reportId: 'A', key: 'demand', field: 'balance', direction: 'down', threshold: 10,
  days: 90, scope: 'local', cadence: 'arrival', desktop: false };
function source(id: string, period: string, value: string, text = ''): FilingSource {
  const cell = (text: string, row?: number, column?: number) => ({
    id: [row, column, text.length].join('-'), text, kind: row ? 'cell' : 'paragraph', page: 1, column, row, unit: '元',
  }) as FilingSegment;
  return { version: id, document: { id, symbol, period, published: period, source: 'local', access: 'local-only',
    hash: id, importedAt: start, name: 'local', warnings: [], segmentCount: 4, pageCount: 1, bytes: 1 },
    segments: text ? [cell(text)] : [cell('单位：元 币种：人民币'), cell('期末余额',1,2), cell('合同负债',2,1), cell(value,2,2)] };
}
async function setup() {
  const path = await mkdtemp(join(tmpdir(), 'trail-watch-'));
  paths.push(path);
  let now = start, error = false, revoked = false;
  const files = [source('first','2026-03-31','3000000000')];
  const graph: JudgmentGraph = { reportId: 'A', symbol, generatedAt: start, strategy: 'v1', blocked: false,
    rows: [{ key: 'demand', topic: 'demand', state: 'open', text: '', title: '', links: [] },
      { key: 'terms', topic: 'terms', state: 'open', text: '', title: '', links: [] }] };
  const notifications: string[] = [];
  const service = () => new TrackingService(new JsonFileStore(path), {
    now: () => now,
    graph: async id => id === 'A' ? { ...graph, blocked: revoked } : undefined,
    sources: async () => { if (error) throw Error('offline'); return files; },
    notify: async event => { notifications.push(event.id); return false; },
  });
  const call = (input: unknown) => service().command(input);
  const tick = () => call({ action: 'scan' });
  const activate = (patch: Partial<TrackingSpec> = {}) => call({ action: 'activate', spec: { ...spec, ...patch } });
  return { call, tick, files, service, notifications, path, activate, clock: (ms: number) => now = start + ms,
    fail: (v: boolean) => error = v, deny: () => revoked = true };
}
test('condition editing and isolated trial use a change, a duplicate and an unrelated disclosure', async () => {
  const { call, path } = await setup();
  expect(parseCondition('合同负债下降超过 20%，每周五提醒')).toMatchObject({ field: 'balance', direction: 'down', threshold: 20, cadence: 'week' });
  expect(parseCondition('经销商预付比例有变化时提醒')).toMatchObject({ field: 'advance' });
  expect(parseCondition('股价涨了')).toBeUndefined();
  expect(trial(spec).map(t => t.result)).toEqual(['hit','duplicate','unrelated']);
  await call({ action: 'trial', spec });
  await expect(readFile(join(path,'tracking.json'))).rejects.toThrow();
  await expect(call({ action: 'activate', spec: { ...spec, key: 'unknown' } })).rejects.toThrow();
  await expect(call({ action: 'activate', spec: { ...spec, path: 'file' } })).rejects.toThrow();
});

test('an English condition takes a direction only from a whole direction word', () => {
  const direction = (query: string) => parseCondition(query)?.direction;
  for (const query of ['Update me when contract liabilities change by 10%', 'Alert me when contract liabilities change by 10%',
    'Set up an alert when contract liabilities change by 10%', 'Keep me up to date when contract liabilities change by 10%',
    'Surprise me: download the report when contract liabilities change by 10%',
    ...['Setting up an alert', 'Sign me up', 'Signed up: tell me', 'Follow up', 'Follow-up', 'Give me a heads-up', 'Keep me up-to-date']
      .map(words => `${words} when contract liabilities change by 10%`)]) {
    const parsed = parseCondition(query)!;
    expect(parsed).toMatchObject({ field: 'balance', direction: 'changed', threshold: 10 });
    expect(trial({ ...spec, ...parsed })[0]?.result).toBe('hit');
    expect(matches({ ...spec, ...parsed }, 3000000000n, 3300000000n)).toBe(true);
  }
  for (const words of ['go up', 'are up', 'move upward', 'rise', 'rises', 'rising', 'rose', 'increase', 'increases', 'have increased',
    'have risen', 'uptick', 'upturn', 'uptrend', 'upswing'])
    expect([words, direction(`Update me when contract liabilities ${words} by 10%`)]).toEqual([words, 'up']);
  for (const words of ['go down', 'are down', 'move downwards', 'fall', 'falls', 'fell', 'have fallen', 'falling', 'decrease', 'decreases',
    'downtick', 'downturn', 'downtrend'])
    expect([words, direction(`Update me when contract liabilities ${words} by 10%`)]).toEqual([words, 'down']);
  for (const word of ['up', 'UP', 'rise', 'rises', 'increase']) expect([word, direction(`合同负债${word}10%`)]).toEqual([word, 'up']);
  for (const word of ['down', 'fall', 'falls', 'decrease']) expect([word, direction(`合同负债${word}10%`)]).toEqual([word, 'down']);
  expect(direction('合同负债上升超过10%')).toBe('up');
  expect(direction('合同负债下降超过10%')).toBe('down');
});

test('a condition keeps its threshold apart from the days to watch', () => {
  for (const query of ['未来90天，合同负债下降至少10%时提醒我', '合同负债下降至少10%时提醒我，未来90天观察', '合同负债90天内下降10%时提醒我',
    'Within 90 days, notify me if contract liabilities decrease by 10%', 'Notify me if contract liabilities decrease by 10% within the next 90 days',
    'Watch for 90 days: contract liabilities down 10 percent']) {
    const parsed = parseCondition(query)!;
    expect([query, parsed]).toEqual([query, { field: 'balance', direction: 'down', threshold: 10, days: 90, cadence: 'arrival' }]);
    // 30 → 20 is a fall of a third: 10% is met, 90% was not.
    expect(trial({ ...spec, ...parsed })[0]).toEqual({ from: 30, to: 20, result: 'hit' });
  }
  expect(parseCondition('未来60天，付款期限缩短15天时提醒')).toMatchObject({ field: 'deadline', direction: 'down', threshold: 15, days: 60 });
  expect(parseCondition('Payment period shortened by 15 days, watch for 60 days')).toMatchObject({ field: 'deadline', threshold: 15, days: 60 });
  expect(parseCondition('未来30天，经销商结算方式变化时提醒')).toMatchObject({ field: 'method', threshold: 0, days: 30 });
});

test('a condition without a watch window leaves the days alone', () => {
  for (const [query, threshold] of [['付款期限缩短15天', 15], ['合同负债下降10%', 10], ['合同负债下降时提醒', 0], ['合同负债增加1,000%', 1000],
    ['经销商预付比例下降5个百分点', 5]] as const) {
    const parsed = parseCondition(query)!;
    expect([query, parsed.threshold]).toEqual([query, threshold]);
    expect(parsed).not.toHaveProperty('days');
  }
});

test('numbers that fit no single reading are left for the user to check', () => {
  for (const query of ['合同负债下降10%或20%时提醒', '合同负债下降10-20%时提醒', '合同负债下降15天时提醒', '付款期限缩短10%时提醒',
    '付款期限从60天缩短到45天时提醒', '过去90天合同负债下降10%', '未来30天或未来90天，合同负债下降10%', '未来400天，合同负债下降10%',
    '未来0天，合同负债下降10%', '合同负债下降10001%', '经销商结算方式变化10%时提醒'])
    expect([query, parseCondition(query)]).toEqual([query, undefined]);
});

test.each(['过去90天内合同负债下降10%时提醒我', '近90天内合同负债下降10%', 'Notify me if contract liabilities decrease by 10%, last 90 days from now',
  '未来-5天内合同负债下降10%', '合同负债下降-10%时提醒', '合同负债下降5或10%时提醒',
  'Notify me if contract liabilities decrease by 5 to 10% within 30 days', 'Notify me if contract liabilities decrease between 5 and 10%',
])('a past window, a negative number or a range is not guessed: %s', query => {
  expect(parseCondition(query)).toBeUndefined();
});

test('a decimal without a leading zero keeps its value', () => {
  expect(parseCondition('未来90天，合同负债下降.5%时提醒我')).toMatchObject({ direction: 'down', threshold: 0.5, days: 90 });
});

test('one durable event after concurrent scans, restart, reprint and an unavailable desktop channel', async () => {
  const { activate, service, tick, files, path, notifications } = await setup();
  await activate({ desktop: true });
  files.push(source('next','2026-09-30','2000000000'));
  await Promise.all([service().scan(), service().scan()]);
  files.push(source('copy','2026-09-30','2000000000'), source('news','2026-10-01','','无关消息'));
  const result = await tick();
  expect(result.events).toHaveLength(1);
  expect(result.events[0]).toMatchObject({ key: 'demand', reportId: 'A', previous: { value: '30.00' },
    next: { value: '20.00' }, delivery: 'inbox' });
  expect(notifications).toHaveLength(1);
  expect(await readFile(join(path,'tracking.json'), 'utf8')).not.toContain('2000000000');
  files.splice(0,1);
  expect((await tick()).events[0]?.next).toBeUndefined();
});

test('sleep and unavailable sources preserve the cursor, revocation and expiry close access', async () => {
  const { activate, tick, files, fail, clock, deny } = await setup();
  await activate({ cadence: 'week' });
  files.push(source('next','2026-09-30','2000000000'));
  expect((await tick()).events).toHaveLength(0);
  clock(3*day);
  fail(true);
  expect((await tick()).events).toHaveLength(0);
  fail(false);
  expect((await tick()).events).toHaveLength(1);
  deny();
  expect((await tick()).events[0]?.next).toBeUndefined();
  clock(91*day);
  expect((await tick()).rules[0]?.state).toBe('expired');
});

test('paused releases are skipped on resume, cancellation is terminal', async () => {
  const { activate, tick, call, files } = await setup();
  const { id } = (await activate()).rules[0]!;
  await call({ action: 'pause', id });
  files.push(source('next','2026-06-30','2000000000'));
  expect((await tick()).events).toHaveLength(0);
  await call({ action: 'resume', id });
  expect((await tick()).events).toHaveLength(0);
  await call({ action: 'cancel', id });
  files.push(source('third','2026-09-30','1000000000'));
  expect((await tick()).events).toHaveLength(0);
  await expect(call({ action: 'resume', id })).rejects.toThrow();
});

test('literal terms require completed changes and exclude prospective and unrelated documents', async () => {
  const { activate, tick, files } = await setup();
  await activate({ field: 'advance', key: 'terms', threshold: 0 });
  files.push(source('rumor','2026-06-30','','经销商预付比例拟由40%调整为30%。'));
  expect((await tick()).events).toHaveLength(0);
  files.push(source('term','2026-09-30','','经销商预付比例已由40%调整为30%。'));
  expect((await tick()).events[0]).toMatchObject({ key: 'terms', previous: { value: '40' }, next: { value: '30' } });
});

test('method changes need literal terms, other stocks, manual text and future reports stay out', async () => {
  const { activate, tick, files } = await setup();
  const sentence = '经销商结算方式已由先款后货变更为月结。';
  expect(parseCondition('经销商结算方式变化时提醒')).toMatchObject({ field: 'method' });
  await activate({ key: 'terms', field: 'method', direction: 'changed', threshold: 0 });
  const other = source('other','2026-06-30','',sentence);
  other.document.symbol = '300750.SZ';
  const manual = source('manual','2026-06-30','',sentence);
  manual.segments[0]!.manual = true;
  files.push(other, manual, source('future','2026-12-31','',sentence));
  expect((await tick()).events).toHaveLength(0);
  files.push(source('doc','2026-09-30','',sentence));
  expect((await tick()).events[0]).toMatchObject({ previous: { value: '先款后货' }, next: { value: '月结' } });
});

test('same-day retries, delayed older periods and out-of-scope synced reports cannot replay a change', async () => {
  const { activate, tick, files } = await setup();
  await activate();
  const extra = source('other','2026-09-30','1900000000');
  extra.document.source = 'tushare';
  files.push(extra,source('tiny','2026-06-30','2990000000'));
  expect((await tick()).events).toHaveLength(0);
  files.push(source('delayed','2026-04-30','1500000000'));
  expect((await tick()).events).toHaveLength(0);
});

test('background checks stop reading cancelled rules, even when an earlier event remains in the inbox', async () => {
  const { files, service, activate, tick, call } = await setup();
  const { id } = (await activate()).rules[0]!;
  files.push(source('next','2026-09-30','2000000000'));
  expect((await tick()).events[0]?.next).toBeDefined();
  await call({ action: 'cancel', id });
  expect((await service().scan()).events[0]?.next).toBeUndefined();
  expect((await call({ action: 'list' })).events[0]?.next).toBeDefined();
});
