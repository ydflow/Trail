import { createHash } from 'node:crypto';
import type { DrillSet, FilingSegment } from '@finagent/core';
import { isMainlandStockSymbol } from '@finagent/core';
import type { FilingSource } from '../filings/facts.ts';
import { visibleFrom } from '../filings/validation.ts';

export const hash = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
export const datasets = {
  development: 'channel-dev-v1',
  regression: 'channel-regression-v1',
  sealed: { state: 'sealed', id: 'independent-holdout', readable: false },
} as const;

// Invented disclosures for mechanics tests only. No gold labels or holdout loader here.
export type RecordInput = [symbol: string, event: string, template: string, question: string, context: string, clause: string, revenue: number];
const development: RecordInput[] = [
  ['600887.SH', 'dairy-annual', 'inventory-demand', '消费品库存增加能否说明需求走弱？', '乳品库存增加，尚无零售量资料。', '经销商付款期限已由15天调整为30天。', 1250],
  ['000858.SZ', 'spirits-note', 'distribution-volume', '渠道销售费用为何增加，销量能解释吗？', '销售费用增加，动销口径未统一。', '经销商预付比例已由60%变更为45%。', 2040],
  ['000333.SZ', 'appliance-letter', 'advance-policy', '合同负债波动是否源于经销商付款条件变化？', '合同负债有所波动。', '经销商付款期限已由30天调整为45天。', 915],
  ['600600.SH', 'beer-brief', 'terminal-evidence', '白酒以外的食品渠道动销是否导致库存变动？', '本期库存平稳，分渠道数据未列出。', '经销商预付比例未发生变化。', 870],
  ['002304.SZ', 'retailer-terms', 'proposal-vs-fact', '预收款项减少，是否已经变更付款条件？', '预收款项减少。', '拟调整经销商付款期限，尚未决定。', 410],
  ['600690.SH', 'annual-revenue', 'exact-sales', '年度营业收入是多少元？', '本年主营业务继续。', '经销商付款期限已由10天变更为15天。', 6780],
  ['002032.SZ', 'small-appliance', 'reported-duration', '付款期限是否已调整，请核对条款原文。', '销售模式维持不变。', '经销商付款期限已由20天调整为40天。', 503],
  ['000895.SZ', 'meat-balance', 'direct-exception', '直营食品合同负债是否反映终端需求？', '合同负债减少，本期新开门店。', '部分门店采用月度结算方式。', 1740],
];
const regression: RecordInput[] = [
  ['603288.SH', 'seasoning-annual', 'replenishment-cause', '渠道存货攀升能说明终端补货放慢吗？', '期末存货上升，未统计终端补货。', '经销商预付比例已由75%调整为40%。', 1920],
  ['000651.SZ', 'aircon-reply', 'sellout-cash', '家电销售收现回落是否意味着动销承压？', '本期销售收现回落，终端统计缺失。', '经销商付款期限已由20天变更为55天。', 3660],
  ['002714.SZ', 'farm-payment', 'dealer-remit', '经销商打款为何延后，预收款是否受结算影响？', '预收款减少，未披露因果。', '经销商预付比例已由80%变更为50%。', 625],
  ['600872.SH', 'sauce-outlets', 'discount-effect', '食品营业收入减少是否因为销量下降？', '当年营业收入减少，细分销量未列出。', '付款期限由双方按订单另行协商。', 1440],
  ['000568.SZ', 'spirit-contract', 'pending-settlement', '结算安排准备调整，能否认定合同负债已受影响？', '合同负债在期末有所增加。', '经销商预付比例计划由90%调整为55%。', 3060],
  ['600132.SH', 'brewery-income', 'statement-line', '仅查利润表中本期营收的数值。', '主营业务为生产销售。', '货款根据协议分批结清。', 8620],
  ['002508.SZ', 'kitchen-distribution', 'advance-change', '经销商预付比例变更是否有直接依据？', '家电销售通过多种渠道。', '经销商预付比例已由30%变更为25%。', 2560],
  ['603517.SH', 'snack-outlets', 'franchise-delivery', '直销渠道销售下滑能否归因于需求变化？', '部分地区销售下滑，未给出原因。', '供货方未调整结算方式。', 930],
];

