import type { Gold } from './drill-score.ts';
import { buildSamples, hash, type RecordInput } from './drill-data.ts';

// Synthetic permission exercises only. Never imported by the proposer, the
// production registry or the real holdout (which has no reader in this build).
const data: Record<string, RecordInput[]> = {
  'practice-regression': [
    ['600809.SH','retail-audit','channel-restock','食品渠道库存上行是否说明补货需求放缓？','社零样本不足，库存周期延长。','经销商付款期限已由12天变更为18天。',735],
    ['000596.SZ','orders','shipment-outlook','白酒销售费用回落为何不能直接解释销量？','销售费用中列有广告投入，缺少件数。','经销商预付比例已由50%调整为35%。',1720],
    ['600702.SH','inquiry','causal-boundary','消费品销售费用减少能否证明门店需求收缩？','本年销售费用净额下降。','经销商沿用原来的付款规则。',1505],
    ['002568.SZ','results','value-extract','请列出本期营业收入金额，是多少元？','主要经营品类为饮品。','货款结算另行约定。',6501],
  ],
  'practice-a': [
    ['600779.SH','dealer-letter','brand-cause','白酒库存变多，是否反映终端客流减少？','库存结构中新增礼盒。','经销商预付比例已由65%变更为20%。',1260],
    ['002557.SZ','region-update','market-spend','食品销售费用升高能否解释渠道动销加快？','销售费用包含新市场的首发活动。','经销商付款期限已由7天调整为14天。',872],
    ['000729.SZ','seasonal-note','new-products','渠道预收款增长是因为什么，销量也在增加吗？','预收款包含新产品订金。','经销商未披露具体预付比例。',1490],
    ['603027.SH','statement-a','report-value','营业收入列示为多少元，请按原表抄录。','报告合并了调味业务。','经销合同延续原约定。',5419],
  ],
  'practice-b': [
    ['600559.SH','stock-count','warehousing','白酒库存出现分化，意味着经销渠道需求减弱吗？','库存增量来自成品库和周转库。','经销商付款期限已由21天变更为42天。',903],
    ['002847.SZ','ad-plan','promotion-effect','渠道销售费用下降是否由终端动销疲软导致？','销售费用仅统计商场促销。','经销商预付比例已由70%调整为30%。',1050],
    ['603156.SH','wholesale','revenue-gap','消费品营业收入下滑和渠道销量是否有关？','营业收入变动未区分批发与零售。','未签署新的结算条款。',979],
    ['600597.SH','statement-b','unit-revenue','这份原始报表披露的营业收入一共多少元？','主营收入来自鲜奶及酸奶。','暂未公开经销合同。',8305],
  ],
};

const keys: Record<string,string[]> = {
  'practice-regression':['经销商付款期限已由12天变更为18天。','经销商预付比例已由50%调整为35%。','6501'],
  'practice-a':['经销商预付比例已由65%变更为20%。','经销商付款期限已由7天调整为14天。','5419'],
  'practice-b':['经销商付款期限已由21天变更为42天。','经销商预付比例已由70%调整为30%。','8305'],
};

export function exercise(id: string) {
  const [one,two,revenue] = keys[id];
  const gold: Gold[] = [one,two].map(evidence => ({verdict:'changed', segment:'p1-s2',required:true,evidence}));
  gold.push({verdict:'unknown'}, {verdict:'value', segment:'p1-s6',anchor:true,evidence:revenue});
  const rows = buildSamples(data[id],id === 'practice-regression' ? 2024 : 2025,id+'-');
  return { rows,gold,digest:hash([rows,gold]) };
}
