/** Only this closed vocabulary may leave the owner-specific library. */
export interface MethodRecipe {
  trigger: 'demand' | 'terms' | 'channel';
  target: 'settlement' | 'revenue';
  skip: 'numeric' | 'confirmed' | 'direct';
  counter: 'timing' | 'mix';
}
export interface MethodOrigin {
  reportId: string;
  symbol: string;
  kind: 'probe' | 'verdict' | 'failure' | 'correction';
  failures: Array<'missing' | 'unavailable' | 'withdrawn' | 'discarded' | 'inconclusive'>;
}
export interface MethodVersion {
  id: string;
  family: string;
  parent?: string;
  version: number;
  createdAt: number;
  recipe: MethodRecipe;
  origin?: MethodOrigin;
  state: 'draft' | 'approved' | 'archived' | 'expired' | 'superseded';
}
export type MethodCommand =
  | { action: 'list' }
  | { action: 'extract'; reportId: string; from: 'probe' | 'verdict' }
  | { action: 'save'; parent?: string; recipe: MethodRecipe }
  | { action: 'archive' | 'revoke' | 'delete'; id: string };

export function matchMethod(rule: MethodRecipe, question: string) {
  const q = question.trim();
  if (!/为何|为什[么麽]|原因|归因|导致|说明|反映|意味|是否|影响|能否|解释|因为|源于|缘何/.test(q) ||
    /多少|几元|列出|余额为几|仅查|只查/.test(q) && !/为何|归因|原因|导致|说明|解释/.test(q)) return 'numeric';
  if (rule.skip === 'confirmed' && /已确认|已披露|已证实|已有原文/.test(q) ||
    rule.skip === 'direct' && /直营|直销/.test(q)) return 'exception';
  const demand = /需求|销量|动销|终端|销售下滑/.test(q);
  const terms = /付款条件|结算|打款|预付比例|付款期限/.test(q);
  const channel = /合同负债|预收|经销商|渠道|消费品|白酒|食品|乳品|家电/.test(q);
  const hit = rule.trigger === 'channel' ? channel && (terms || demand)
    : rule.trigger === 'demand' ? demand && channel : terms;
  return hit ? 'match' : 'unrelated';
}
