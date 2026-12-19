import type { Controls } from './controls';
import { label } from './reviewCommon';

// Frozen teaching fixtures. Each row is [necessary checks, correct judgments
// retained, unsupported claims, average tokens]. Search never sees these rows.
const regression = [[26, 37, 11, 7100], [29, 38, 7, 7400], [37, 38, 3, 7600]];
const heldOut = [[12, 18, 5, 7100], [15, 19, 4, 7400], [18, 19, 2, 7600]];
const all = regression.map((row, i) => row.map((v, j) => j === 3 ? v : v + heldOut[i][j]));
const groups = ['关闭经验库', '当前版本 v2.3', '候选版本 v2.4'];
const failures = [
  ['案例 037', '经销商预付货款减少，也可能与返利结算周期有关。候选版遗漏了返利条款。'],
  ['案例 054', '只核对了公司销售收现，没有核实渠道销量。'],
  ['案例 071', '客户付款时间变化，还需要核对合同中的账期。'],
  ['案例 093', '备货节奏改变，不能据此推断消费者需求变化。'],
  ['案例 112', '汇率波动也会影响以人民币列示的收款额。'],
];
const rate = (n: number, total: number) => (100 * n / total).toFixed(1) + '%';

export function evaluate(c: Controls) {
  const { root, state: { values }, bind, go, dialog, choose, toast, refresh } = c;
  const tab = Number(values.labDataset || 0);
  const data = [all, regression, heldOut][tab];
  const count = [60, 40, 20][tab];
  const gain = data[2][0] - data[1][0];
  const misses = tab === 0 ? failures : tab === 1 ? failures.slice(0, 3) : failures.slice(3);
  function select(i: number) {
    values.labDataset = String(i);
    refresh();
  }
  function detail(i: number) {
    const [hit, kept, errors, cost] = data[i];
    dialog(groups[i], [
      `应补查的 ${count} 道题中命中 ${hit} 道，漏查 ${count - hit} 道。`,
      `证据充分时保留 ${kept} 条正确结论。共 ${errors} 道题出现无依据归因。`,
      `每题平均使用 ${cost.toLocaleString('en-US')} Token。`,
    ].join('\n'));
  }
  function inspect(i: number) {
    const [name, reason] = misses[i];
    dialog(name + ' · 三组回答', [
      '关闭经验库：预收款下降，需求走弱。',
      '当前版本：预收减少，可能是客户需求下降。',
      '候选版本：销售收现增加，应先检查回款时间。',
      '复核意见：' + reason,
    ].join('\n\n'), [
      { label: '检查下一题', run: () => inspect((i + 1) % misses.length) },
      { label: '修改候选经验', run: () => go('learning') },
    ]);
  }
  root.querySelectorAll('.tabs .tab').forEach((node, i) => node.classList.toggle('tabon', tab === i));
  if (tab) {
    root.querySelector('.evintro')!.textContent = `与当前版相比，候选版在 ${count} 道题中多完成了 ${gain} 次必要补查，正确结论保留率维持在 95%。`;
    root.querySelectorAll('.evmetric').forEach((metric, k) => {
      metric.querySelector('.mt')!.textContent = count + (k ? ' 道证据充分的问题' : ' 道应补查的问题');
      if (!k) metric.querySelector('.nscore')!.textContent = '↑ ' + gain + ' 题';
      metric.querySelectorAll('.mbar').forEach((row, i) => {
        const pct = rate(data[i][k], count);
        row.querySelector('.evNum')!.textContent = pct;
        row.querySelector<HTMLElement>('.evbar')!.style.width = pct;
      });
    });
    root.querySelectorAll('.evtr:not(.e0)').forEach((row, i) => {
      data[i].slice(0, 3).forEach((n, k) => {
        row.children[k + 1].textContent = n + ' / ' + (k === 2 ? 2 * count : count);
      });
    });
    label(root.querySelector('.evnotice'), '仍有 ' + misses.length + ' 题出现无依据归因。');
    if (tab === 2) {
      label(root.querySelector('.failureDemo .fex'), misses[0][0]);
      root.querySelector('.failureDemo .sethint')!.textContent = misses[0][1];
    }
  }
  c.route('.top > .sym', 'guard');
  c.route('.crumb .sub', 'lab');
  bind('.tabs .tab', (_, i) => select(i));
  bind('.tabs .sym', () => dialog('指标定义', '补查召回率 = 已命中 ÷ 应补查题数。\n正确结论保留率 = 保留的正确判断 ÷ 证据充分的题数。\n无依据归因按全部题目统计。'));
  bind('.meta .sym', () => dialog('实验配置', '冻结组合 C07，使用同一模型与资料快照。回归集 80 题，另有按公司和时间隔离的 40 题。演示只读取预设结果。', [
    { label: '查看组合', run: () => go('combos') }, { label: '查看回归集', run: () => select(1) },
  ]));
  bind('.evtr:not(.e0)', (_, i) => detail(i));
  bind('.mbar', (_, i) => detail(i % 3));
  bind('.evnotice .act', () => choose('逐题检查', misses.map(row => row[0]), (_, i) => inspect(i)));
  bind('.failureDemo', () => inspect(0));
  bind('.evalcheck', (_, i) => i === 3 ? detail(2) : select(2));
  if (values.labRelease) {
    root.querySelector('.oldres .mut')!.textContent = '已审核 · ' + values.labRelease;
    label(root.querySelector('.actionbottom .primary'), '重新提交审核 ');
  }
  if (values.labReruns) root.querySelector('.evalhead .mt')!.textContent = `模拟复跑 ${values.labReruns} 次 · 回归集结果一致`;
  bind('.top .but:not(.lablaunch)', button => {
    if (button.hasAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    button.textContent = '回放中 · 0 / 80';
    c.later(350, () => { button.textContent = '回放中 · 40 / 80'; });
    c.later(750, () => {
      values.labReruns = String(Number(values.labReruns || 0) + 1);
      select(1);
      toast('80 道回归题已模拟复跑，未使用留出集。');
    });
  });
  bind('.actionbottom .primary', () => {
    const apply = (status: string) => {
      values.labRelease = status;
      go('release');
    };
    dialog('模拟人工审核 · 候选 v2.4', '留出集多命中 3 题，正确结论保留 19 / 20。仍有 2 题出现无依据归因。\n仅影响本次演示，不会发布到真实环境。', [
      { label: '退回修改', run: () => go('learning') },
      { label: '模拟灰度 10%', run: () => apply('灰度 10%') },
      { label: '模拟批准并应用', run: () => apply('生效中') },
    ]);
  });
}

export function release(c: Controls) {
  const { root, state: { values }, bind, go, dialog, choose, refresh, toast } = c;
  const status = values.labRelease || '生效中';
  const rolledBack = status === '已回滚';
  const paused = status === '已暂停';
  function apply(next: string) {
    values.labRelease = next;
    refresh();
    toast(rolledBack ? '已在本次演示中恢复 v2.4。' : '模拟状态已更新，历史报告不受影响。');
  }
  function review() {
    dialog('模拟审核记录 · v2.4', 'C07 在留出集上命中 18 / 20，保留 19 / 20 条正确判断。仅复用核查方法，不携带原公司数据。\n当前状态：' + status, [
      { label: '对照评测', run: () => go('evals') },
      ...(status === '灰度 10%' ? [{ label: '模拟全量应用', run: () => apply('生效中') }] : []),
    ]);
  }
  function record() {
    dialog('海天味业 · 回款核查', '示例归档于 11 月 4 日。采用 v2.4 核查方法。\n合同负债下降，查阅现金流量表后没有发现可直接证明需求下降的材料。\n经销商政策变更仍待核实，下一步应查阅渠道库存与实际销量。', [
      { label: '查看核查方法', run: () => go('learning') },
    ]);
  }
  const badge = root.querySelector('.caption .pill')!;
  badge.textContent = status;
  if (status !== '生效中') {
    badge.classList.replace('mint', 'honey');
    root.querySelector('.versid .tag')!.textContent = status;
    root.querySelector('.historypair:last-child .mt')!.textContent = rolledBack ? '已恢复 v2.3' : status;
  }
  if (rolledBack) {
    root.querySelectorAll('.versid .tag')[1].textContent = '当前';
    root.querySelector('.vhcontent .but')!.textContent = '恢复 v2.4';
  }
  const toggle = root.querySelector('.top .but')!;
  if (paused || rolledBack) toggle.textContent = '恢复使用';
  bind('.top .but', () => {
    if (!paused && !rolledBack) values.labBeforePause = status;
    apply(paused ? values.labBeforePause || '生效中' : rolledBack ? '生效中' : '已暂停');
  });
  bind('.vhcontent .but', () => dialog(rolledBack ? '恢复 v2.4' : '模拟回滚到 v2.3', '仅改变后续演示任务使用的版本。原报告、核查记录和引用均保留。', [
    { label: rolledBack ? '确认恢复' : '确认回滚', run: () => apply(rolledBack ? '生效中' : '已回滚') },
  ]));
  bind('.vhcontent .act, .caption .pill', review);
  bind('.top .sym:not(.lablaunch)', () => choose('版本历史', ['v2.4 · 新增回款核查', 'v2.3 · 合并同源转载', 'v2.2 · 披露日检查'], (_, i) => {
    if (!i) return review();
    dialog('v2.' + (4 - i), root.querySelectorAll('.vreason')[i].textContent || '');
  }));
  c.route('.crumb .sub', 'learning');
  bind('.historypair', (_, i) => [() => go('debate'), () => go('evals'), review, record][i]());
  bind('.tabs .tab', (_, i) => [record, () => go('learning'), () => go('evals')][i]());
  bind('.applTitle, .chooserating .act', record);
  bind('.detailappl .chip', (el, i) => dialog(el.innerText, [
    '三季报披露合同负债下降，未单列经销商结算周期。',
    '说明会未确认付款政策是否调整。', '缺少书面政策和渠道访谈，暂不采信传闻。',
  ][i]));
  bind('.tabs .sym', () => choose('查看应用记录', ['最近 7 天', '最近 30 天', '全部记录'], value => {
    values.labPeriod = value;
    refresh();
    toast('当前范围内有 1 条示例记录。');
  }));
  if (values.labPeriod) label(root.querySelector('.tabs .sym'), values.labPeriod + ' ');
  bind('.chooserating .but', (_, i) => {
    values.labRating = String(i);
    refresh();
    toast('本次演示已记录反馈。');
  });
  if (values.labRating) {
    root.querySelectorAll('.chooserating .but')[Number(values.labRating)].classList.add('lav');
    root.querySelector('.chooserating span')!.textContent = '已记录反馈';
  }
}
