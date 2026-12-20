import type { SameKeysAs } from '../keys.ts';
import type { demo as enDemo } from '../en-US/demo.ts';

/** 内置示例数据文案 — 凡展示示例数据处均配有「示例数据」徽标。 */
export const demo = {
  badge: '示例数据',
  hint: '这是用于预览工作台的内置样例，不代表你的实际持仓或实时行情。',
  about: '了解示例数据',
  realDataHint: '行情和投资组合会在数据源成功返回后自动切换为真实结果。修复连接或权限后，请刷新页面数据。',
  quotesUnavailable: '真实行情请求未成功，因此此区域暂时展示示例价格。',
  portfolioUnavailable: '账户数据请求未成功，因此此区域暂时展示示例投资组合。',
  portfolioPermission: '当前授权未包含账户数据读取权限。需要补充投资组合访问授权，才能显示真实持仓。',
  portfolioEmpty: '账户没有返回资产或持仓，当前金额属于示例投资组合。',
  eventsUnavailable: '此页面目前尚未接入真实日历数据源。这些事件仅用于展示排版，登录后也不会自动变成真实事件。',
  brief: {
    summary: '今天有 2 项内容需要你关注',
    quiet: '2 只监控标的未超过关注阈值。',
    riskTitle: '贵州茅台渠道回款风险',
    riskMessage: '若经销商回款放缓，经营现金流可能承压。可对照季报复核销售回款和合同负债。',
    rotationTitle: '恒瑞医药涨幅高于贵州茅台',
    rotationMessage: '两只自选股均上涨。可结合持仓权重，对比它们对组合收益的影响。',
  },
  events: {
    earningsName: '贵州茅台季度报告',
    earningsContent: '关注营业收入、经销商回款和经营现金流。',
    macroName: '中国居民消费价格指数（CPI）',
    macroContent: '关注居民消费价格的同比和环比变化。',
    fomcName: '贷款市场报价利率（LPR）公告',
    fomcContent: '关注 1 年期和 5 年期以上 LPR 的变化。',
  },
} satisfies SameKeysAs<typeof enDemo>;
