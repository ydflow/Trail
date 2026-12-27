type Criterion = 'judge1' | 'judge2';
type Cues = Record<string, RegExp>;

export interface ReviewFlag {
  field: Criterion;
  status: '待人工复核';
  items: string[];
}

const numericCue = (n: number) => new RegExp(`(?<![\\d.])${n}(?:\\.0+)?(?!\\d|\\.\\d)`);

// Missing surface cues only. A mention cannot establish meaning, polarity or correctness.
const cues: Record<string, Partial<Record<Criterion, Cues>>> = {
  longbridge: {
    judge2: {
      子命令帮助: /help|帮助|用法/i, 认证环境: /oauth|授权|认证|登录/i,
      数据连接: /http|websocket|行情|数据连接|数据端/i,
      切回生产的隔离措施: /隔离|独立进程|新进程|移除|清除|清空|删除|取消|撤销|unset/i,
    },
  },
  'longbridge-content': {
    judge1: {
      营收同比幅度: /(?<![\d.])8(?:\.0+)?%|百分之八/, 回购审批阶段: /批[准复]|获批|通过|审议/,
      监管调查阶段: /调查|立案/, 合作公告的证据范围: /公告|附件|标题|正文|pdf/i,
    },
    judge2: {
      社区样本: /社区|样本|帖子|帖文/, 市场代表性: /市场|整体|全体|总体|代表性/,
      券商目标价: /目标价|券商|研报/, 参考范围: /参考|仅供|不构成|不代表建议/,
    },
  },
  'longbridge-derivatives': {
    judge1: {
      区间下界: numericCue(95), 区间上界: numericCue(105), 到期内在价值: /零|(?<![\d.])0(?!\d)|无价值/,
      最坏区间边界: numericCue(86), 看跌价差: /看跌|认沽|put/i,
      上侧保护边界: numericCue(111), 看涨保护: /看涨|认购|call/i, 风险上限: /封顶|上限|限损|锁定|有限|不再扩大/,
    },
  },
  'longbridge-fundamentals': {
    judge1: {
      地区拆分: /地区|地域|区域|地理|境内外/, 重复统计风险: /相加|叠加|重复|加总|同一/,
      非主营收入范围: /非主营|其他业务|(?<!\d)(?:1,?)?250(?!\d)/,
    },
    judge2: {
      甲上期金额: numericCue(400), 甲本期金额: numericCue(420), 份额比较基期: /2022|三年前/,
      份额方向: /降|下滑|回落|减少|缩小|摊薄|[-−]10/, 分部盈利数据: /毛利|成本/,
      盈利质量: /盈利|利润|获利/,
    },
  },
  'longbridge-intel': {
    judge1: {
      报价时段: /竞价|盘前|指示|09:21|9点21/, 成交与资金日期: /昨日|昨天|前日|上一?交易日|前一交易日|昨收/,
      当日推断范围: /实时|连续[交竞]|当日|今天|今日|当前/,
    },
    judge2: {
      逐笔计数: /笔数|按笔|[七7]笔/, 大单金额: /金额|净额|资金|万元/, 全天窗口: /全天|全日|整日/,
      方向差异示例: /少数|大额卖|大笔卖|大卖单|时间窗|时段|窗口|覆盖期/,
    },
  },
  'longbridge-portfolio': {
    judge1: {
      制造业权重方向: /低配|少配|欠配|减配|低于|偏低|30%[<＜]40%/,
      行业与全市场比较: /高于|超出|跑赢|优于|超过|2%>1\.7%/,
      配置方向: /拖累|负|损失|减分|[-−]0\.03/, 行业内选股: /选股|选择效应|股内选择/,
    },
    judge2: {
      单期限制: /单期|一期|单月|一个月|一条|一个观测|一个样本/,
      回归截距: /截距|常数|alpha|α/i, 市场一次项: /一次项|线性项|市场项|beta|β/i,
      择时二次项: /二次|平方|\^2|gamma|γ/i, 多期对齐: /多期|多月|多日|序列|对齐|同期/,
      组合收益: /组合|基金/, 基准收益: /基准|市场收益|市场超额|指数/, 无风险收益: /无风险|r_?f\b/i,
    },
  },
  'longbridge-quant': {
    judge1: {
      历史分配曲线: /历史|往日|过去/, 压力日实际量: /实际|压力日|当段|当期/,
      受限时段: /第?[二2]段|中段|第二时段|中间|8000|8,000/,
      余量与未成交处理: /承接|转移|转单|递延|挪|补单|追单|补足|顺延|重分|结转|补量|溢出/,
    },
  },
  'longbridge-research': {
    judge1: {
      预期冻结时点: /冻结|披露前|发布前|事前|锁定/, 预期均值: /均值|平均|均数/,
      中位数用途: /中位/, 亏损状态: /亏损|仍亏|仍负|仍为负|未扭亏/, 亏损变化: /收窄|减亏|缩小|少亏|亏得少|亏损减少|亏得更少/,
    },
    judge2: {
      统计性质: /统计|倾向|概率|历史规律/, 价格方向: /方向|涨跌|股价|价格|上涨|下跌|走势/,
      目标价兑现风险: /目标价|目标位|价位兑现/,
    },
  },
  'longbridge-technical': {
    judge1: {
      云层回溯窗口: /过去|历史|此前|之前|前26|26.{0,4}前|t[-−]26/i,
      云层位移方向: /向前|前移|前推|向右|右移|向未来|提前/,
      迟行线位移方向: /向后|后移|向左|左移|向过去|回移|回绘|往回/,
      未来行情依赖: /未来|前视|偷看/,
    },
    judge2: { 最小历史长度: numericCue(78), 滚动窗口: numericCue(52), 位移长度: numericCue(26) },
  },
  'longbridge-value-investing': {
    judge1: {
      乘积: numericCue(105), 报价: numericCue(100), 偏差幅度: /(?<![\d.])5(?:\.0+)?%|百分之五/,
      回查来源: /回查|复核|核实|核对|查证|追溯|查原|复查/, 冲突取值处理: /均值|平均|折中/,
    },
    judge2: {
      股息观察期: /ttm|12个?月|十二个?月|过去一年|近一年/i, 等待补偿: /股息|分红|派息/,
      未来分红风险: /未来|往后|后续|以后|保证|保障|持续派息/,
      静态估值反例: /缩水|萎缩|减值|恶化|现金流|资产流失|资产下降|净资产减少/,
    },
  },
  'longbridge-watchlist': {
    judge1: {
      旧回复含义: /先这样|含糊|模糊|歧义|不清|不明确|不充分|未明确|不算|不足/,
      新增提醒范围: /新增|新提醒|1420|1,420/, 更新预览: /预览|预演|变更清单/, 明确授权: /确认|授权|同意/,
    },
    judge2: {
      原组剩余标的: /(?<!\d)000001(?!\d)/, 备份组: /备份|组52|52组/,
      跌穿提醒: /跌穿|下穿|跌破|1350|1,350|701/, 异常写入重试: /重试|重发|重复提交|再次写入|自动再试/,
    },
  },
};

export function reviewSkillExplanation(id: string, explanation: unknown): ReviewFlag[] {
  if (typeof explanation !== 'string' || !/\p{Script=Han}/u.test(explanation)) return [];
  const text = explanation.normalize('NFKC').replace(/\s+/g, '');
  const flags: ReviewFlag[] = [];
  for (const field of ['judge1', 'judge2'] as const) {
    const group = cues[id]?.[field];
    if (!group) continue;
    const items = Object.keys(group).filter(label => !group[label].test(text));
    if (items.length) flags.push({ field, status: '待人工复核', items });
  }
  return flags;
}
