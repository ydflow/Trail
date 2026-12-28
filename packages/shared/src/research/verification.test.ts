import { expect, test } from 'bun:test';
import type { ResearchReport } from '@finagent/core';
import type { FilingSource } from '../filings/facts.ts';
import { observation } from './disclosures.ts';
import { bodyDigest, verifyReport } from './verification.ts';
import { materialDigests } from './checkpoint.ts';
import type { RunOutcome } from '../capabilities/executor.ts';
import { createCapabilityRegistry } from '../capabilities/index.ts';
import { resolveResearchPlan } from './request.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';

const symbol = '600519.SH';

test('daily turnover in shares and net flow in yuan must match their own archived session and provider', () => {
  const fetchedAt = Date.parse('2026-11-03T08:00Z');
  for (const [key, field, value, draft, en, unit] of [
    ['market.quote', 'volume', 34200, '成交量 34,200 股', 'Volume 34,200 shares', '股'],
    ['market.capitalFlow', 'netAmount', -1234.56, '资金净额 -1,234.56 元', 'Net flow -1,234.56 CNY', '元'],
  ] as const) {
    function verify(summary: string, patch = {}, provider = 'tushare') {
      const outcomes = [{
        record: { id: 'r1', capabilityId: key, status: 'success' },
        result: {
          data: { symbol, timestamp: fetchedAt / 1000 - 90000, [field]: value, ...patch },
          provenance: { provider, stale: false, fetchedAt },
        },
      }] as unknown as RunOutcome[];
      return verifyReport({
        symbol, generatedAt: fetchedAt, plan: { request: { symbol } }, materials: materialDigests(outcomes),
        capabilityRuns: [{ runId: 'r1', capabilityId: key, status: 'success' }],
        sections: [{ key, summary, evidence: [{ runId: 'r1', capabilityId: key, fetchedAt }] }], summary,
      } as unknown as ResearchReport, outcomes, []);
    }
    for (const text of [draft, en]) {
      const checks = verify(text);
      expect(checks.blocked).toBe(false);
      expect(checks.claims[0]).toMatchObject({ field, semantic: 'supported', status: 'supported', unit,
        sources: [{ field, period: '2026-11-02T07:00:00.000Z', value: String(value) }] });
    }
    expect(verify(draft.replace('34', '99')).claims[0].status).toBe('contradicted');
    expect(verify(draft, { [field]: undefined }).blocked).toBe(true);
    expect(verify(draft, { timestamp: fetchedAt / 1000 + 1 }).blocked).toBe(true);
    expect(verify(draft, { symbol: '300750.SZ' }).blocked).toBe(true);
    expect(verify(draft, {}, 'other').blocked).toBe(true);
    expect(verify('旧版摘要').blocked).toBe(false);
  }
});

test('checks quoted prices and closes with or without a currency sign and claims no unit for an unmarked price', async () => {
  const fetchedAt = Date.parse('2026-11-03T08:00Z');
  const question = '报价和日线趋势如何？';
  for (const [symbol, sign, unit] of [['600519.SH', '¥', '元'], ['0700.HK', 'HK$', 'HKD'], ['AAPL.US', '$', 'USD'],
    ['BABA.HAS', '', '—'], ['000001.SH', '', '—']]) {
    const bar = { symbol, timestamp: fetchedAt / 1000 - 90000 };
    const data = {
      'market.quote': { ...bar, lastPrice: 414.2, change: 4.2 },
      'market.kline': [{ ...bar, timestamp: bar.timestamp - 86400, close: 410 }, { ...bar, close: 414.2 }],
    };
    const outcomes = Object.entries(data).map(([id, value]) => ({
      record: { id, capabilityId: id, status: 'success' },
      result: { data: value, provenance: { provider: 'longbridge', stale: false, fetchedAt } },
    })) as unknown as RunOutcome[];
    const runs = outcomes.map(o => ({ runId: o.record.id, capabilityId: o.record.capabilityId, status: 'success' as const }));
    const plan = resolveResearchPlan({
      version: 1, symbol, question, timeZone: 'Asia/Shanghai', mode: 'standard',
      allowedSources: ['market'], strategyId: 'comprehensive', model: 'local',
      permissions: { personalNotes: false, portfolio: false, externalModel: false },
      budget: { toolCalls: 16, modelCalls: 1 },
    }, createCapabilityRegistry([]), { provider: 'local', model: 'local-research-v1', config: 'test' }, fetchedAt);
    for (const locale of ['zh-CN', 'en-US'] as const) {
      const { sections, summary } = await new LocalResearchSynthesizer().synthesize({
        symbol, locale, plan, question, plannedCapabilities: plan.capabilityIds, runs, dataBundle: JSON.stringify(data),
      });
      const verify = (edit: (text: string) => string) => verifyReport({
        symbol, generatedAt: fetchedAt, plan, materials: materialDigests(outcomes), capabilityRuns: runs, summary,
        sections: sections.filter(s => s.key in data).map(s => ({
          ...s, summary: edit(s.summary), evidence: [{ runId: s.key, capabilityId: s.key, fetchedAt }],
        })),
      } as unknown as ResearchReport, outcomes, []);
      expect(sections[0].summary).toStartWith(sign + '414.20 (');
      const checks = verify(text => text);
      expect(checks.blocked).toBe(false);
      expect(checks.claims.map(c => [c.id, c.status, c.draft, c.unit])).toEqual([
        ['lastPrice0', 'supported', '414.20', unit], ['change1', 'supported', '+4.20', unit],
        ['close0', 'supported', '410.00', unit], ['close1', 'supported', '414.20', unit],
      ]);
      const altered = verify(text => text.replaceAll('414.20', '999.00'));
      expect(altered.blocked).toBe(true);
      expect(altered.claims.filter(c => c.status === 'contradicted').map(c => c.id)).toEqual(['lastPrice0', 'close1']);
      const former = verify(text => text.replace(/(^| )(?=4\d\d\.)/g, '$1$'));
      expect(former.claims.map(c => c.status)).toEqual(Array(4).fill('supported'));
      const introduced = verify(text => '1.02% higher on 2026-11-02 12.35 points above the average. ' + text);
      expect(introduced.claims.map(c => [c.id, c.status, c.draft])).toEqual(checks.claims.map(c => [c.id, c.status, c.draft]));
      expect(verify(() => '4.20 points above the average on 2026-11-02 12.35.')).toMatchObject({ blocked: false, claims: [{ id: 'section-0' }, { id: 'section-1' }] });
    }
  }
});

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
