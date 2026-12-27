import { calendarDay } from '../../../skills/longbridge-research/scripts/date.ts';
import { invocationError } from './cli.ts';

type Listing = { symbol: string; listed?: string; board: 'main' | 'GEM' | 'introduction' | 'SPAC' };
export function ipoScope(asOf: string, company?: Listing) {
  const day = calendarDay(asOf);
  if (day === undefined) throw new RangeError('Invalid as-of date');
  if (!company) return { mode: 'calendar', queries: ['ipo subscriptions', 'ipo wait-listing', 'ipo listed'] } as const;
  const { symbol, board, listed } = company;
  const date = listed === undefined ? undefined : calendarDay(listed);
  if (listed !== undefined && date === undefined) throw new RangeError('Invalid listing date');
  const reason = !/^\d{1,5}\.HK$/.test(symbol) ? 'market' : !['main', 'GEM'].includes(board) ? 'board'
    : date !== undefined && day - date > 30 ? 'age' : undefined;
  if (reason) {
    return { mode: 'decline', queries: [], reason, alternative: 'stock-research' } as const;
  }
  const queries = ['ipo detail ' + symbol, 'compare ' + symbol, 'ipo listed', 'quote HSI.HK', 'news ' + symbol, 'static ' + symbol];
  if (date !== undefined && date <= day) {
    return { mode: 'recent', queries: [...queries, 'quote ' + symbol, 'kline ' + symbol + ' --period day --count 60'] } as const;
  }
  return { mode: 'offer', queries } as const;
}

export interface Source {
  field: string;
  period: string;
  fetched: string;
  published: string;
  section: string;
  excerpt: string;
  value: string;
  source: { via: 'CLI' | 'MCP'; name: string } |
    { via: 'WebSearch'; url: string; publisher: string; title: string; unavailableFrom: ('CLI' | 'MCP')[] };
}
const numeric = /[-+]?\d+(?:,\d{3})*(?:\.\d+)?%?/g;
function trace(row: Source) {
  const { field, period, fetched, published, section, excerpt, value, source } = row;
  if (![field, period, section, value].every(v => v.trim() && !/[\r\n]/.test(v)) ||
      calendarDay(published) === undefined || calendarDay(fetched.slice(0, 10)) === undefined ||
      !/^\d{4}-\d\d-\d\d ([01]\d|2[0-3]):[0-5]\d$/.test(fetched) || published > fetched.slice(0, 10) ||
      !excerpt.includes(value)) return;
  const tokens = new Set(excerpt.match(numeric));
  if (value.match(numeric)?.some(n => !tokens.has(n))) return;
  let citation: string;
  if (source.via === 'WebSearch') {
    let url: URL;
    try { url = new URL(source.url); } catch { return; }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
        !source.publisher.trim() || !source.title.trim() || !source.unavailableFrom.includes('CLI') ||
        !source.unavailableFrom.includes('MCP')) return;
    citation = [source.via, source.publisher, source.title, url.href].join(' · ');
  } else {
    if (!source.name.trim() || (source.via !== 'CLI' && source.via !== 'MCP') ||
        (source.via === 'CLI' && invocationError('longbridge ' + source.name))) return;
    citation = source.via + ' ' + source.name;
  }
  if (/[\r\n]/.test(citation)) return;
  return [field, value, citation, section, published, fetched, period].join(' | ');
}

// Only use supplied weights. The original package contains no per-dimension weights or decision cutoffs.
export function normalizedScore(cards: { score: number; weightPct: number }[], evidence: ReturnType<typeof ipoEvidence>) {
  if (evidence.insufficient || cards.length !== 4 || cards.some(({ score, weightPct }) =>
    !Number.isFinite(score) || score < 0 || score > 10 || !Number.isFinite(weightPct) || weightPct <= 0)) return;
  const total = cards.reduce((s, x) => s + x.weightPct, 0);
  if (Math.abs(total - 120) > 1e-8) return;
  return cards.reduce((s, x) => s + x.score * x.weightPct, 0) / total;
}

