import { test, expect } from 'bun:test';
import type { FilingSource } from '../filings/facts.ts';
import { buildSeries, validateStudy } from './statement-study.ts';
import { parseCriteria, classify } from '@finagent/core';

const symbol = '600519.SH';
function statement(year: number, value: string, unit = '万元', currency = '人民币', sales = '112'): FilingSource {
  let table = 0;
  const segments: unknown[] = [];
  const add = (text: string, row?: number, column?: number) => segments.push({ text, unit,
    kind: row ? 'cell' : 'paragraph', id: 'p1-s'+segments.length, page: 1, row, column, table });
  for (const [title, field, amount] of [['合并资产负债表','合同负债',value],['合并现金流量表','销售商品、提供劳务收到的现金',sales]]) {
    table++;
    add(title);
    add('单位：'+unit+' 币种：'+currency);
    add('项目',1,1);
    add(year+(table === 1 ? '年9月30日' : '年前三季度（1-9月）'),1,2);
    add(field,2,1);
    add(amount,2,2);
  }
  return { version: String(year), document: { id: String(year), symbol, period: year+'-09-30', published: year+'-10-10' }, segments } as FilingSource;
}
const series = (...files: FilingSource[]) => buildSeries(symbol, files, '2026-09-30').at(-1)!;
const base = statement(2025,'100','万元','人民币','100');
const current = statement(2026,'70');
test('same period, actual balance and cumulative cash flow, exact cell links', () => {
  const row = series(base,current);
  expect(row.balance.rate).toBe(-30);
  expect(row.cash.rate).toBe(12);
  expect(row.balance.current?.ref.documentId).toBe('2026');
  expect(row.cash.previous?.ref.documentId).toBe('2025');
  expect(series(base,statement(2026,'700000','元')).balance.rate).toBe(-30);
});
test('missing period, foreign currency, empty value, real zero and nonpositive base', () => {
  expect(series(base,statement(2024,'41')).balance.issue).toBe('period');
  expect(series(base,statement(2026,'42','元','美元')).balance.issue).toBe('basis');
  expect(series(base,statement(2026,'42','元','人民币','')).cash.rate).toBeUndefined();
  expect(series(base,statement(2026,'0')).balance.rate).toBe(-100);
  expect(series(statement(2025,'0'),current).balance.issue).toBe('base');
  expect(series(base,{ ...current, document: { ...current.document, symbol: '000001.SZ' } }).balance.rate).toBeUndefined();
});
test('never mixes revisions or parent and consolidated statements', () => {
  const other = statement(2026,'68');
  other.document.id = 'revision';
  expect(series(base,current,other).balance.issue).toBe('ambiguous');
  other.document.previousId = current.document.id;
  expect(series(base,current,other).balance.rate).toBe(-32);
  other.segments[0].text = '母公司资产负债表';
  expect(series(base,current,other).balance.rate).toBeUndefined();
});
test('parse and change the threshold, keep excluded companies out of counts', () => {
  const rules = parseCriteria('找出合同负债下降、销售收现增长的公司');
  expect(rules).toEqual([{ key: 'balance', op: '<', limit: 0 },{ key: 'cash', op: '>', limit: 0 }]);
  expect(classify(series(base,current),rules)).toBe('match');
  expect(classify(series(base,current),parseCriteria('合同负债同比低于-35%，销售收现增长'))).toBe('other');
  expect(classify(series(current),rules)).toBe('missing');
  expect(parseCriteria('同比不变？')).toEqual([]);
});
test('distinguish a percentage decline from an upper bound and reject negated constraints', () => {
  for (const term of ['降低','下降','减少','下滑']) {
    expect(parseCriteria('合同负债'+term+'10%')).toEqual([{key:'balance',op:'<',limit:-10}]);
  }
  expect(parseCriteria('合同负债同比低于10%')).toEqual([{key:'balance',op:'<',limit:10}]);
  expect(parseCriteria('contract liabilities decline by 10% and revenue rises')).toEqual([
    {key:'balance',op:'<',limit:-10},{key:'revenue',op:'>',limit:0},
  ]);
  for (const q of ['contract liabilities do not fall','revenue risk','net profit is not growing',
    '营收增长或不变','合同负债降幅低于 10%','合同负债下降不足10%','营收增长 10% 以内']) {
    expect(parseCriteria(q)).toEqual([]);
  }
});
test('a comparison without a readable threshold is incomplete, not 0%', () => {
  for (const q of ['营收高于','净利润低于','营收大于','营收小于','营收超过','营收增长超过','营收 >','营收 <','营收高于%','营收高于十%',
    '营收高于百分之十','营收增长百分之十','营收增长三%','营收高于十个点','营收高于１０',
    '营收高于－ ５％','净利润低于− 5%','营收低于负５％','营收低于负 5%','营收高于--5%','营收高于+-5%','营收高于- .5%','营收高于–5%','营收增长－ ５％','营收下降- 5%',
    'revenue above - 5%','net profit below minus 5%','revenue above negative 5%','revenue above','net profit below %','revenue growth above ten percent']) {
    expect(parseCriteria(q)).toEqual([]);
  }
  // One unfinished condition stops the whole query, whatever its place.
  for (const q of ['营收高于，净利润增长','净利润增长，营收高于','净利润低于5%、营收高于']) expect(parseCriteria(q)).toEqual([]);
});
test('full-width numbers, an explicit zero and a direction alone keep their meaning', () => {
  for (const [q, limit] of [['营收高于１０％',10],['营收高于１０．５％',10.5],['营收高于－５％',-5],['营收＞１０％',10],['营收高于10％',10],
    ['营收高于.5%',.5],['营收高于-.5%',-.5],['营收高于 0%',0],['营收高于0%',0],['营收高于０％',0],['营收增长超过10%',10],['营收增长',0],['revenue rises',0]] as const) {
    expect(parseCriteria(q)).toEqual([{ key:'revenue', op:'>', limit }]);
  }
  expect(parseCriteria('营收下降１０％；净利润低于０％，销售收现增长')).toEqual([
    {key:'revenue',op:'<',limit:-10},{key:'profit',op:'<',limit:0},{key:'cash',op:'>',limit:0},
  ]);
});
test('an attached sign keeps its value and negative growth is not growth', () => {
  for (const [q, key, op, limit] of [['营收高于－５％','revenue','>',-5],['净利润低于 −5%','profit','<',-5],['营收高于+5%','revenue','>',5],
    ['营收高于-.5%','revenue','>',-.5],['合同负债低于-5%','balance','<',-5],['合同负债增长5%','balance','>',5],['合同负债下降','balance','<',0]] as const) {
    expect(parseCriteria(q)).toEqual([{ key, op, limit }]);
  }
  for (const q of ['营收负增长','合同负债负增长','营收负增长5%','negative revenue growth']) expect(parseCriteria(q)).toEqual([]);
});
test('resolves a current study on the host clock and still rejects explicit future cutoffs', () => {
  const input = { symbols: [symbol], period: '2025-09-30', cutoffMs: 'now' };
  const start = Date.now();
  const snapshot = validateStudy(input);
  expect(snapshot.cutoffMs).toBeGreaterThanOrEqual(start);
  expect(snapshot.cutoffMs).toBeLessThanOrEqual(Date.now());
  expect(input.cutoffMs).toBe('now');
  for (const cutoffMs of ['today', null, undefined, Date.now()+60000]) {
    expect(() => validateStudy({ ...input, cutoffMs })).toThrow();
  }
  expect(() => validateStudy({ ...input, period: '2099-12-31' })).toThrow();
  expect(() => validateStudy({ ...input, symbols: [symbol, symbol] })).toThrow();
});

test('disallow duplicate, future, invalid period and excessive scope', () => {
  const input = { symbols: [symbol], period: '2026-09-30', cutoffMs: Date.now()-100 };
  expect(validateStudy(input)).toEqual(input);
  for (const extra of [{symbols:[symbol,symbol]}, {symbols:['abc']}, {cutoffMs:Date.now()+60000},
    {period:'2026-02-30'}, {path:'private'}, {symbols: Array(51).fill(symbol)}]) {
    expect(() => validateStudy({...input,...extra})).toThrow();
  }
});
