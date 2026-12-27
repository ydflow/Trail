import { expect, it } from 'bun:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFinancialEvidence } from '../../../packages/shared/src/evidence/financial-evidence.ts';
import { businessTables, reviewBusiness, type BusinessDraft, type BusinessInput } from './business-report.ts';
import type { SegmentPeriod } from './segments.ts';

const symbol = '600519.SH', other = '000001.SZ';
const periods = [2022, 2023, 2024, 2025].map((year, i): SegmentPeriod => ({
  symbol, year, basis: '合并', dimension: 'product', unit: '百万', currency: 'CNY',
  total: 100 + 100 * i, source: 'business-segments', sourceId: 'segments-' + year,
  business: [{ name: '甲', value: 55 + 50 * i }, { name: i < 3 ? '乙' : '丙', value: 45 + 50 * i }],
}));
periods[3]!.revenue = 500;

const reports = buildFinancialEvidence({ sessionId: 's', runId: 'run', toolCalls: [{
  id: 'sales', args: { symbol }, toolName: 'get_financials', status: 'success', startedAt: 100,
  result: { data: { revenue: 500 }, provenance: { providerId: 'longbridge' },
    evidence: { periods: { revenue: 'FY2025' }, currencies: { revenue: 'CNY' }, units: { revenue: '百万' } } },
}] });
const industry: NonNullable<BusinessInput['industry']> = [2023, 2024, 2025].map(period => ({
  source: 'company', period, taxonomy: '测试分类', organization: '机构甲',
  peers: [{ symbol, amount: 400 }, { symbol: other, amount: period === 2025 ? 450 : 360 }],
}));
const data = { periods, reports, industry };
const note = '经营范围从乙改为丙';
const text = [symbol, 'FY2025 按产品收入 400 百万，CR1 51.25%，占比变化 -3.75 pp。', note,
  '内生增长待核对', '测试分类 机构甲', '披露日期异常', '客户流失风险', ...periods.map(p => p.sourceId)].join('\n');

const valid: BusinessDraft = { body: text.padEnd(1350, '甲'), mode: 'full', overview: '按产品收入 400 百万',
  conclusion: '内生增长待核对', changeNote: note, growthDriver: '内生增长待核对', risks: ['披露日期异常', '客户流失风险'] };

it('reconciles the actual evidence envelope with the separate segment denominator and source table', () => {
  const t = businessTables(data);
  expect(t.issues).toEqual([]);
  expect(t.summary).toMatchObject({ total: 400, segments: 2, mainShare: 80 });
  expect(t.composition.map(s => s.name)).toEqual(['甲', '丙']);
  expect(t.changes[0]!.contribution).toBe(50);
  expect(t.changes[1]!.computed).toBeUndefined();
  expect(t.history.map(y => y.year)).toEqual([2022, 2023, 2024, 2025]);
  expect(t.sources.at(-1)).toEqual({ year: 2025, id: 'segments-2025', source: 'business-segments' });
  expect(t.rankHistory).toEqual([[{ year: 2023, rank: 1 }, { year: 2024, rank: 1 }, { year: 2025, rank: 2 }]]);
  for (const patch of [{ unit: '千元' }, { currency: 'USD' }, { period: 'FY2024' }, { normalizedValue: 501 }]) {
    const bad = [{ ...reports[0]!, values: [{ ...reports[0]!.values[0]!, ...patch }] }];
    expect(() => businessTables({ ...data, reports: bad })).toThrow('Unmatched');
  }
  for (const patch of [{ instrumentId: other }, { stale: true }]) {
    expect(() => businessTables({ ...data, reports: [{ ...reports[0]!, ...patch }] })).toThrow('Unmatched');
  }
});

it('requires a dated, named taxonomy and keeps contradictory public rankings separate', () => {
  const primary = industry.at(-1)!;
  for (const patch of [{ taxonomy: '' }, { organization: ' ' }, { period: 2026 }, { peers: [] }]) {
    expect(() => businessTables({ ...data, industry: [{ ...primary, ...patch }] })).toThrow();
  }
  const web = { ...primary, source: 'web', organization: '机构乙',
    peers: [{ symbol, amount: 400 }, { symbol: other, amount: 390 }] } as const;
  const both = { ...data, industry: [...industry, { ...web, peers: [...web.peers] }] };
  const candidate = { ...valid, mode: 'ranking' as const, body: text.padEnd(450, '甲') };
  const check = reviewBusiness(both, candidate);
  expect(check.tables.industry).toHaveLength(4);
  expect(check.tables.rankHistory[1]).toBeUndefined();
  expect(check.issues.sort()).toEqual(['peer symbols', 'ranking provenance', 'web disclosure']);
  const body = candidate.body + '\n网络公开资料 机构乙 与机构甲口径有差异。' + other;
  expect(reviewBusiness(both, { ...candidate, body }).issues).toEqual([]);
});

