import { expect, it } from 'bun:test';
import { answerFor, evidence, isEvidenceId, metrics, quarters, questions } from './sampleEvidence';

it('links each example claim to identified material without citing unrelated prompts', () => {
  expect(questions).toHaveLength(6);
  for (const { question, claims } of questions) {
    expect(answerFor(question)).toBe(claims);
    for (const claim of claims) {
      expect(claim.sources.length).toBeGreaterThan(0);
      expect(claim.sources.every(isEvidenceId)).toBe(true);
    }
  }
  expect(answerFor('当时漏看了什么证据').map(c => c.sources)).toEqual([
    ['review'], ['receipts'], ['liability'], ['liability', 'receipts'],
  ]);
  expect(answerFor('哪些地方还没有证据').at(-1)?.kind).toBe('待核实');
  expect(answerFor('记录中有没有重庆明天的天气？').flatMap(c => c.sources)).toEqual([]);
  expect(isEvidenceId('constructor')).toBe(false);
});

it('answers risk questions about the demo with both statements and the limits of the review', () => {
  for (const prompt of ['最大的风险是什么？', '茅台的主要风险在哪', '这次判断有什么风险？', '那，风险有哪些呢？']) {
    const claims = answerFor(prompt);
    expect(claims[0].text).toContain('风险');
    expect(claims.find(c => c.sources.includes('liability'))?.text).toContain('下降 32%');
    expect(claims.find(c => c.sources.includes('receipts'))?.text).toContain('增长 6%');
    expect(claims.at(-1)).toMatchObject({ kind: '待核实', sources: ['review'] });
  }
  expect(answerFor('为什么？')).toBe(questions[3].claims);
  expect(answerFor('那怎么验证呢？')).toBe(questions[4].claims);
  expect(answerFor('需求真的走弱了吗？').at(-1)?.text).toContain('不能确认');
  expect(answerFor('有什么依据？').flatMap(c => c.sources)).toContain('receipts');
  expect(answerFor('宁德时代最大的风险是什么？').flatMap(c => c.sources)).toEqual([]);
  expect(answerFor('宁德时代销量走弱的风险有多大？').flatMap(c => c.sources)).toEqual([]);
  expect(answerFor('明天下雨的风险有多大？').flatMap(c => c.sources)).toEqual([]);
});

it('gives no evidence when the question names another security code', () => {
  for (const prompt of ['300750.SZ 的现金流怎么样？', '300750 的回款呢？', '000001.sz的现金流怎么样', '601318.sh 最大的风险是什么？',
    '300750股票的现金流怎么样？', '300750,000858的现金流怎么样？', '600519,000858的现金流怎么样？',
    'sz300750的合同负债', '600519.SZ 的现金流怎么样？', '对比 600519.SH 和 000858.SZ 的现金流']) {
    const claims = answerFor(prompt);
    expect(claims.flatMap(c => c.sources)).toEqual([]);
    expect(claims[0].text).toContain('当前示例只提供茅台');
  }
  for (const prompt of ['600519.SH 的现金流怎么样？', '600519.sh 的现金流怎么样？', '600519 的现金流怎么样？', '现金流怎么样？']) {
    expect(answerFor(prompt)).toBe(questions[3].claims);
  }
  expect(answerFor('600519.SH 最大的风险是什么？').flatMap(c => c.sources)).toContain('liability');
  for (const prompt of ['合同负债减少了100000万元吗？', '合同负债减少了100000.25元吗？', '持有100000股，现金流怎么样？']) {
    expect(answerFor(prompt)[0].sources.length).toBeGreaterThan(0);
  }
});

it('traces quarterly changes to the same paired amounts on the chart and source sheet', () => {
  for (const [i, doc] of [evidence.liability, evidence.receipts].entries()) {
    expect(doc.rows.map(row => row.quarter)).toEqual(quarters);
    expect(i + 1).toBe(doc.number);
    doc.rows.forEach((row, k) => {
      expect(row.previous).toBeGreaterThan(0);
      expect(metrics[i].values[k]).toBeCloseTo((row.current / row.previous - 1) * 100, 2);
      if (k >= 4) expect(row.previous).toBe(doc.rows[k - 4].current);
    });
  }
  expect(evidence.liability.rows.at(-1)?.yoy).toBe(-32);
  expect(evidence.receipts.rows.at(-1)?.yoy).toBe(6);
  expect(evidence.review.versions.map(v => v.sources)).toEqual([['liability'], ['liability', 'receipts']]);
});
