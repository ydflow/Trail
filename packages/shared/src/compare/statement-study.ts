import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { quarterEnd, studyFields, type StudyQuery, type StudyField, type StudyCell, type StudyPoint,
  type StudyValue } from '@finagent/core';
import { stock, reject } from '../filings/validation.ts';
import { locateFact, type FilingSource } from '../filings/facts.ts';
import { calculate, type Operand } from '../research/recalculation.ts';

const query = Type.Object({
  symbols: Type.Array(stock, { minItems: 1, maxItems: 50, uniqueItems: true }),
  period: Type.String({ pattern: '^20[0-9]{2}-(03-31|06-30|09-30|12-31)$' }),
  cutoffMs: Type.Union([Type.Integer({ minimum: 1 }), Type.Literal('now')]),
}, { additionalProperties: false });

export function validateStudy(input: unknown): StudyQuery {
  if (!Value.Check(query, input)) reject();
  // Renderer and main-process clocks can disagree even on the same machine.
  const now = Date.now();
  const cutoffMs = input.cutoffMs === 'now' ? now : input.cutoffMs;
  if (cutoffMs > now || cutoffMs < Date.parse(input.period+'T00:00:00+08:00')) reject();
  return { ...input, cutoffMs };
}

const fields: Record<StudyField,[string,string]> = {
  balance: ['资产负债表','合同负债'], cash: ['现金流量表','销售商品、提供劳务收到的现金'],
  operating: ['现金流量表','经营活动产生的现金流量净额'], revenue: ['利润表','营业收入'], profit: ['利润表','净利润'],
};
type Item = { value?: StudyValue & Operand; issue?: StudyCell['issue'] };
type Values = Partial<Record<StudyField,Item>>;

// Require an explicit consolidated statement, an identified current column and
// authoritative currency. An opening balance is never the prior year's quarter.
function extract(file: FilingSource): Values {
  const found: Values = {};
  let statement = '';
  const { document, segments } = file;
  for (let i=0; i<segments.length; i++) {
    const s = segments[i];
    const title = s.text.replace(/\s/g,'').replace(/^[一二三四五六七八九]+、/,'');
    if (s.kind === 'paragraph' && /(?:合并|母公司)(?:资产负债表|利润表|现金流量表)$/.test(title)) {
      statement = title;
      continue;
    }
    if (s.kind !== 'cell' || s.column !== 1 || s.manual) continue;
    const key = studyFields.find(k => '合并'+fields[k][0] === statement && fields[k][1] === title);
    if (!key) continue;
    if (found[key]) { found[key] = { issue: 'ambiguous' }; continue; }
    const candidates: (StudyValue & Operand)[] = [];
    let hasAmount = false;
    for (let j=i+1; j<segments.length; j++) {
      const cell = segments[j];
      if (cell.page !== s.page || cell.table !== s.table || cell.row !== s.row) break;
      if (!cell.text.trim()) continue;
      hasAmount = true;
      const ref = { documentId: document.id, segmentId: cell.id };
      const amount = locateFact(file,ref)?.numeric;
      if (!amount || amount.field !== title || (key === 'balance' ? amount.basis !== 'balance' :
          amount.basis !== 'ytd' && !(amount.basis === 'quarter' && amount.period.endsWith('-03-31')))) continue;
      candidates.push({ ...amount, basis: key === 'balance' ? 'balance' : 'ytd', ref, page: cell.page, published: document.published });
    }
    found[key] = candidates.length === 1 ? { value: candidates[0] } :
      { issue: candidates.length ? 'ambiguous' : hasAmount ? 'basis' : 'missing' };
  }
  return found;
}

export function buildSeries(symbol: string, files: FilingSource[], period: string): StudyPoint[] {
  const year = Number(period.slice(0,4)), quarter = Number(period.slice(5,7))/3;
  const matches = files.filter(f => f.document.symbol === symbol && f.document.period && f.document.period <= period);
  const replaced = new Set(matches.map(f => f.document.previousId));
  const periods = new Map<string,Values[]>();
  for (const file of matches) {
    if (replaced.has(file.document.id)) continue;
    const key = file.document.period!;
    const values = extract(file);
    periods.set(key,[...periods.get(key) ?? [],values]);
  }
  function lookup(at: string, key: StudyField): Item {
    const rows = periods.get(at);
    if (!rows) return { issue: 'period' };
    const candidates = rows.flatMap(row => row[key] ?? []);
    return candidates.length > 1 ? { issue: 'ambiguous' } : candidates[0] ?? { issue: 'missing' };
  }
  return Array.from({ length: 6 }, (_,i) => {
    const date = quarterEnd(year,quarter+i-5);
    const point = { period: date } as StudyPoint;
    for (const key of studyFields) {
      const a = lookup(date,key), b = lookup(quarterEnd(year-1,quarter+i-5),key);
      const cell: StudyCell = { current:a.value, previous:b.value };
      if (a.value && b.value) {
        const change = calculate('change',[a.value,b.value]);
        if (change.expected != null) cell.rate = Number(change.expected);
        else cell.issue = 'base';
      } else cell.issue = a.issue ?? b.issue;
      point[key] = cell;
    }
    return point;
  });
}