it('checks issuer, period, cited amount, limits and concentration in a full report', () => {
  const check = (changes: Partial<BusinessDraft>) => reviewBusiness(data, { ...valid, ...changes }).issues;
  expect(check({})).toEqual([]);
  for (const [value, expected] of [[symbol, 'issuer or year'], ['2025', 'issuer or year'], ['400', 'amount or source'],
    ['segments-2025', 'amount or source'], ['segments-2022', 'source appendix'], ['产品', 'dimension'],
    ['51.25', 'concentration']] as const) {
    expect(check({ body: valid.body.replaceAll(value, '缺失') })).toContain(expected);
  }
  expect(check({ body: valid.body.replace('400', '4000') })).toContain('amount or source');
  expect(check({ body: valid.body.replace('400', '-400') })).toContain('amount or source');
  expect(check({ overview: '甲'.repeat(151) })).toContain('overview');
  expect(check({ conclusion: '甲\n乙' })).toContain('conclusion');
  expect(check({ risks: ['风险'] })).toContain('risks');
  expect(check({ growthDriver: undefined, changeNote: undefined })).toEqual(['basis change', 'growth driver']);
  expect(check({ body: valid.body + '建议买入 $1 占比下降 2%' }).sort())
    .toEqual(['advice cue', 'percentage points', 'unescaped dollar']);
  expect(check({ body: valid.body + '\\$1' })).toEqual([]);
});

it('explains missing data, counts Unicode characters and applies lengths by requested scope', () => {
  const sparse = { periods: periods.slice(-1) };
  const skipped = { industry: '缺少同行', scale: '只有一期', growth: '缺少基期' };
  expect(reviewBusiness(sparse, valid).issues).toEqual(expect.arrayContaining([
    'unexplained scale', 'unexplained growth', 'unexplained industry',
  ]));
  expect(reviewBusiness(sparse, { ...valid, skipped, body: valid.body + Object.values(skipped).join(' ') }).issues).toEqual([]);
  const bounds = [['brief', 200, 500], ['profile', 600, 1200], ['full', 1200, 2500],
    ['lookup', 100, 300], ['ranking', 400, 1000], ['single', 300, 700], ['comparison', 500, 1200]] as const;
  for (const [mode, min, max] of bounds) {
    for (const n of [min - 1, min, max, max + 1]) {
      const body = '甲'.repeat(n - 1) + '📈';
      expect(reviewBusiness(data, { mode, body }).issues.includes('length')).toBe(n < min || n > max);
    }
  }
});

it('runs the standalone offline table and draft checker, rejecting a web substitution before analysis', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'segments-'));
  try {
    const input = join(dir, 'evidence.json');
    const run = async (payload: unknown) => {
      writeFileSync(input, JSON.stringify(payload));
      const child = Bun.spawn([process.execPath, '--no-env-file', join(import.meta.dir, 'business-report.ts'), input], {
        stdout: 'pipe', stderr: 'pipe',
      });
      const [exitCode, stdout, stderr] = await Promise.all([
        child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
      ]);
      return { exitCode, stdout, stderr };
    };
    const ok = await run({ data, draft: valid });
    expect(ok.exitCode, ok.stderr).toBe(0);
    expect(JSON.parse(ok.stdout).tables.total).toBe(400);
    const incomplete = await run({ data, draft: { ...valid, body: '' } });
    expect(incomplete.exitCode, incomplete.stderr).toBe(1);
    const bad = await run({ data: { periods: [{ ...periods[0], source: 'web' }] } });
    expect(bad.exitCode, bad.stderr).toBe(2);
    expect(bad.stdout.length).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('limits profile rows to five while retaining full denominators, and treats 150 characters inclusively', () => {
  const p = { ...periods.at(-1)!, total: 210,
    business: [20, 10, 60, 30, 50, 40].map((value, i) => ({ name: '业务' + i, value })) };
  const input = { periods: [p] };
  const t = reviewBusiness(input, { mode: 'profile', body: '业务' }).tables;
  expect(t.composition.map(row => row.value)).toEqual([60, 50, 40, 30, 20]);
  expect(t.total).toBe(210);
  expect(t.summary.segments).toBe(6);
  const check = (n: number) => reviewBusiness(data, { ...valid, conclusion: '甲'.repeat(n) }).issues;
  expect(check(150)).toEqual([]);
  expect(check(151)).toContain('conclusion');
  const repeated = { ...valid, risks: ['披露日期异常', '披露日期异常'] };
  expect(reviewBusiness(data, repeated).issues).toContain('risks');
});

it('checks dated sector counts and excludes unversioned or mixed rankings from a time series', () => {
  for (const [taxonomy, edition, primary, secondary] of [
    ['GICS', '2023-03-17', 11, 25], ['申万行业', '2021', 31, 134], ['中信行业', '2.0', 30, undefined],
  ] as const) {
    const sets = industry.map(s => ({ ...s, taxonomy, edition, counts: { primary, secondary } }));
    const replay = businessTables({ ...data, industry: sets });
    expect(replay.rankHistory[0]?.map(row => row.rank)).toEqual([1, 1, 2]);
    expect(replay.industry[0]?.definition).toMatch(/^https:\/\//);
    const unversioned = sets.map(({ counts, edition, ...set }) => set);
    expect(businessTables({ ...data, industry: unversioned }).rankHistory[0]).toBeUndefined();
    expect(businessTables({ ...data, industry: [unversioned[0]!, ...sets.slice(1)] }).rankHistory[0]).toBeUndefined();
    for (const change of [{ edition: '' }, { edition: 'unknown' }, { counts: { primary: primary + 1 } },
      { counts: { primary, secondary: (secondary ?? 1) - 1 } }]) {
      expect(() => businessTables({ ...data, industry: [{ ...sets[0]!, ...change }] })).toThrow('classification');
    }
  }
});
