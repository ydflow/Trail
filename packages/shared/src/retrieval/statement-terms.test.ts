import { expect, it } from 'bun:test';
import { buildSamples } from '../evaluation/drill-data.ts';
import { decide, executeSample } from '../evaluation/drill-runner.ts';
import { scorer } from '../evaluation/drill-score.ts';
import { retrieve } from './path.ts';
import { rank } from './search.ts';

const [sample] = buildSamples([['300750.SZ', 'sample', 'statement', '本期营收是多少元？',
  '合成报表。', '按年度列示。', 3973]], 2025, 'T');
const recipe = { trigger: 'channel', target: 'settlement', skip: 'direct', counter: 'timing' } as const;
const request = { symbol: sample.symbol, documentIds: [sample.file.document.id], decision: 'single' as const };
const run = (question: string, file = sample.file) =>
  executeSample({ ...sample, question, file }, 'current', recipe, scorer);

it('passes a direct amount alias to the reranker without mutating the query, evidence or replay', async () => {
  const input = { ...request, query: sample.question };
  const ledger = { steps: [] };
  const result = await retrieve(input, [sample.file], {
    ledger, fixtureRank: rank, decide: (q, rows) => decide(q, rows, false),
  });
  expect(result.hits[0]?.excerpt).toBe('营业收入 · 3973');
  expect(result.path?.rounds[0].query).toBe(sample.question);
  expect(result.terms).toEqual(['营收']);
  const replay = await retrieve(input, [sample.file], { ledger, replay: true, fixtureRank: rank, decide: null });
  expect(replay.hits).toEqual(result.hits);
  expect((await retrieve({ ...input, cutoffMs: Date.parse('2026-04-01') }, [sample.file])).hits).toEqual([]);
});

it.each([
  ['本期营收是多少元？', '3973'], ['本期营业收入是多少元？', '3973'],
  ['利润表中本期营收的数值', '3973'], ['本期销售收现是多少元？', '3936'],
])('resolves the exact original amount for %s', async (query, value) => {
  const answer = await run(query);
  expect(answer.verdict).toBe('value');
  expect(answer.citation?.quote).toBe(value);
  expect(answer.answer).toContain(value);
});

it.each([
  ['经营现金流', '经营活动产生的现金流量净额'],
  ['归母净利润', '归属于母公司股东的净利润'],
  ['归母净利润', '归属于上市公司股东的净利润'],
])('quotes the actual row label for %s (%s)', async (alias, field) => {
  const file = structuredClone(sample.file);
  file.segments[4].text = field;
  const answer = await run('当期' + alias + '是多少？', file);
  expect(answer.citation?.quote).toBe('3973');
  expect(answer.answer).toContain(field + ' 3973 元');
});

it('does not present a quarterly amount as annual or ten thousand yuan as yuan', async () => {
  const file = structuredClone(sample.file);
  file.segments[3].text = '2025年第四季度';
  expect((await run('本年度营收是多少元？', file)).verdict).toBe('unknown');
  file.segments[3].text = '2025年度';
  file.segments[2].text = '单位：万元 币种：人民币';
  file.segments[5].unit = '万元';
  expect((await run('本年度营收是多少元？', file)).verdict).toBe('unknown');
  expect((await run('本年度营收是多少？', file)).answer).toContain('营业收入 3973 万元');
});

it('never treats a growth rate, prior period or an overlapping account name as current revenue', async () => {
  for (const query of ['经营收益', '主营收入', '经营收入']) {
    const result = rank({ ...request, query }, [sample.file]);
    expect(result.expanded).not.toContain('营业收入');
  }
  for (const query of ['经营收益', '营收增速', '上年同期营收', '营业收入增长率', '去年营业收入',
    '营业总收入', '营业成本', '本期营业收入同比增加', '本期营收和销售收现']) {
    const answer = await run(query + '是多少？');
    expect([query, answer.verdict, answer.citation]).toEqual([query, 'unknown', undefined]);
  }
});

it('requires an exact verified row, period header and unit even on an alias match', async () => {
  for (const variant of ['missing unit', 'different metric', 'wrong period']) {
    const file = structuredClone(sample.file);
    if (variant === 'missing unit') delete file.segments[5].unit;
    if (variant === 'different metric') file.segments[4].text = '其他营业收入增长率';
    if (variant === 'wrong period') file.segments[3].text = '2024 年度';
    expect((await run(sample.question, file)).verdict).toBe('unknown');
  }
});
