import { expect, test } from 'bun:test';
import type { DecisionLedger, FilingQuery, KeywordSearch, ResearchReport } from '@finagent/core';
import type { ResearchReportRepository } from './repository.ts';
import { bodyDigest, searchStored } from './verification.ts';
import type { FilingSource } from '../filings/facts.ts';
import { retrieve } from '../retrieval/path.ts';
import { observation } from './disclosures.ts';
import { compareProbes, probeTopics, assessment, describeReview, changedTerm, dealerAmendment } from './probe.ts';

const scope: FilingQuery = { symbol: '600519.SH', documentIds: ['a'], query: '合同负债下降能证明需求走弱和付款条件变更吗' };
const file = { document: { id: 'a', hash: 'a', symbol: scope.symbol, access: 'local-only',
  published: '2026-04-01', period: '2025-12-31' }, version: 'one', segments: [
  { id: 's1', kind: 'paragraph', page: 1, text: '合同负债中包含经销商预收货款' },
  { id: 's2', kind: 'paragraph', page: 2, text: '单位：元 币种：人民币' },
  { id: 's3', kind: 'cell', page: 2, table: 1, row: 1, column: 2, text: '2025 年度' },
  { id: 's4', kind: 'cell', page: 2, table: 1, row: 2, column: 1, text: '销售商品、提供劳务收到的现金' },
  { id: 's5', kind: 'cell', page: 2, table: 1, row: 2, column: 2, text: '435,000.00', unit: '元' },
] } as FilingSource;
const judge = async (_q: string, lines: string[]) => lines.map(() => .7);

test('replays saved scores only for the original question and still-authorized snapshot', async () => {
  const { ledger, base } = await start();
  const reportId = 'stored';
  const input = { reportId, query: scope.query };
  const saved = {
    id: reportId, symbol: scope.symbol, generatedAt: Date.now(),
    plan: { request: { symbol: scope.symbol, allowedSources: ['company'], question: input.query,
      filingRefs: [{ documentId: 'a', segmentId: 's1' }], options: { decision: 'single' } } },
    retrieval: { decisions: ledger },
    verification: { version: 1, runId: 'run', sources: [{ documentId: 'a', version: file.version }] },
  } as unknown as ResearchReport;
  saved.verification!.body = bodyDigest(saved);
  const checkpoint = structuredClone(saved);
  const repository = {
    getReport: async (id: string) => id === reportId ? saved : undefined,
    getCheckpoint: async (id: string) => id === 'run' ? { report: checkpoint } : undefined,
  } as unknown as ResearchReportRepository;
  const read = async () => [file];
  const replay = await searchStored(repository, read, input);
  expect(replay.path?.method).toBe('single');
  expect(replay.path).toEqual(base.path);
  expect(replay.hits).toEqual(base.hits);
  expect(saved).toEqual(checkpoint);
  const changed = await searchStored(repository, read, { ...input, query: '预收货款' });
  expect(changed.path).toBeUndefined();
  expect(changed.hits.length).toBeGreaterThan(0);
  const earlier = await searchStored(repository, read, { ...input, cutoffMs: Date.parse('2026-03-31') });
  expect(earlier.path).toBeUndefined();
  expect(earlier.hits).toEqual([]);
  const replacement = await searchStored(repository, async () => [{ ...file, version: 'replaced' }], input);
  expect(replacement.hits).toEqual([]);
  let reads = 0;
  await expect(searchStored(repository, async () => ++reads === 1 ? [file] : [], input))
    .rejects.toMatchObject({ code: 'REPORT_BLOCKED' });
  expect(reads).toBe(2);
  checkpoint.retrieval!.decisions!.steps.length = 0;
  await expect(searchStored(repository, read, input)).rejects.toMatchObject({ code: 'REPORT_BLOCKED' });
});

async function start() {
  const ledger: DecisionLedger = { steps: [] };
  const base = await retrieve({ ...scope, decision: 'single' }, [file], { decide: judge, ledger });
  return { ledger, base };
}
function compare(base: KeywordSearch, ledger: DecisionLedger, decide = judge, limit = 3) {
  return compareProbes(scope, [file], base, [], { ledger, decide, limit });
}

test('the authorized second probe changes real retrieval, keeping the same budget and scope', async () => {
  const { ledger, base } = await start();
  const probe = await compareProbes(scope, [file], base, [], { ledger, decide: judge, limit: 3, target: 'revenue' });
  expect(probe.branches.map(b => b.target)).toEqual(['receipts', 'revenue']);
  expect(ledger.steps).toHaveLength(3);
  expect(probe.branches[1].hits).toEqual([]);
});

test('pure lookup stays on the first pass, one spare call is not split unfairly', async () => {
  expect(probeTopics('合同负债期末数是多少')).toEqual([]);
  const { ledger, base } = await start();
  expect((await compare(base, ledger, judge, 2)).stop).toBe('budget');
  expect(ledger.steps).toHaveLength(1);
});

test('only new, rechecked numeric facts survive, never promote a causal explanation or a duplicate', async () => {
  const { ledger, base } = await start();
  const probe = await compare(base, ledger);
  expect(probe.branches.map(b => b.accepted.length)).toEqual([1, 0]);
  expect(probe.branches[1].duplicates).toBe(1);
  const result = assessment(probe);
  expect(JSON.stringify(result)).not.toMatch(/600519|435|经销商|s5|2025/);
  expect(result.open).toEqual(['demand', 'terms']);
  expect(describeReview(result, 'zh-CN')).toContain('待查');
  const revised = assessment(probe, ['terms']);
  expect(revised.open).toEqual(['demand']);
  expect(describeReview(revised, 'zh-CN')).not.toContain('付款条件');
  expect(assessment(probe, [], true).added).toBe(0);
  const again = await compareProbes(scope, [file], base, [{ documentId: 'a', segmentId: 's5' }],
    { ledger, decide: async () => { throw Error('must not run'); }, limit: 3 });
  expect(again.branches[0].accepted).toEqual([]);
  expect(ledger.steps).toHaveLength(3);
});

