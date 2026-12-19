import { isMainlandStockSymbol } from '@finagent/core';
import { isRecord } from '../guards.ts';
import { yuanInHundredMillions } from './recalculation.ts';

// Tushare's consolidated income and cash-flow series are cumulative. Never
// infer attributable profit from net profit, or operating revenue from the total.
const metrics = [
  ['IS', 'OperatingRevenue', '营业收入', 'Operating revenue', /营业收入|(?<!总)营收|(?<!total )\brevenue\b/i],
  ['IS', 'TotalRevenue', '营业总收入', 'Total revenue', /营业总收入|总营收|total revenue/i],
  ['IS', 'NetProfitToParent', '归母净利润', 'Net profit attributable to parent', /归母|归属于母公司|attributable to (?:the )?parent/i],
  ['IS', 'NetProfit', '净利润', 'Net profit', /(?<!归母)(?<!归母公司)(?<!归属于母公司)净利润|net profit(?! attributable)/i],
  ['CF', 'NetOperateCashFlow', '经营活动现金流量净额', 'Net operating cash flow', /经营(?:活动)?(?:产生的)?现金流|经营净现金流|operating cash flow/i],
  ['BS', 'TotalAssets', '总资产', 'Total assets', /总资产|资产总(?:额|计)|total assets/i],
  ['BS', 'TotalLiability', '总负债', 'Total liabilities', /总负债|负债总(?:额|计)|total liabilities/i],
] as const;

const day = 86400;
const date = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);
const calendarDay = (n: unknown): n is number =>
  typeof n === 'number' && n >= 100_000_000 && n < 10_000_000_000 && n % day === 0;

interface Reading {
  value: string;
  amount: string;
  published: string;
}
interface Line {
  field: string;
  label: string;
  basis: 'balance' | 'ytd';
  reading?: Reading;
}
export interface StatementSnapshot {
  period: string;
  lines: Line[];
  needsOriginal: boolean;
}

// Align all requested fields with the latest admitted filing, even when the
// adapter omitted a null and a particular account starts in an older period.
export function statementSnapshot(
  data: unknown, symbol: string, question: string, fetchedAt: number, cutoffMs: number | undefined, zh: boolean,
): StatementSnapshot | undefined {
  if (!isMainlandStockSymbol(symbol) || !isRecord(data) || data.symbol !== symbol ||
      (data.source != null && data.source !== 'tushare') ||
      !isRecord(data.statements) || !Number.isFinite(fetchedAt)) return;
  const selected = metrics.filter(m => m[4].test(question));
  // Do not answer questions about sales receipts with net operating cash flow,
  // or contract liabilities with total liabilities.
  const needsOriginal = /合同负债|销售收现|毛利|contract liabilities|gross profit/i.test(question);
  const requested = selected.length || needsOriginal ? selected
    : metrics.filter(m => !['TotalRevenue', 'NetProfit'].includes(m[1]));
  const found = new Map<string, Reading | undefined>();
  let end = 0;
  for (const kind of ['IS', 'BS', 'CF'] as const) {
    const statement = data.statements[kind];
    if (!isRecord(statement) || !Array.isArray(statement.indicators)) continue;
    for (const group of statement.indicators) {
      if (!isRecord(group) || !Array.isArray(group.accounts)) continue;
      for (const account of group.accounts) {
        if (!isRecord(account) || !Array.isArray(account.values) || typeof account.field !== 'string') continue;
        for (const row of account.values) {
          if (!isRecord(row)) continue;
          const { fpEnd, announcedAt, value } = row;
          if (!calendarDay(fpEnd) || fpEnd < end || !calendarDay(announcedAt) || announcedAt < fpEnd ||
              announcedAt * 1000 > fetchedAt || !/-(03-31|06-30|09-30|12-31)$/.test(date(fpEnd))) continue;
          // Date-only announcements become available at midnight in Shanghai for historical research.
          if (cutoffMs !== undefined && (announcedAt + 16 * 3600) * 1000 > cutoffMs) continue;
          if (fpEnd > end) {
            end = fpEnd;
            found.clear();
          }
          const field = account.field;
          if (!requested.some(m => m[0] === kind && m[1] === field)) continue;
          const amount = typeof value === 'number' && Number.isFinite(value) && group.currency === 'CNY'
            ? yuanInHundredMillions(String(value)) : undefined;
          found.set(field, !found.has(field) && amount !== undefined
            ? { amount, value: String(value), published: date(announcedAt) } : undefined);
        }
      }
    }
  }
  if (!end) return;
  return { period: date(end), needsOriginal, lines: requested.map(([kind, field, cn, en]) => ({
    field, label: zh ? cn : en, basis: kind === 'BS' ? 'balance' : 'ytd', reading: found.get(field),
  })) };
}

export function describeStatements(snapshot: StatementSnapshot, zh: boolean, amounts?: string[]) {
  const { period, lines } = snapshot;
  const parts = [];
  let index = 0;
  for (const basis of ['ytd', 'balance']) {
    const items = lines.filter(s => s.basis === basis && s.reading).map(s =>
      s.label + ' ' + (amounts ? amounts[index++] : s.reading!.amount) + (zh ? ' 亿元' : ' × CNY 100 million'));
    if (!items.length) continue;
    const scope = basis === 'ytd' ? (zh ? '年初累计' : 'Year to date') : (zh ? '期末' : 'Period end');
    parts.push(scope + ' · ' + items.join(zh ? '、' : ', '));
  }
  const missing = lines.filter(s => !s.reading).map(s => s.label);
  if (missing.length) parts.push((zh ? '本期缺少可核实的' : 'Unavailable for this period · ') + missing.join(zh ? '、' : ', '));
  if (snapshot.needsOriginal) parts.push(zh ? '未列出的科目请导入财报原文核对' : 'Import the filing to check unlisted items');
  return (zh ? '合并报表（' + period + '），' : 'Consolidated statements (' + period + '). ') +
    parts.join(zh ? '。' : '. ') + (zh ? '。' : '.');
}
