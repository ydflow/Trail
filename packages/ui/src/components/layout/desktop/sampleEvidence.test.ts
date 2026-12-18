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