export interface Sample {
  id: string; symbol: string; cutoff: string; event: string; template: string; question: string; file: FilingSource;
}
export function samples(set: DrillSet): Sample[] {
  if (set !== 'development' && set !== 'regression') throw Error('Dataset is sealed');
  const year = set === 'development' ? 2022 : 2024;
  return buildSamples(set === 'development' ? development : regression, year, set === 'development' ? 'D' : 'R');
}

export function buildSamples(rows: RecordInput[], year: number, prefix: string): Sample[] {
  return rows.map(([symbol, event, template, question, text, term, amount], i) => {
    const id = prefix + (i + 1);
    const digest = hash([symbol, year, event, text, term, amount]);
    const docId = digest.slice(0, 32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
    const segments: FilingSegment[] = [text, term, '单位：元 币种：人民币', year + ' 年度',
      '营业收入', String(amount), '销售商品、提供劳务收到的现金', String(amount - 37)].map((line, n) => ({
      text: line, id: 'p1-s' + (n + 1), page: 1, paragraph: n + 1, bounds: { x: 0, y: n / 10, width: 1, height: .1 },
      kind: n < 3 ? 'paragraph' : 'cell',
      ...(n >= 3 && { table: 1, row: Math.floor(n / 2), column: n % 2 + 1, ...(n > 3 && n % 2 && { unit: '元' }) }),
    }));
    const published = (year + 1) + '-04-' + (10 + i);
    const document = {
      id: docId, name: event, symbol, period: year + '-12-31', published,
      importedAt: visibleFrom(published), hash: digest, pageCount: 1, segmentCount: segments.length, warnings: [],
      source: 'local' as const, access: 'local-only' as const, bytes: Buffer.byteLength(JSON.stringify(segments)),
    };
    return { id, symbol, question, cutoff: (year + 1) + '-05-01', event, template, file: { document, version: digest, segments } };
  });
}

function shingles(text: string) {
  const q = text.normalize('NFKC').toLowerCase().replace(/\d+(?:\.s[hz])?|[^\p{L}]/gu, '');
  return new Set(Array.from(q.slice(1), (_, i) => q.slice(i, i + 2)));
}
export function similar(a: string, b: string) {
  const x = shingles(a), y = shingles(b);
  const shared = [...x].filter(pair => y.has(pair)).length;
  return !x.size || !y.size || 2 * shared / (x.size + y.size) >= .78;
}

// Split on the issuer, disclosure, time window and template, then check the actual text.
export function checkIsolation(dev: Sample[], regression: Sample[]) {
  const all = [...dev, ...regression];
  if (!dev.length || !regression.length || new Set(all.map(s => s.id)).size !== all.length) throw Error('duplicate');
  for (const a of all) {
    const doc = a.file.document;
    if (!isMainlandStockSymbol(a.symbol) || a.symbol !== doc.symbol) throw Error('company');
    if (!Number.isFinite(visibleFrom(a.cutoff)) || !Number.isFinite(visibleFrom(doc.published)) ||
      visibleFrom(doc.published) > visibleFrom(a.cutoff) || !doc.period || doc.period > doc.published) throw Error('future');
  }
  for (const a of dev) for (const b of regression) {
    if (a.symbol === b.symbol) throw Error('company');
    if (a.cutoff >= b.file.document.period! || a.file.document.published >= b.file.document.published) throw Error('time');
    if (a.event === b.event || a.file.version === b.file.version) throw Error('event');
    if (a.template === b.template) throw Error('template');
    if (similar(a.question, b.question) || similar(a.file.segments[0].text, b.file.segments[0].text)) throw Error('duplicate');
  }
}
