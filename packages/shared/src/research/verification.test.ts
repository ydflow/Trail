import { expect, test } from 'bun:test';
import type { ResearchReport } from '@finagent/core';
import type { FilingSource } from '../filings/facts.ts';
import { observation } from './disclosures.ts';
import { bodyDigest, verifyReport } from './verification.ts';

const symbol = '600519.SH';
const ref = { documentId: 'doc', segmentId: 'p7-s9' };
const report = {
  symbol, sections: [], generatedAt: Date.parse('2026-11-02'),
  plan: { request: { symbol, allowedSources: ['company'], filingRefs: [ref] } },
  verification: { sources: [{ documentId: 'doc', version: 'original' }] },
} as unknown as ResearchReport;
const file = {
  document: { id: 'doc', symbol, access: 'local-only', period: '2026-09-30', published: '2026-10-31' },
  version: 'original',
  segments: [
    { page: 6, kind: 'paragraph', text: '单位：万元 币种：人民币' },
    { page: 6, kind: 'cell', table: 1, row: 1, column: 2, text: '2026年9月30日' },
    { page: 7, kind: 'cell', table: 1, row: 3, column: 1, text: '合同负债' },
    { page: 7, kind: 'cell', table: 1, row: 3, column: 2, id: ref.segmentId, unit: '万元', text: '680000' },
  ],
} as FilingSource;

test('a reference must resolve to the exact version, symbol, disclosure snapshot and cell', () => {
  expect(verifyReport(report, [], [file]).claims[0]).toMatchObject({ expected: '68.00', cited: true });
  for (const files of [[], [{ ...file, version: 'revision' }], [{ ...file, segments: [] }],
    [{ ...file, document: { ...file.document, symbol: '300750.SZ' } }]]) {
    const result = verifyReport(report, [], files);
    expect(result.blocked).toBe(true);
    expect(result.claims[0]).toMatchObject({ sources: [], cited: false, reason: 'version' });
  }
  const earlier = { ...report, plan: { ...report.plan!, cutoffMs: Date.parse('2026-10-31T08:00Z') } };
  expect(verifyReport(earlier, [], [file]).blocked).toBe(true);
  expect(bodyDigest(report)).not.toEqual(bodyDigest(earlier));
  expect(bodyDigest(report)).not.toEqual(bodyDigest({ ...report, summary: '250' }));
});

test('manual, currency and table-unit ambiguity are never promoted to numeric support', () => {
  for (const patch of [{ manual: true }, { unit: '亿元' }, { text: '—' }]) {
    const copy = structuredClone(file);
    Object.assign(copy.segments.at(-1)!, patch);
    expect(verifyReport(report, [], [copy]).claims[0]).toMatchObject({
      status: 'insufficient_evidence', semantic: 'insufficient_evidence', cited: false,
    });
  }
  const usd = structuredClone(file);
  usd.segments[0].text = '单位：万元 币种：美元';
  expect(verifyReport(report, [], [usd]).claims[0].expected).toBeUndefined();
});

test('uses the declared scale consistently for verification and tracking, requiring explicit CNY', () => {
  const source = structuredClone(file);
  Object.assign(source.segments.at(-1)!, { unit: '千元', text: '40,668,908' });
  for (const marker of ['单位：千元 币种：人民币', '单位：人民币千元']) {
    source.segments[0].text = marker;
    expect(verifyReport(report, [], [source]).claims[0]).toMatchObject({ expected: '406.69', cited: true });
    expect(observation(source, 'balance')?.amount).toBe(40_668_908_000n * 100_000_000n);
  }
  for (const marker of ['单位：千元', '单位：人民币千元 币种：美元', '单位：千元/股 币种：人民币']) {
    source.segments[0].text = marker;
    expect(verifyReport(report, [], [source]).claims[0].expected).toBeUndefined();
    expect(observation(source, 'balance')).toBeUndefined();
  }
  source.segments[0].text = '单位：千元';
  source.segments.unshift({ ...source.segments[0], text: '单位：千元 币种：人民币' });
  expect(observation(source, 'balance')).toBeUndefined();
});
