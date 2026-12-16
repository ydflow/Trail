import type { FilingReference } from './filings.ts';

export const studyFields = ['balance','cash','operating','revenue','profit'] as const;
export type StudyField = typeof studyFields[number];
export interface StudyQuery { symbols: string[]; period: string; cutoffMs: number }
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
export interface StudyRow { symbol: string; series: StudyPoint[] }
export interface Criterion { key: StudyField; op: '<' | '>'; limit: number }

/** Explicit, editable grammar. Never guess an operator from an unrecognised phrase. */
export function parseCriteria(text: string): Criterion[] {
  const result: Criterion[] = [];
  const aliases: [StudyField,RegExp][] = [
    ['balance',/合同负债|contract liabilities/i], ['cash',/销售收现|销售回款|sales receipts/i],
    ['operating',/经营现金流|经营活动现金流|operating cash flow/i],
    ['revenue',/营收|营业收入|revenue/i], ['profit',/净利润|net profit/i],
  ];
  for (const phrase of text.split(/[，、,。；;]|并且|同时|且|\band\b/i)) {
    const fields = aliases.filter(([, pattern]) => pattern.test(phrase));
    if (fields.length !== 1 || /不|未|至少|至多|≥|≤|=/.test(phrase)) return [];
    const key = fields[0][0];
    const lower = /下降|降低|减少|下滑|低于|小于|<|below|declin|fall/i.test(phrase);
    const higher = /增长|上升|增加|高于|大于|>|above|grow|ris/i.test(phrase);
    if (lower === higher || result.some(c => c.key === key)) return [];
    const values = phrase.replace(/−/g,'-').match(/[+-]?\d+(?:\.\d+)?/g) ?? [];
    if (values.length > 1 || values.length && !/\d\s*[%％]/.test(phrase)) return [];
    const n = Number(values[0] ?? 0);
    if (!Number.isFinite(n)) return [];
    result.push({ key, op: lower ? '<' : '>', limit: /下降|减少|下滑|fall|declin/i.test(phrase) && n > 0 ? -n : n });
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
