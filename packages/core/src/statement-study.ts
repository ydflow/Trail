import type { FilingReference } from './filings.ts';

export const studyFields = ['balance','cash','operating','revenue','profit'] as const;
export type StudyField = typeof studyFields[number];
export interface StudyQuery { symbols: string[]; period: string; cutoffMs: number }
export type StudyRequest = Omit<StudyQuery, 'cutoffMs'> & { cutoffMs: number | 'now' };
export interface StudyValue {
  ref: FilingReference;
  version: string;
  period: string;
  published: string;
  page: number;
  field: string;
  value: string;
  unit: string;
}
export interface StudyCell {
  current?: StudyValue;
  previous?: StudyValue;
  issue?: 'period' | 'basis' | 'base' | 'ambiguous' | 'missing' | 'unavailable';
  rate?: number;
}
export type StudyPoint = { period: string } & Record<StudyField,StudyCell>;
export interface StudyRow { symbol: string; series: StudyPoint[]; cutoffMs?: number }
export interface Criterion { key: StudyField; op: '<' | '>'; limit: number }

/** Explicit, editable grammar. Never guess an operator from an unrecognised phrase. */
export function parseCriteria(text: string): Criterion[] {
  const result: Criterion[] = [];
  // Full-width digits, signs and % read like their half-width forms.
  const plain = text.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/−/g,'-');
  const aliases: [StudyField,RegExp][] = [
    ['balance',/合同负债|contract liabilities/i], ['cash',/销售收现|销售回款|sales receipts/i],
    ['operating',/经营现金流|经营活动现金流|operating cash flow/i],
    ['revenue',/营收|营业收入|revenue/i], ['profit',/净利润|net profit/i],
  ];
  for (const phrase of plain.split(/[、,。;]|并且|同时|且|\band\b/i)) {
    const fields = aliases.filter(([, pattern]) => pattern.test(phrase));
    // 负 outside 合同负债 turns a number or a direction around (负5%, 负增长).
    const ambiguous = /不|未|没有|或|(?<!合同)负|負|降幅|跌幅|以内|以下|以上|至少|至多|≥|≤|=|\b(?:not|no|never|or|without|minus|negative|at least|at most)\b|n['’]t\b/i;
    if (fields.length !== 1 || ambiguous.test(phrase)) return [];
    const key = fields[0][0];
    // “降低 10%” is a decline. “低于 10%” is an upper bound, with its own sign.
    const decline = /下降|降低|减少|下滑|\b(?:declin(?:e[ds]?|ing)|fall(?:s|ing)?|fell)\b/i.test(phrase);
    const lower = decline || /低于|小于|<|\bbelow\b/i.test(phrase);
    const higher = /增长|上升|增加|高于|大于|>|\b(?:above|grow(?:s|ing|th)?|grew|ris(?:es?|ing)|rose)\b/i.test(phrase);
    if (lower === higher || result.some(c => c.key === key)) return [];
    const values = [...phrase.matchAll(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)/g)];
    // Only a sign that touches the number belongs to it. “- 5%”, “--5%” and “–5%” are unreadable, not 5%.
    if (values.some(v => /[+\-‐-―﹢﹣]\s*$/.test(phrase.slice(0, v.index)))) return [];
    if (values.length > 1 || values.length && !/\d\s*%/.test(phrase)) return [];
    // “增长” alone means above 0%. A comparison or a % without a readable number is unfinished.
    const needsValue = /高于|大于|超过|低于|小于|[<>%]|百分|\b(?:above|below|more than|less than|exceed(?:s|ed|ing)?|percent)\b/i;
    if (!values.length && needsValue.test(phrase)) return [];
    const n = Number(values[0]?.[0] ?? 0);
    if (!Number.isFinite(n)) return [];
    result.push({ key, op: lower ? '<' : '>', limit: decline && n > 0 ? -n : n });
  }
  return result;
}
export function classify(point: StudyPoint, criteria: Criterion[]) {
  if (criteria.some(c => point[c.key].rate == null)) return 'missing';
  return criteria.every(({ key, op, limit }) => op === '<' ? point[key].rate! < limit : point[key].rate! > limit)
    ? 'match' : 'other';
}

export function quarterEnd(year: number, quarter: number) {
  return new Date(Date.UTC(year,quarter*3,0)).toISOString().slice(0,10);
}
