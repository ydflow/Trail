import type { CheckSource, FactBasis, FilingDocument, FilingReference, FilingSegment } from '@finagent/core';
import { decimal, yuanFactor, type Operand } from '../research/recalculation.ts';

export interface FilingSource {
  version: string;
  document: FilingDocument;
  segments: FilingSegment[];
}

const compact = (text: string) => text.replace(/\s+/g, '');
const balances = /^(?:合同负债|合同资产|存货|货币资金|应收账款|应付账款|预收款项|资产总计|负债合计|其他应收款|其他应付款|流动资产合计|流动负债合计|归属于上市公司股东的所有者权益)$/;
const flows = /^(?:营业收入|营业总收入|营业成本|营业利润|利润总额|净利润|归属于上市公司股东的净利润|归属于母公司股东的净利润|销售商品、提供劳务收到的现金|经营活动产生的现金流量净额|研发费用|销售费用|管理费用|财务费用)$/;

function basisOf(field: string, header: string, period: string, title: string): FactBasis | undefined {
  const [year, month, day] = period.split('-').map(Number);
  if (balances.test(field)) {
    if (header === year + '年' + month + '月' + day + '日' || /^(?:本报告期末|期末余额)$/.test(header)) return 'balance';
  } else if (flows.test(field)) {
    if (/^年初至报告期末(?:金额)?$/.test(header)) return 'ytd';
    if (header === '本报告期' && title.includes('第' + '一二三四'[month / 3 - 1] + '季度')) return 'quarter';
    if (header === year + '年第' + '一二三四'[month / 3 - 1] + '季度') return 'quarter';
    if (header === year + '年前三季度（1-9月）' && month === 9) return 'ytd';
    if (header === year + '年度' && month === 12) return 'ytd';
  }
}

/** A page break can reset the row counter. Require an actual first-row period
 * header in the same column, and never carry it across a new statement. */
export function locateFact(file: FilingSource, ref: FilingReference): (CheckSource & { numeric?: Operand }) | undefined {
  const { document, segments, version } = file;
  if (document.id !== ref.documentId) return;
  const at = segments.findIndex(s => s.id === ref.segmentId);
  const s = segments[at];
  if (!s) return;
  const { page, printedPage, column, row, table } = s;
  const { period = '', symbol, published } = document;
  const location = { ref, version, page, printedPage, table, row, column, period, symbol, published };
  const field = compact(segments.find(i => i.kind === 'cell' && i.page === page && i.table === table &&
    i.row === row && i.column === 1)?.text ?? '').replace(/^[一二三四五六七八九]+、/, '');
  const source = { ...location, field: field || 'PDF' };
  if (!period || s.kind !== 'cell' || !column || column <= 1 || !row || s.manual ||
      !s.unit || !yuanFactor(s.unit) || decimal(s.text.trim()) === undefined) return source;

  let heading: FilingSegment | undefined;
  let currency: string | undefined;
  let unit: string | undefined;
  for (let i = at - 1; i >= 0; i--) {
    const item = segments[i];
    if (page - item.page > 8) break;
    const text = compact(item.text);
    if (item.kind === 'cell' && item.column === column && item.row === 1 && !heading &&
        (item.page !== page || item.table === table) && decimal(text) === undefined) heading = item;
    if (item.kind !== 'paragraph') continue;
    if (/(?:合并|母公司)(?:资产负债表|利润表|现金流量表)$/.test(text)) break;
    const c = /币种[:：](人民币|CNY|[^\s]+)/.exec(text);
    const u = /(?:^|[^制])单位[:：](人民币)?(亿元|万元|千元|元)(?![／/每])/.exec(text);
    if (/(?:^|[^制])单位[:：]/.test(text) && (unit || !u)) break;
    if (c && !currency) currency = c[1];
    if (u) {
      unit = u[2];
      currency ??= u[1];
    }
    if (currency && unit) break;
  }
  if (!heading || unit !== s.unit || (currency !== '人民币' && currency !== 'CNY')) return source;
  const basis = basisOf(field, compact(heading.text), period, compact(segments[0]?.text ?? ''));
  if (!basis) return source;
  const numeric: Operand = { field, symbol, period, basis, value: s.text.trim(), unit, currency: 'CNY', version };
  return { ...location, ...numeric, numeric };
}
