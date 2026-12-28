export type Mode = 'Update' | 'Preview';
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

export function guidance(actual: number, low: number, high = low, higherIsBetter = true) {
  if (![low, actual, high].every(Number.isFinite) || high < low) throw new RangeError('Invalid guidance');
  const midpoint = Math.sign(low) === Math.sign(high) ? low + (high - low) / 2 : (low + high) / 2;
  const change = actual - midpoint;
  if (!Number.isFinite(change)) throw new RangeError('Guidance change out of range');
  const fraction = midpoint > 0 ? change / midpoint : undefined;
  const favorable = (higherIsBetter ? 1 : -1) * change;
  return { midpoint, change, fraction: Number.isFinite(fraction) ? fraction : undefined,
    direction: favorable === 0 ? 'inline' : favorable > 0 ? 'beat' : 'miss' };
}

// The inline summary and the optional Markdown file share the same section order.
export function previewIssues(body: string) {
  const issues: string[] = [];
  const sections = ('\n' + body).split(/\r?\n(?=##[ \t]+|【.+?】)/).slice(1).map(s => s.replace(/^##[ \t]+/, ''));
  if (sections.length !== previewHeadings.length ||
      sections.some((s, i) => s.split(/\r?\n/)[0]?.trim() !== previewHeadings[i])) issues.push('section order');
  const content = sections.map(s => s.split(/\r?\n/).slice(1).join('\n').trim());
  if (content.some(s => !s)) issues.push('empty section');
  if (content.some(s => /^(?:[▸⚠①-⑤]\s*)?(?:\.{3,}|…+)$|\{(?:值|区间\/中值|日期)\}/mu.test(s))) {
    issues.push('placeholder');
  }
  if (!content.some(s => s && !/^(?:暂无|缺少|无数据|不可用|N\/A)/i.test(s))) issues.push('no evidence');
  return issues;
}
