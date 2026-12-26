import { createHash } from 'node:crypto';
import type { DisclosurePoint, TrackingSpec, TrackingTrial } from '@finagent/core';
import { locateFact, type FilingSource } from '../filings/facts.ts';
import { calculate, decimal, yuanFactor } from './recalculation.ts';
import { dealerAmendment } from './probe.ts';

// English direction words must stand alone: "Update" is not "up" and "surprise" is not "rise". A digit may follow ("up10%").
const DOWN = /下调|下降|减少|缩短|下滑|(?<![a-z])(?:fall(?:s|en|ing)?|fell|decreas\w*|down(?:wards?|turn|tick|trend)?)(?![a-z])/i;
const UP = /上调|增加|上升|增长|延长|(?<![a-z])(?:ris(?:e|es|en|ing)|rose|increas\w*|up(?:wards?|turn|tick|trend|swing)?)(?![a-z])/i;
// "Set up", "sign me up", "follow up", "heads-up" and "up to date" say nothing about direction.
const PHRASES = /\b(?:set(?:s|ting)?|sign(?:s|ed|ing)?|follow(?:s|ed|ing)?|heads)(?:\s+me)?[\s-]+up\b|\bup[\s-]+to[\s-]+date\b/gi;

const QUANTITY = /(?<![\d.])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)[\s-]*([%％]|个百分点|percent(?:age points?)?|points?|天|days?)/gi;
// A day count next to these words is how long to watch, not how much the value changes.
const WINDOW_BEFORE = /(?:未来|接下来|今后|往后|(?:观察|跟踪)期?|(?<![a-z])(?:within|for|next|coming|following)(?:\s+the)?(?:\s+(?:next|coming|following))?)\s*$/i;
const WINDOW_AFTER = /^\s*(?:的?观察|的?跟踪|之内|以内|内|from now)/i;
// Days that already passed are no watch window, also when "内" follows them.
const PAST = /(?:过去|此前|之前|以前|近)的?\s*$|(?<![a-z])(?:past|last|previous)\s*$/i;
// A number right before this one: "5-10%", "5 to 10%", "5或10%".
const RANGE = /\d\s*(?:(?:[%％天]\s*)?(?:[-–~～到至]|to)|[或和、]|or|and)\s*$/i;
const MINUS = /[-−－]\s*$/;

/** Splits the numbers of a condition into its threshold and its watch window; undefined when a number fits neither. */
function quantities(query: string, field: TrackingSpec['field']): Pick<TrackingSpec, 'threshold'> & { days?: number } | undefined {
  const thresholds = new Set<number>(), windows = new Set<number>();
  for (const found of query.matchAll(QUANTITY)) {
    const value = Number(found[1]!.replaceAll(',', ''));
    const before = query.slice(0, found.index), after = query.slice(found.index + found[0].length);
    const inDays = /天|day/i.test(found[2]!);
    if (RANGE.test(before) || MINUS.test(before) || (inDays && PAST.test(before))) return;
    if (inDays && (WINDOW_BEFORE.test(before) || WINDOW_AFTER.test(after))) windows.add(value);
    else if (field === 'method' || inDays !== (field === 'deadline')) return;
    else thresholds.add(value);
  }
  if (thresholds.size > 1 || windows.size > 1) return;
  const [threshold = 0] = thresholds, [days] = windows;
  if (threshold > 10000 || (days !== undefined && (!Number.isInteger(days) || days < 1 || days > 365))) return;
  return { threshold, ...(days !== undefined && { days }) };
}

export function parseCondition(query: string): Partial<TrackingSpec> | undefined {
  if (/不提醒|不要|取消|never|disable/i.test(query)) return;
  const field = /合同负债|contract liabilit/i.test(query) ? 'balance'
    : /结算方式|settlement method/i.test(query) ? 'method'
    : /期限|due date|deadline|payment period/i.test(query) ? 'deadline'
    : /预付|付款条件|经销商付款|结算条款|advance|prepay/i.test(query) ? 'advance' : undefined;
  if (!field) return;
  const amounts = quantities(query, field);
  if (!amounts) return;
  const wording = query.replace(PHRASES, ' ');
  return { field, ...amounts, direction: field === 'method' ? 'changed' : DOWN.test(wording) ? 'down'
    : UP.test(wording) ? 'up' : 'changed',
    cadence: /每周|周五|week/i.test(query) ? 'week' : /每天|每日|daily/i.test(query) ? 'day' : 'arrival' };
}

