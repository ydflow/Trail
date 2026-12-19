import { expect, test } from 'bun:test';
import type { ResearchReport } from '@finagent/core';
import type { RunOutcome } from '../capabilities/executor.ts';
import { createCapabilityRegistry } from '../capabilities/index.ts';
import { reportToMarkdown } from '../export/markdown.ts';
import { materialDigests } from './checkpoint.ts';
import { resolveResearchPlan } from './request.ts';
import { LocalResearchSynthesizer } from './synthesizer-local.ts';
import { verifyReport } from './verification.ts';

const symbol = '600519.SH';
const key = 'company.financials';
const now = Date.parse('2026-11-10T12:00Z');
const provenance = { provider: 'router', providerId: 'tushare', fetchedAt: now, stale: false };
const point = (value: number) => ({
  value, fpEnd: Date.parse('2026-09-30') / 1000, announcedAt: Date.parse('2026-10-31') / 1000,
});
function data() {
  const statement = (entries: Record<string, number>) => ({ indicators: [{
    currency: 'CNY', accounts: Object.entries(entries).map(([field, value]) => ({ field, values: [point(value)] })),
  }] });
  return { symbol, statements: {
    IS: statement({ OperatingRevenue: 123450000, NetProfitToParent: 0, TotalRevenue: 333000000, NetProfit: 90000000 }),
    CF: statement({ NetOperateCashFlow: -257000000 }),
    BS: statement({ TotalAssets: 2200000000, TotalLiability: 400000000 }),
  } };
}

async function build(input = data(), question = '营收、归母净利润、经营现金流、总资产和总负债', cutoffMs?: number, en = false) {
  const plan = resolveResearchPlan({
    version: 1, symbol, question, timeZone: 'Asia/Shanghai', mode: 'quick',
    allowedSources: ['market', 'company'], strategyId: 'comprehensive', model: 'local',
    permissions: { personalNotes: false, portfolio: false, externalModel: false },
    budget: { toolCalls: 3, modelCalls: 1 },
  }, createCapabilityRegistry([]), { provider: 'local', model: 'local-research-v1', config: 'test' }, now);
  const r = await new LocalResearchSynthesizer().synthesize({
    symbol, locale: en ? 'en-US' : 'zh-CN', plannedCapabilities: plan.capabilityIds, plan: { ...plan, cutoffMs },
    runs: [{ capabilityId: key, status: 'success', provenance }], dataBundle: JSON.stringify({ [key]: input }),
  });
  const runs = [{ record: { id: 'r1', status: 'success', capabilityId: key }, result: { data: input, provenance } }] as unknown as RunOutcome[];
  const section = r.sections.find(s => s.key === key)!;
  const report = {
    ...r, id: 'report-1', symbol, generatedAt: now, plan: { ...plan, cutoffMs }, materials: materialDigests(runs),
    capabilityRuns: [{ runId: 'r1', capabilityId: key, status: 'success' }],
    sections: [{ ...section, evidence: [{ runId: 'r1', fetchedAt: now, claim: section?.summary, capabilityId: key }] }],
  } as unknown as ResearchReport;
  return { report, check: () => verifyReport(report, runs, []) };
}

test('answers five Tushare fields with their dates, units and unrounded source values', async () => {
  const { report, check } = await build();
  expect(report.summary).toContain('2026-09-30');
  expect(report.summary).toMatch(/年初累计.*营业收入 1.23 亿元.*归母净利润 0.00 亿元.*经营活动现金流量净额 -2.57 亿元/);
  expect(report.summary).toMatch(/期末.*总资产 22.00 亿元.*总负债 4.00 亿元/);
  const checks = check();
  expect(checks.blocked).toBe(false);
  expect(checks.claims).toHaveLength(5);
  expect(checks.claims.every(c => c.cited && c.inSummary && c.semantic === 'supported')).toBe(true);
  expect(checks.claims[0].sources[0]).toMatchObject({ value: '123450000', period: '2026-09-30',
    published: '2026-10-31', unit: '元', basis: 'ytd', provider: 'tushare' });
  expect(checks.claims.at(-1)?.sources[0].basis).toBe('balance');
  expect(reportToMarkdown(report, { checks })).toContain('2026-09-30 ytd 2026-10-31');
});

test('uses the requested financial concept, never substituting a different field', async () => {
  const assets = await build(data(), '总资产是多少');
  expect(assets.report.plan?.capabilityIds[0]).toBe(key);
  expect(assets.report.summary).toContain('总资产 22.00');
  expect(assets.check().claims).toHaveLength(1);
  const net = await build(data(), '营业总收入、净利润');
  expect(net.report.summary).toMatch(/营业总收入 3.33 .*净利润 0.90/);
  const en = await build(data(), 'What are total assets and operating cash flow?', undefined, true);
  expect(en.report.summary).toContain('Total assets 22.00');
  expect(en.check().claims.every(c => c.status === 'supported')).toBe(true);
  const gap = await build(data(), '合同负债与销售收现如何？');
  expect(gap.report.summary).not.toMatch(/总负债|经营活动现金流量净额/);
  expect(gap.report.summary).toContain('导入财报原文');
  const partial = await build(data(), '合同负债和营收');
  expect(partial.report.summary).toMatch(/营业收入 1.23 亿元.*导入财报原文/);
  expect(partial.check().claims.filter(c => c.expected)).toHaveLength(1);
});

test('does not fill gaps from another quarter, currency, duplicate row or future disclosure', async () => {
  const d = data();
  d.statements.IS.indicators[0].accounts[0].values[0].fpEnd = Date.parse('2026-06-30') / 1000;
  d.statements.BS.indicators[0].currency = 'USD';
  d.statements.CF.indicators[0].accounts[0].values.push(point(0));
  const { report, check } = await build(d);
  expect(report.summary).not.toMatch(/1\.23|22\.00|-2\.57|3\.33/);
  expect(report.summary).toContain('归母净利润 0.00');
  expect(check().claims.filter(c => c.expected)).toHaveLength(1);
  const visible = Date.parse('2026-10-31T16:00Z');
  expect((await build(data(), '营收', visible - 1)).report.summary).not.toContain('1.23');
  expect((await build(data(), '营收', visible)).report.summary).toContain('1.23');
});

test('blocks a mismatched amount, period, basis, unit or archived version', async () => {
  for (const [from, to] of [['1.23', '9.23'], ['2026-09-30', '2025-09-30'], ['年初累计', '单季'], ['亿元', '万元']]) {
    const { report, check } = await build();
    report.sections[0].summary = report.sections[0].summary.replace(from, to);
    expect(check().blocked).toBe(true);
  }
  const { report, check } = await build();
  report.materials![0].digest = 'changed';
  expect(check().blocked).toBe(true);
});

test('preserves old statement-count citations and does not leak provider text or cross listings', async () => {
  const { report, check } = await build();
  report.sections[0].summary = '可查 3 类报表，具体科目和财期仍需核对。';
  expect(check().claims[0]).toMatchObject({ id: 'statements', status: 'supported', expected: '3' });
  const d = data();
  Object.assign(d.statements.IS.indicators[0].accounts[0], { name: 'DO_NOT_ECHO' });
  expect((await build(d)).report.summary).not.toContain('DO_NOT_ECHO');
  d.symbol = '300750.SZ';
  expect((await build(d)).report.summary).not.toContain('1.23');
});