const essential = ['发行价', '基石比例', '超购倍数'];
export function ipoEvidence(rows: Source[], pending: string[] = []) {
  const appendix: string[] = [], conflicts: string[] = [], missing: string[] = [];
  const values = new Map<string, string>();
  for (const field of new Set([...essential, ...pending, ...rows.map(r => r.field)])) {
    if (!field.trim() || /[\r\n|]/.test(field)) throw new Error('Invalid field label');
    const candidates = rows.filter(r => r.field === field && trace(r) && (!essential.includes(field) ||
      (/\d/.test(r.value) && !/unavailable|待公告|未披露|信息不足/i.test(r.value)))).sort((a, b) => b.published.localeCompare(a.published));
    const latest = candidates[0];
    const conflict = new Set(candidates.map(c => c.value)).size > 1;
    if (conflict) conflicts.push(field);
    if (!latest || candidates.some(c => c.published === latest.published && c.value !== latest.value)) {
      missing.push(field);
      appendix.push(field + (pending.includes(field) ? ' [未披露 — 等待公告]' : ' [unavailable]'));
    } else values.set(field, latest.value);
    for (const c of candidates) appendix.push((conflict ? '[冲突] ' : '') + trace(c)!);
  }
  return { values, appendix, missing, conflicts, insufficient: essential.filter(k => !values.has(k)).length >= 2 };
}

export function ipoReport(mode: ReturnType<typeof ipoScope>['mode'], body: string, evidence: ReturnType<typeof ipoEvidence>,
  options: { quick?: boolean; asksLotsOrMargin?: boolean } = {}) {
  const cap = mode !== 'offer' || evidence.insufficient ? 800 : options.quick ? 400 : 2000;
  const normalized = body.normalize('NFKC');
  const issues: string[] = [];
  for (const line of normalized.split(/\r?\n/)) {
    const supported = new Set([...evidence.values].flatMap(([label, value]) =>
      line.includes(label) ? value.normalize('NFKC').match(numeric) ?? [] : []));
    if (line.match(numeric)?.some(n => !supported.has(n))) issues.push('untraced number');
  }
  if (!body.trim() || [...body].length > cap) issues.push('length');
  if (/(?:预计|预期|预测|有望).{0,8}首日.{0,12}\d+(?:\.\d+)?%|首日.{0,6}(?:预计|预期|预测|有望).{0,8}\d+(?:\.\d+)?%|first.day.{0,24}(?:forecast|expect).*%/i.test(normalized)) {
    issues.push('first-day forecast');
  }
  if (/(?:建议|默认|推荐|应当).{0,6}(?:孖展|融资打新|借钱|追高|追入)|(?:应该|务必|建议)(?:追|不追)/.test(normalized)) issues.push('instruction');
  if ((evidence.insufficient || mode === 'decline') && /(?:评级|评分)\s*[:为]|\d+\s*\/\s*10|推荐打新|中性观望|建议回避/.test(normalized)) {
    issues.push('unsupported rating');
  }
  const lines = [body];
  if (mode === 'offer' && evidence.insufficient) lines.push('数据不足，无法评级');
  if (options.asksLotsOrMargin || /孖展|融资打新/.test(body)) lines.push('杠杆风险提示。融资可能放大损失并产生利息。');
  lines.push('数据来源明细', ...evidence.appendix, '独立分析，仅供参考，不构成投资建议。');
  return { issues, text: lines.join('\n') };
}

if (import.meta.main) {
  const input = await Bun.file(process.argv[2]!).json();
  const scope = ipoScope(input.asOf, input.company);
  const report = ipoReport(scope.mode, input.body, ipoEvidence(input.rows, input.pending), input.options);
  if (report.issues.length) throw new Error(report.issues.join(', '));
  console.log(report.text);
}
