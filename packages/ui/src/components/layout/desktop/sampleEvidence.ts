// Local teaching material only. The model, market cache and real evidence store never receive these rows.
export const quarters = ['25Q2', '25Q3', '25Q4', '26Q1', '26Q2', '26Q3'];

function statement(amounts: number[], pointInTime: boolean) {
  // The four preceding quarters supply the prior-year column, including overlapping periods.
  return quarters.map((quarter, i) => {
    const previous = amounts[i];
    const current = amounts[i + 4];
    const yoy = Math.round((current - previous) / previous * 10000) / 100;
    const month = Number(quarter.at(-1)) * 3;
    const year = 2000 + Number(quarter.slice(0, 2));
    const period = (y: number) => pointInTime ? y + ' 年 ' + month + ' 月末' : y + ' 年 1–' + month + ' 月';
    return { quarter, previous, current, yoy, period: period(year), priorPeriod: period(year - 1) };
  });
}

export const evidence = {
  liability: {
    number: 1, title: '资产负债表', item: '合同负债', category: '流动负债',
    note: '这里比较两个期末的余额。合同负债减少，单凭这一项无法判断终端销量是否下降。',
    rows: statement([200, 250, 300, 200, 194, 230, 285, 166, 153.26, 156.4], true),
  },
  receipts: {
    number: 2, title: '现金流量表', item: '销售商品、提供劳务收到的现金', category: '经营活动现金流入',
    note: '这里比较年初至报告期末的累计收现。企业收现总额不能说明某个经销商是否按时打款。',
    rows: statement([300, 500, 700, 160, 309, 520, 707, 168, 321.36, 551.2], false),
  },
  review: {
    number: 3, title: '研究复核记录', item: '茅台的渠道回款', category: '研究档案',
    versions: [
      { version: 'v2', title: '原判断', sources: ['liability'], note: '预收款减少，推测经销商回款放缓、终端需求走弱。' },
      { version: 'v3', title: '本次复核', sources: ['liability', 'receipts'], note: '补入销售收现后，两项指标方向相反。暂缓对回款和终端需求的判断。' },
    ],
    gaps: ['经销商打款日期与约定账期', '渠道库存与批价', '终端销量'],
  },
} as const;

export type EvidenceId = keyof typeof evidence;
export const isEvidenceId = (id: string): id is EvidenceId => Object.hasOwn(evidence, id);
export const metrics = [
  { label: '合同负债', color: 'var(--ds-purple)', values: evidence.liability.rows.map(row => row.yoy) },
  { label: '销售收现', color: 'var(--ds-orange)', values: evidence.receipts.rows.map(row => row.yoy) },
];

export const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + '%';
const change = (id: 'liability' | 'receipts') => {
  const delta = evidence[id].rows.at(-1)!.yoy;
  return delta === 0 ? '同比持平' : '同比' + (delta > 0 ? '增长 ' : '下降 ') + Math.abs(delta) + '%';
};
export const liabilityChange = change('liability');
export const receiptsChange = change('receipts');

export type SampleClaim = { text: string; sources: EvidenceId[]; kind?: '判断' | '待核实' | '建议' };
interface Topic { question: string; match: RegExp; claims: SampleClaim[] }

export const questions: Topic[] = [
  {
    question: '新财报影响了哪两条判断？', match: /两条判断|哪些判断|判断变化|新财报/,
    claims: [
      { text: '需要重看“终端需求走弱”和“经销商回款放缓”两条判断。', sources: ['review'] },
      { text: '合同负债' + liabilityChange + '，', sources: ['liability'] },
      { text: '销售收现却' + receiptsChange + '。', sources: ['receipts'] },
      { kind: '判断', text: '这两条线索方向相反，目前还不能确认需求走弱。', sources: ['liability', 'receipts'] },
    ],
  },
  {
    question: '当时漏看了什么证据？', match: /遗漏|漏看|忽略|漏掉|少看|补看|漏查/,
    claims: [
      { text: '漏看了现金流量表。上次的 v2 判断只引用了资产负债表。', sources: ['review'] },
      { text: '补查后发现，“销售商品、提供劳务收到的现金”' + receiptsChange + '，', sources: ['receipts'] },
      { text: '而同期合同负债' + liabilityChange + '。', sources: ['liability'] },
      { kind: '判断', text: '仅凭预收款减少，还不能断定经销商回款放缓。', sources: ['liability', 'receipts'] },
    ],
  },
  {
    question: '经销商真的推迟打款了吗？', match: /经销商|打款|回款|账期/,
    claims: [
      { text: '目前无法确认。现金流量表显示的是企业整体收现，', sources: ['receipts'] },
      { text: '资产负债表列的是期末合同负债。', sources: ['liability'] },
      { kind: '待核实', text: '还缺经销商的约定账期和实际打款日期。', sources: ['review'] },
    ],
  },
  {
    question: '这两条曲线为什么会分开？', match: /曲线|背离|收现|负债|6\s*%|32\s*%|现金流|资产负债表/,
    claims: [
      { text: '合同负债是 9 月末的余额，' + liabilityChange + '。', sources: ['liability'] },
      { text: '销售收现是 1 至 9 月的累计流入，' + receiptsChange + '。', sources: ['receipts'] },
      { kind: '判断', text: '一项看期末，另一项看整个期间，变化方向可以不同。具体原因还需核实。', sources: ['liability', 'receipts'] },
    ],
  },
  {
    question: '下一次复核要看什么？', match: /下一|下次|复核|跟踪|核对/,
    claims: [
      { text: '先对照下期的合同负债', sources: ['liability'] },
      { text: '和销售收现，看看背离是否持续。', sources: ['receipts'] },
      { kind: '建议', text: '再核对渠道库存、批价和终端销量，补齐本次缺少的资料。', sources: ['review'] },
    ],
  },
  {
    question: '哪些地方还没有证据？', match: /缺|还没有|未核|无证据|库存|批价|销量|待核/,
    claims: [
      { text: '样例财报只记录了公司层面的合同负债', sources: ['liability'] },
      { text: '和销售收现。', sources: ['receipts'] },
      { kind: '待核实', text: '复核清单中还缺渠道库存、批价、终端销量，以及经销商打款日期与约定账期。', sources: ['review'] },
    ],
  },
];

export function answerFor(prompt: string): SampleClaim[] {
  const exact = questions.find(item => item.question === prompt);
  const match = exact ?? questions.find(item => item.match.test(prompt))
    ?? (/^(?:有|用的|什么|哪些)?(?:依据|证据|出处|来源)[呢吗？?]*$/.test(prompt) ? questions[1] : undefined);
  return match?.claims ?? [{ text: '这份离线案例没有足够的资料回答这个问题。可以问我“当时漏看了什么证据？”', sources: [] }];
}