export function matches(spec: TrackingSpec, from: bigint, to: bigint) {
  const delta = to - from;
  if (delta === 0n || (spec.direction === 'up' && delta < 0n) || (spec.direction === 'down' && delta > 0n)) return false;
  const distance = delta < 0n ? -delta : delta;
  const threshold = decimal(String(spec.threshold));
  if (threshold == null) return false;
  if (spec.field !== 'balance') return distance * 100000000n >= threshold;
  if (from <= 0n) return spec.threshold === 0;
  return distance * 100n * 100000000n >= from * threshold;
}

export function trial(spec: TrackingSpec): TrackingTrial[] {
  if (spec.field === 'method') return [{ result: 'hit', from: '先款后货', to: '月结' },
    { result: 'duplicate' }, { result: 'unrelated' }];
  const from = spec.field === 'deadline' ? 60 : spec.field === 'balance' ? 30 : 40;
  const to = spec.field === 'deadline' ? 30 : spec.field === 'balance' ? 20 : 30;
  const seen = new Set<string>();
  return [true, true, false].map(relevant => {
    if (!relevant) return { result: 'unrelated' };
    const key = fingerprint(spec.field, '', BigInt(from), BigInt(to));
    const duplicate = seen.has(key);
    seen.add(key);
    return { from, to, result: duplicate ? 'duplicate' : matches(spec, BigInt(from), BigInt(to)) ? 'hit' : 'outside' };
  });
}

export const hash = (parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const fingerprint = (field: string, period: string, old: bigint, value: bigint) =>
  hash([field, period, String(old), String(value)]);
export interface Observation {
  point: DisclosurePoint;
  amount: bigint;
  from?: number | string;
  code: string;
}

export function observation(file: FilingSource, field: TrackingSpec['field']): Observation | undefined {
  const { document: doc, segments, version } = file;
  const common = { version, published: doc.published, period: doc.period };
  if (field !== 'balance') {
    for (const row of segments) {
      if (!row.text.replace(/\s/g,'').includes('经销商')) continue;
      const ref = { documentId: doc.id, segmentId: row.id };
      if (field === 'method') {
        if (row.manual || row.kind !== 'paragraph') continue;
        const modes = '(先款后货|先货后款|款到发货|货到付款|月结|现款现货|赊销)';
        const change = new RegExp('^(?:本公司|公司)?经销商结算方式已由'+modes+'(?:调整|变更)为'+modes+'[。.]?$')
          .exec(row.text.replace(/\s+/g,''));
        if (!change || change[1] === change[2]) continue;
        return { point: { ...common, ref, page: row.page, value: change[2]!, unit: '' },
          from: change[1]!, amount: 0n, code: hash([field,change[1],change[2]]) };
      }
      const term = dealerAmendment(file, ref);
      if (term?.field !== field) continue;
      return { point: { ...common, ref, page: row.page, value: String(term.to), unit: field === 'advance' ? '%' : '天' },
        from: term.from, amount: BigInt(term.to), code: fingerprint(field, '', BigInt(term.from), BigInt(term.to)) };
    }
    return;
  }
  // Never compare a parent-company schedule with consolidated balances.
  let parent = false;
  for (const [i, row] of segments.entries()) {
    const text = row.text.replace(/\s/g, '');
    if (text.includes('母公司资产负债表')) parent = true;
    if (text.includes('合并资产负债表')) parent = false;
    if (parent || row.kind !== 'cell' || row.column !== 1 || text !== '合同负债' || row.manual) continue;
    for (const cell of segments.slice(i+1, i+8)) {
      if (cell.page !== row.page || cell.table !== row.table || cell.row !== row.row) break;
      const ref = { documentId: doc.id, segmentId: cell.id };
      const fact = locateFact(file, ref)?.numeric;
      if (fact?.field !== '合同负债' || fact.basis !== 'balance') continue;
      const value = calculate('amount', [fact]);
      const raw = decimal(fact.value);
      const factor = yuanFactor(fact.unit);
      if (value.status !== 'supported' || !value.expected || raw == null || !factor) continue;
      const amount = raw * factor;
      return { point: { ...common, ref, page: row.page, value: value.expected, unit: '亿元' },
        amount, code: fingerprint(field, fact.period, 0n, amount) };
    }
  }
}
