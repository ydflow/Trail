import { expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseFinancialReportResponse } from '../../../packages/longbridge-tools/src/parser.ts';
import { guidance, previewHeadings, reportName } from '../../../skills/longbridge-earnings/scripts/preview.ts';
import { reportIssues, reportingPeriod, revision } from '../../../skills/longbridge-earnings/scripts/earnings.ts';

const period = { symbol: '600519.SH', quarter: 1, fiscalYear: 2026 } as const;
const previewFile = reportName(period, 'Preview');

it('validates the shipped eight-section preview and rejects template drift, empty output and unsolicited files', () => {
  expect(previewFile).toBe('600519.SH_Q1_2026_Earnings_Preview.md');
  const lint = (s: string) => reportIssues(period, 'Preview', { [previewFile]: s });
  expect(previewHeadings).toEqual([
    '【一】上期业绩指引回顾', '【二】管理层展望要点', '【三】上期电话会 | 分析师核心 Q&A',
    '【四】近期重要事件', '【五】历史指引兑现规律', '【六】市场一致预期 vs 管理层指引',
    '【七】本次财报核心关注点', '【八】风险提示',
  ]);
  const sample = previewHeadings.map((title, i) => title + '\n' + (i ? '暂无材料，跳过' : '指引中值 100，实际 102')).join('\n');
  expect(lint(sample)).toEqual([]);
  for (const placeholder of ['...', '…', '▸ ...', '指引 {区间/中值} → 实际 {值}']) {
    expect(lint(sample.replace('指引中值 100，实际 102', placeholder))).toContain('placeholder');
  }
  expect(lint(sample + '\n## Appendix')).toContain('section order');
  expect(lint(sample.replace('指引中值 100，实际 102', ''))).toContain('empty section');
  expect(lint(sample.replace('指引中值 100，实际 102', '暂无材料'))).toContain('no evidence');
  for (const bad of [sample.replace('【一】', '【二】'), sample.replace('风险提示', '风险'),
    sample + '\n【九】新增', sample.slice(sample.indexOf('【二】'))]) {
    expect(lint(bad)).toContain('section order');
  }
  expect(reportIssues(period, 'Preview', {}, false)).toEqual([]);
  expect(reportIssues(period, 'Preview', { [previewFile]: sample }, false)).toContain('unsolicited file');
});

it('lints an actual report directory and flags extra files, bad links, images and section counts', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'trail-earnings-'));
  const file = reportName(period, 'Update');
  expect(file).toBe('600519.SH_Q1_2026_Earnings_Update.md');
  const render = (n: number) => Array.from({ length: n }, (_, i) => '## ' + (i + 1) + '. 指标\n变动 2%').join('\n') +
    '\n[季度公告](https://example.org/q1)';
  const run = (quarter = '1') => Bun.spawnSync([process.execPath, '--no-env-file', join(import.meta.dir, '../../../skills/longbridge-earnings/scripts/earnings.ts'),
    tmp, period.symbol, quarter, '2026', 'Update']).exitCode;
  try {
    writeFileSync(join(tmp, file), render(12));
    expect(run()).toBe(0);
    expect(run('2')).toBe(1);
    writeFileSync(join(tmp, 'backup.docx'), '');
    expect(run()).toBe(1);
    for (const n of [11, 12, 15, 16]) {
      const issues = reportIssues(period, 'Update', { [file]: render(n) });
      expect(issues.includes('section count')).toBe(n < 12 || n > 15);
    }
    for (const lead of ['strong growth', '15% versus forecast']) {
      expect(reportIssues(period, 'Update', { [file]: render(13).replace('变动 2%', lead) })).toContain('quantified lead');
    }
    for (const bad of ['https://example.org', '[here](https://example.org)', '[x](https://u:p@example.org)']) {
      expect(reportIssues(period, 'Update', { [file]: render(13) + '\n' + bad })).toContain('citations');
    }
    expect(reportIssues(period, 'Update', { [file]: render(13) + '\n![bar](bar.png)' })).toContain('embedded attachment');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

it('matches real statement parser periods to released actuals, checks calls and warns on old data', () => {
  const end = Date.parse('2026-03-31') / 1000;
  const day = 86400, release = end + 20 * day;
  const input = { field: 'Revenue', values: [
    { fp_end: end, period: 'Q1 2026', value: '123.45', year: 2026 },
    { fp_end: end, value: '0' }, { fp_end: end },
  ] };
  const report = parseFinancialReportResponse(JSON.stringify({
    symbol: period.symbol, report: 'qf', list: { IS: { indicators: [{ accounts: [input] }] } },
  }));
  const [reported, zero, missing] = report.statements.IS!.indicators[0]!.accounts[0]!.values;
  expect(reported).toMatchObject({ fpEnd: end, value: 123.45, period: 'Q1 2026' });
  const data = [{ end: end + 91 * day }, { end, actual: 0 }, { end: end - 90 * day, actual: 9 }];
  const call = { end, date: release + day };
  expect(reportingPeriod(reported!, data, release, release + 90 * day, call)).toBe('aligned');
  expect(reportingPeriod(zero!, data, release, release + 91 * day)).toBe('confirm age');
  expect(reportingPeriod(missing!, data, release, release)).toBe('mismatch');
  expect(reportingPeriod(reported!, data.slice(2), release, release)).toBe('mismatch');
  expect(reportingPeriod(reported!, data, release, release - day)).toBe('mismatch');
  expect(reportingPeriod(reported!, data, release, release, call)).toBe('transcript');
  expect(reportingPeriod(reported!, data, release, release, { end: end - day, date: release })).toBe('transcript');
});

it('distinguishes revisions from guidance midpoints, favorable costs and zero or negative bases', () => {
  expect(revision(100, 85, '销量')).toEqual({ before: 100, after: 85, reason: '销量', change: -0.15 });
  expect(() => revision(100, 90, ' ')).toThrow();
  expect(guidance(105, 90, 110)).toEqual({ midpoint: 100, change: 5, fraction: 0.05, direction: 'beat' });
  expect(guidance(105, 90, 110, false).direction).toBe('miss');
  expect(guidance(80, 90, 110).fraction).toBe(-0.2);
  expect(guidance(0, -1, 1)).toMatchObject({ direction: 'inline', fraction: undefined });
  expect(guidance(-2, -4)).toMatchObject({ direction: 'beat', fraction: undefined });
  expect(guidance(Number.MAX_VALUE, Number.MAX_VALUE).change).toBe(0);
  expect(() => guidance(Number.MAX_VALUE, -Number.MAX_VALUE)).toThrow();
  expect(() => guidance(5, 10, 1)).toThrow();
});
