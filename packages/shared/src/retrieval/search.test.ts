import { expect, test } from 'bun:test';
import type { FilingSource } from '../filings/facts.ts';
import { rank } from './search.ts';
import { planQuery, search } from './index.ts';
import type { EffectiveResearchPlan } from '@finagent/core';

const symbol = '600519.SH';
const request = { query: '合同负债', symbol, documentIds: ['a', 'b'], cutoffMs: Date.parse('2026-05-01') };
function pdf(id: string, text: string, published = '2026-04-25') {
  return { document: { id, hash: id, symbol, access: 'local-only', published, period: '2026-03-31' },
    segments: [{ id: 'p1-s1', page: 1, kind: 'paragraph', text }], version: id } as FilingSource;
}
test('hidden rows cannot affect matches, IDF, alias expansion or scores', () => {
  const a = pdf('a', '合同负债变化');
  const expected = rank(request, [a]);
  expect(expected.hits).toHaveLength(1);
  for (const hidden of [pdf('c', '合同负债未授权'), pdf('b', '合同负债', '2026-05-02'), pdf('b', '合同负债', '')]) {
    expect(rank(request, [hidden, a])).toEqual(expected);
  }
});

test('nearby accounting terms remain leads, syndicated text counts once and no causal claim is asserted', () => {
  const docs = [pdf('a', '预收款项变动'), pdf('b', '预收款项 变动')];
  const result = rank(request, docs);
  expect(result.hits).toHaveLength(1);
  expect(result.hits[0].related).toBe(true);
  expect(rank({ ...request, query: '合同负债是否证明需求走弱' }, docs).stop).toBe('insufficient');
  expect(rank({ ...request, query: '合同负债 OR "x" * )' }, docs).hits).toHaveLength(1);
  expect(rank({ ...request, query: '上次判断中的合同负债' }, docs).stop).toBe('outside');
  expect(rank({ ...request, query: '私人笔记' }, docs).stop).toBe('outside');
  expect(rank({ ...request, query: '股价' }, docs).stop).toBe('structured');
});

test('the period, source and normalized row survive grouping and same-value periods remain distinct', () => {
  const a = pdf('a', '');
  a.segments = ['营业收入', '100', '40'].map((text, i) => ({ ...a.segments[0], id: 'row' + i, kind: 'cell',
    unit: '万元', row: 2, table: 1, column: i + 1, text }));
  const b = structuredClone(a);
  b.document.id = 'b';
  b.document.period = '2025-03-31';
  const result = rank({ ...request, query: '营收' }, [a, b]);
  expect(result.hits).toHaveLength(2);
  expect(result.hits[0]).toMatchObject({ ref: { segmentId: 'row1' }, row: 2, column: 2, unit: '万元' });
});

test('a local company name, abbreviation and ticker also work without a financial keyword', () => {
  const a = pdf('a', '贵州茅台酒股份有限公司2026年第一季度报告');
  a.segments.push({ ...a.segments[0], id: 'p1-s2', text: '证券简称：贵州茅台' });
  for (const query of ['贵州茅台', '贵州茅台酒股份有限公司', symbol, '600519']) {
    const result = rank({ ...request, query }, [a]);
    expect(result.hits[0]?.ref.segmentId).toBe('p1-s1');
    expect(result.terms).toContain('贵州茅台酒股份有限公司');
  }
  expect(rank({ ...request, query: '贵州茅台合同负债' }, [a]).hits).toHaveLength(0);
});

test('a report only narrows its cut-off and document grant, and aborted searches stop before work', async () => {
  const plan = { cutoffMs: request.cutoffMs, request: {
    symbol, question: request.query, allowedSources: ['company'], filingRefs: [{ documentId: 'a', segmentId: 'p1-s1' }],
  } } as unknown as EffectiveResearchPlan;
  expect(planQuery(plan, '营收', Date.parse('2026-12-01'))).toMatchObject({ cutoffMs: request.cutoffMs, documentIds: ['a'] });
  expect(planQuery(plan, '营收', 100).cutoffMs).toBe(100);
  expect(planQuery({ ...plan, request: { ...plan.request, allowedSources: ['market'] } }).documentIds).toEqual([]);
  const controller = new AbortController();
  controller.abort();
  await expect(search(request, [], controller.signal)).rejects.toThrow();
});

test('a numbered note preceding the balance is a bridge, never the displayed balance', () => {
  const doc = pdf('a', '');
  doc.segments = ['项目', '附注', '2026 年 3 月 31 日', '合同负债', '18', '125,000.00'].map((text, i) =>
    ({ ...doc.segments[0], id: 's' + i, kind: 'cell', table: 1, row: i < 3 ? 1 : 2, column: i % 3 + 1, text }));
  expect(rank(request, [doc]).hits[0]).toMatchObject({ note: '18、合同负债', column: 3,
    ref: { segmentId: 's5' }, excerpt: '合同负债 · 125,000.00' });
});