test('failed A cannot pollute B or be silently retried on restart', async () => {
  const { ledger, base } = await start();
  const inputs: string[] = [];
  const probe = await compare(base, ledger, async (q, lines) => {
    inputs.push(q);
    if (inputs.length === 1) throw Error('private failure');
    return judge(q, lines);
  });
  expect(inputs).toHaveLength(2);
  expect(inputs[1]).not.toContain('销售收现');
  expect(probe.branches.map(b => b.state)).toEqual(['failed', 'judged']);
  expect(probe.branches.flatMap(b => b.accepted)).toEqual([]);
  ledger.steps[1].state = 'pending';
  ledger.steps.pop();
  let count = 0;
  const restored = await compare(base, ledger, async (q, lines) => { count++; return judge(q, lines); });
  expect(count).toBe(1);
  expect(restored.branches.map(b => b.state)).toEqual(['interrupted', 'judged']);
  expect(ledger.steps.filter(s => s.called)).toHaveLength(3);
});

test('scope loss or snapshot changes cannot be treated as an ordinary empty branch', async () => {
  const { ledger, base } = await start();
  await expect(compareProbes(scope, [], base, [], { ledger, decide: judge, limit: 3 })).rejects.toThrow();
  await expect(compareProbes(scope, [file], base, [], { ledger, decide: judge, limit: 3,
    validate: async () => { throw Error('revoked'); } })).rejects.toThrow('revoked');
  expect(ledger.steps).toHaveLength(1);
});

test('only a stated, completed change to a dealer term is literal support', () => {
  const accepts = (text: string, manual = false) => {
    const copy = structuredClone(file);
    Object.assign(copy.segments[0], { text, manual });
    return changedTerm(copy, { documentId: 'a', segmentId: 's1' });
  };
  expect(accepts('公司经销商预付比例已由30%调整为50%。')).toBe(true);
  expect(accepts('经销商付款期限已由7天变更为14天')).toBe(true);
  expect(accepts('经销商付款期限已由7天变更为14天', true)).toBe(false);
  for (const s of ['经销商预付比例拟由30%调整为50%', '经销商付款期限已由7天变更为7天',
    '公司预付款项已由30%调整为50%', '经销商预付比例已由30%调整为110%', '经销商付款期限已由30%调整为40%',
    '经销商预付比例已由30%调整为50%的说法不实。']) expect(accepts(s)).toBe(false);
});

// 变更识别与跟踪读取共用同一条规则，百分号的宽度不影响结果。
test.each([['%', '%'], ['％', '％'], ['%', '％'], ['％', '%']])('reads a prepayment change written with %s and %s', (first, second) => {
  const text = `经销商预付比例已由40${first}调整为30${second}。`;
  const copy = structuredClone(file);
  Object.assign(copy.segments[0], { text, manual: false });
  const ref = { documentId: 'a', segmentId: 's1' };
  expect(dealerAmendment(copy, ref)).toEqual({ field: 'advance', from: 40, to: 30 });
  expect(observation(copy, 'advance')).toMatchObject({ from: 40, amount: 30n, point: { ref, value: '30', unit: '%' } });
  expect(copy.segments[0].text).toBe(text);

  Object.assign(copy.segments[0], { manual: true });
  expect(observation(copy, 'advance')).toBeUndefined();
});

test.each(['经销商预付比例拟由40%调整为30％。', '经销商预付比例已由40%调整为110％。'])('still rejects %s', text => {
  const copy = structuredClone(file);
  Object.assign(copy.segments[0], { text, manual: false });
  expect(changedTerm(copy, { documentId: 'a', segmentId: 's1' })).toBe(false);
});

test('a percentage and a number of days are never read as one change', () => {
  for (const field of ['预付比例', '付款期限']) {
    for (const [first, second] of [['%', '天'], ['％', '天'], ['天', '%'], ['天', '％']]) {
      const copy = structuredClone(file);
      Object.assign(copy.segments[0], { text: `经销商${field}已由40${first}调整为30${second}。`, manual: false });
      expect(changedTerm(copy, { documentId: 'a', segmentId: 's1' })).toBe(false);
    }
  }
});

test('missing initial model, explicit refusal or exhausted budget cannot run a hidden second pass', async () => {
  const ledger: DecisionLedger = { steps: [] };
  const base = await retrieve({ ...scope, decision: 'single' }, [file], { ledger, decide: null });
  const result = await compare(base, ledger);
  expect(result.stop).toBe('unavailable');
  expect(result.branches).toHaveLength(0);
  expect(ledger.steps.some(s => s.called)).toBe(false);
});

test('a directly cited dealer change survives the comparison and does not justify an extra pass by itself', async () => {
  const source = structuredClone(file);
  source.segments[0].text = '经销商预付比例已由20%调整为30%。';
  const input = { ...scope, query: '经销商预付比例是否改变' };
  const ledger: DecisionLedger = { steps: [] };
  const base = await retrieve({ ...input, decision: 'single' }, [source], { ledger, decide: judge });
  const probe = await compareProbes(input, [source], base, [{ documentId: 'a', segmentId: 's1' }],
    { ledger, limit: 3, decide: judge });
  expect(probe.stop).toBe('noGap');
  expect(assessment(probe)).toMatchObject({ termsConfirmed: true, open: [], added: 0 });
  expect(ledger.steps).toHaveLength(1);
  expect(probeTopics('终端销量是多少？')).toEqual([]);
});
