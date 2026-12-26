import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { FinancialReportValue } from '@finagent/core';
import { ratio } from './series.ts';

type Mode = 'Update' | 'Preview';
export interface FiscalPeriod {
  symbol: string;
  quarter: 1 | 2 | 3 | 4;
  fiscalYear: number;
}

export const previewHeadings = [
  '【一】上期业绩指引回顾', '【二】管理层展望要点', '【三】上期电话会 | 分析师核心 Q&A',
  '【四】近期重要事件', '【五】历史指引兑现规律', '【六】市场一致预期 vs 管理层指引',
  '【七】本次财报核心关注点', '【八】风险提示',
] as const;

export function reportName(period: FiscalPeriod, mode: Mode) {
  return period.symbol + '_Q' + period.quarter + '_' + period.fiscalYear + '_Earnings_' + mode + '.md';
}

export function reportIssues(period: FiscalPeriod, mode: Mode, files: Record<string, string>, written = true) {
  const issues: string[] = [];
  if (!written) return Object.keys(files).length ? ['unsolicited file'] : [];
  const body = files[reportName(period, mode)];
  if (!body?.trim() || Object.keys(files).length !== 1) return ['single Markdown file'];
  if (/!\[|<img\b|^ *\x60{3}(python|py)\b/im.test(body)) issues.push('embedded attachment');
  if (mode === 'Preview') {
    const sections = ('\n' + body).split(/\r?\n(?=(?:## +)?【.+?】)/).slice(1).map(s => s.replace(/^## +/, ''));
    if (sections.length !== previewHeadings.length ||
        sections.some((s, i) => s.split(/\r?\n/)[0]?.trim() !== previewHeadings[i])) issues.push('section order');
    const content = sections.map(s => s.split(/\r?\n/).slice(1).join('\n').trim());
    if (content.some(s => !s)) issues.push('empty section');
    if (!content.some(s => s && !/^(?:暂无|缺少|无数据|不可用|N\/A)/i.test(s))) issues.push('no evidence');
  } else {
    const count = body.match(/^##\s+\S/gm)?.length ?? 0;
    if (count < 12 || count > 15) issues.push('section count');
    const lead = body.split(/^## .+$/m)[1]?.trim().split(/\r?\n/)[0] ?? '';
    if (!/\d/.test(lead) || /\bversus\b/i.test(lead)) issues.push('quantified lead');
    const links = Array.from(body.matchAll(/\[([^\]\n]*)\]\((https?:\/\/[^\s()]+)\)/g));
    if (!links.length || links.some(([, text, url]) => {
      if (!text?.trim() || /^(?:https?:|here$|link$|来源$|点击)/i.test(text.trim())) return true;
      try {
        const parsed = new URL(url!);
        return !!(parsed.username || parsed.password);
      } catch { return true; }
    }) || /https?:\/\//i.test(body.replace(/\[[^\]\n]*\]\(https?:\/\/[^\s()]+\)/g, ''))) issues.push('citations');
  }
  return issues;
}

export function reportingPeriod(row: FinancialReportValue, consensus: { end: number; actual?: number }[],
  release: number, asOf: number, transcript?: { end: number; date: number }) {
  const latest = consensus.filter(c => c.end > 0 && Number.isFinite(c.actual)).sort((a, b) => b.end - a.end)[0];
  if (!latest || !row.fpEnd || row.fpEnd !== latest.end || !Number.isFinite(row.value) ||
      ![release, asOf, row.fpEnd].every(Number.isFinite) || release < row.fpEnd || release > asOf) return 'mismatch';
  if (transcript && (transcript.end !== row.fpEnd || !Number.isFinite(transcript.date) ||
      transcript.date < row.fpEnd || transcript.date > asOf)) return 'transcript';
  return asOf - release > 90 * 86400 ? 'confirm age' : 'aligned';
}

export function guidance(actual: number, low: number, high = low, higherIsBetter = true) {
  if (![low, actual, high].every(Number.isFinite) || high < low) throw new RangeError('Invalid guidance');
  const midpoint = (low + high) / 2;
  const change = actual - midpoint;
  const favorable = (higherIsBetter ? 1 : -1) * change;
  return { midpoint, change, fraction: ratio(change, midpoint),
    direction: favorable === 0 ? 'inline' : favorable > 0 ? 'beat' : 'miss' };
}

export function revision(before: number, after: number, reason: string) {
  if (!reason.trim() || ![before, after].every(Number.isFinite)) throw new RangeError('Incomplete revision');
  return { before, after, reason, change: ratio(after - before, before) };
}

if (import.meta.main) {
  const [folder, symbol, quarter, year, mode, ...extra] = process.argv.slice(2);
  if (!folder || !symbol || !quarter || !/^[1-4]$/.test(quarter) || !year || !/^\d{4}$/.test(year) ||
      !(mode === 'Update' || mode === 'Preview') || extra.length) {
    throw new Error('Usage: bun scripts/contracts/skills/earnings.ts <folder> <symbol> <quarter> <year> Update|Preview');
  }
  const period = { symbol, quarter: Number(quarter) as FiscalPeriod['quarter'], fiscalYear: Number(year) };
  const entries = readdirSync(folder, { withFileTypes: true });
  const wanted = reportName(period, mode);
  const docs = entries.length === 1 && entries[0]?.isFile() && entries[0].name === wanted
    ? { [wanted]: readFileSync(join(folder, wanted), 'utf8') } : {};
  const issues = reportIssues(period, mode, docs);
  console.log(JSON.stringify(issues));
  if (issues.length) process.exitCode = 1;
}