function table(...rows: string[][]) {
  const doc = pdf('a', '');
  doc.segments = rows.flatMap((row, i) => row.flatMap((text, j) => text
    ? [{ ...doc.segments[0], id: `r${i + 1}c${j + 1}`, kind: 'cell', table: 1, row: i + 1, column: j + 1, text }] : []));
  return doc;
}
const revenue = (...rows: string[][]) => rank({ ...request, query: '营业收入' }, [table(...rows)]).hits[0];

test.each(['本期金额', '本期发生额', '本期 金额', '2024 年度', '金额（元）'])(
  'the note column is skipped when the amount column is headed %s', heading => {
    expect(revenue(['项目', '附注', heading], ['营业收入', '18', '125,000.00'])).toMatchObject({
      excerpt: '营业收入 · 125,000.00', ref: { segmentId: 'r2c3' }, column: 3, heading, note: '18、营业收入' });
  });

test('a note reference that is not a plain number is no amount either', () => {
  const hit = revenue(['项目', '附注', '本期金额'], ['营业收入', '七、61', '125,000.00']);
  expect(hit).toMatchObject({ excerpt: '营业收入 · 125,000.00', column: 3 });
  expect(hit.note).toBeUndefined();
  expect(revenue(['项目', '附注', '本期金额'], ['营业收入', '', '125,000.00'])).toMatchObject({ column: 3 });
});

test('a missing amount is not filled with the note number or the previous period', () => {
  expect(revenue(['项目', '附注', '本期金额', '上期金额'], ['营业收入', '18', '', '99,000.00'])).toMatchObject({
    excerpt: '营业收入', ref: { segmentId: 'r2c1' }, note: '18、营业收入' });
});

test('a two-digit amount is still found without a note column, also after a table that had one', () => {
  expect(revenue(['项目', '本期金额'], ['营业收入', '18'])).toMatchObject({ excerpt: '营业收入 · 18', column: 2 });
  const doc = table(['项目', '附注', '本期金额'], ['存货', '7', '5.00']);
  const next = table(['项目', '本期金额'], ['营业收入', '18']);
  doc.segments.push(...next.segments.map(s => ({ ...s, id: 't2' + s.id, table: 2 })));
  expect(rank({ ...request, query: '营业收入' }, [doc]).hits[0]).toMatchObject({ excerpt: '营业收入 · 18', column: 2 });
});

const filler = '本期经营情况。';
test.each([
  ['at the start', '合同负债同比增加。' + filler.repeat(60)],
  ['in the middle', filler.repeat(60) + '合同负债同比增加。' + filler.repeat(60)],
  ['at the end', filler.repeat(42) + '合同负债同比增加。'],
  ['across the old cut', '甲'.repeat(258) + '合同负债同比增加。' + filler.repeat(60)],
  ['with spaces and full-width letters before it', 'Ａ 甲　'.repeat(100) + '合 同 负 债同比增加。'],
])('a long paragraph shows the matched term %s', (_, text) => {
  const [hit] = rank(request, [pdf('a', text)]).hits;
  expect(hit.excerpt.replace(/\s/g, '')).toContain('合同负债');
  expect(text).toContain(hit.excerpt);
  expect(hit.excerpt).toHaveLength(260);
  expect(hit.ref).toEqual({ documentId: 'a', segmentId: 'p1-s1' });
});

test('an excerpt never cuts through a surrogate pair at either end', () => {
  expect(rank(request, [pdf('a', '甲'.repeat(259) + '𠮷公司合同负债增加。')]).hits[0].excerpt).toContain('𠮷公司合同负债');
  for (const pad of ['', '甲']) {
    const text = pad + '𠮷'.repeat(200) + '合同负债' + '𠮷'.repeat(200);
    const { excerpt } = rank(request, [pdf('a', text)]).hits[0];
    expect(excerpt).not.toMatch(/\p{Surrogate}/u);
    expect(excerpt).toContain('合同负债');
    expect(excerpt.length).toBeGreaterThan(257);
    expect(excerpt.length).toBeLessThanOrEqual(260);
  }
});

test('a paragraph that shows the term already keeps its opening, and a short one stays whole', () => {
  const long = '前言。合同负债增加。' + filler.repeat(60) + '合同负债减少。';
  expect(rank(request, [pdf('a', long)]).hits[0].excerpt).toBe(long.slice(0, 260));
  const short = '甲'.repeat(250) + '合同负债';
  expect(rank(request, [pdf('a', short)]).hits[0].excerpt).toBe(short);
});

test('a hit through a related term shows that term', () => {
  const [hit] = rank(request, [pdf('a', filler.repeat(60) + '预收款项增加。')]).hits;
  expect(hit).toMatchObject({ related: true, excerpt: expect.stringContaining('预收款项') });
});
