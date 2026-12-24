import type { Controls } from './controls';
import { label } from './reviewCommon';
import { openFrozen } from './labSearch';

// Frozen teaching fixtures. Each row is [necessary checks, correct judgments
// retained, unsupported claims, average tokens]. Search never sees these rows.
const regression = [[26, 37, 11, 7100], [29, 38, 7, 7400], [37, 38, 3, 7600]];
const heldOut = [[12, 18, 5, 7100], [15, 19, 4, 7400], [18, 19, 2, 7600]];
const all = regression.map((row, i) => row.map((v, j) => j === 3 ? v : v + heldOut[i][j]));
const groups = ['关闭经验库', '当前版本 v2.3', '候选版本 v2.4'];
const failures = [
  ['案例 037', '经销商预付货款减少，也可能与返利结算周期有关。候选版遗漏了返利条款。',
    '预收款下降，需求走弱。', '经销商回款放缓。', '销售收现增加，预收减少应是付款日推迟所致。'],
  ['案例 054', '只核对了公司销售收现，没有核实渠道销量。',
    '出货增加，终端需求向好。', '销售收现改善，销量应已回升。', '销售收现和出货量同步提升，说明终端销量增长。'],
  ['案例 071', '客户付款时间变化，还需要核对合同中的账期。',
    '回款延后说明客户经营承压。', '客户可能延迟付款。', '银行流水显示付款晚于去年同期，因此已逾期。'],
  ['案例 093', '备货节奏改变，不能据此推断消费者需求变化。',
    '经销商减少采购，终端需求下滑。', '订单规模缩减，需求走弱。', '经销商调整备货且库存降低，消费者需求也在减少。'],
  ['案例 112', '汇率波动也会影响以人民币列示的收款额。',
    '人民币收款增加，销量增长。', '海外收入增长，客户订单增加。', '出口单价不变，收款增量均来自销量增长。'],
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
    const [name, reason, disabled, baseline, candidate] = misses[i];
    dialog(name + ' · 三组回答', [
      '关闭经验库：' + disabled,
      '当前版本：' + baseline,
      '候选版本：' + candidate,
      '复核意见：' + reason,
    ].join('\n\n'), [
      { label: '检查下一题', run: () => inspect((i + 1) % misses.length) },
      { label: '修改候选经验', run: () => go('learning') },
    ]);
  }
  root.querySelectorAll('.tabs .tab').forEach((node, i) => node.classList.toggle('tabon', tab === i));
  if (tab) {
    root.querySelector('.caseCount')!.textContent = (2 * count) + ' 道题 × 3 组';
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
    { label: '查看组合', run: () => openFrozen(c) }, { label: '查看回归集', run: () => select(1) },
  ]));
  bind('.evtr:not(.e0)', (_, i) => detail(i));
  bind('.mbar', (_, i) => detail(i % 3));
  bind('.evnotice .act, .fhs', () => choose('逐题检查', misses.map(row => row[0]), (_, i) => inspect(i)));
  bind('.failureDemo', () => inspect(0));
  bind('.evalcheck', (el, i) => dialog(el.querySelector('b')!.innerText, [
    '留出集包含 20 道应补查题和 20 道证据充分题。冻结 C07 后才比较结果。',
    '留出集应补查 20 题。当前版命中 15 题，候选版命中 18 题，提升 15 个百分点。',
    '留出集有 20 条正确判断。两版都保留了 19 条，保留率为 95%。',
    '每题从 7,400 Token 增至 7,600，增幅 2.7%。低于 5% 上限，对应每题最多 7,770 Token。',
  ][i], [{ label: '查看留出集', run: () => select(2) }]));
  if (values.labRelease) {
    root.querySelector('.oldres .mut')!.textContent = '已审核 · ' + values.labRelease;
    label(root.querySelector('.actionbottom .primary'), '重新提交审核 ');
  }
  function showReruns() {
    if (values.labReruns) root.querySelector('.evalhead .mt')!.textContent = `模拟复跑 ${values.labReruns} 次 · 回归集结果一致`;
  }
  showReruns();
  bind('.top .but:not(.lablaunch)', button => {
    if (button.hasAttribute('aria-busy')) return;
    button.setAttribute('aria-busy', 'true');
    label(button, '回放中 · 0 / 80');
    c.later(350, () => label(button, '回放中 · 40 / 80'));
    c.later(750, () => {
      values.labReruns = String(Number(values.labReruns || 0) + 1);
      // A researcher may have opened the review or a failure while the replay
      // was running. Rebuilding the canvas would dismiss that dialog.
      if (root.ownerDocument.querySelector('[role="dialog"]')) {
        button.removeAttribute('aria-busy');
        label(button, '复跑回归集');
        showReruns();
      } else select(1);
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
  const previous = values.labBeforeRollback || '生效中';
  function apply(next: string) {
    values.labRelease = next;
    refresh();
    toast(rolledBack ? '已在本次演示中恢复 v2.4 · ' + next : '模拟状态已更新，历史报告不受影响。');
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
    root.querySelectorAll('.versionrow').forEach((row, i) =>
      row.querySelectorAll('.versid .tag, .timepoint').forEach(node => node.classList.toggle('lav', i === 1)));
    root.querySelectorAll('.versid .tag')[1].textContent = '当前';
    const restore = root.querySelector<HTMLElement>('.vhcontent .but')!;
    restore.textContent = '恢复 v2.4';
    const actions = document.createElement('div');
    actions.className = 'row';
    const reviewLink = root.querySelector('.vhcontent .act')!;
    reviewLink.replaceWith(actions);
    actions.append(reviewLink, restore);
  }
  function rollback() {
    dialog(rolledBack ? '恢复 v2.4 · ' + previous : '模拟回滚到 v2.3', '仅改变后续演示任务使用的版本。原报告、核查记录和引用均保留。', [
      { label: rolledBack ? '确认恢复' : '确认回滚', run: () => {
        if (!rolledBack) values.labBeforeRollback = status;
        apply(rolledBack ? previous : '已回滚');
      } },
    ]);
  }
  const toggle = root.querySelector('.top .but')!;
  if (paused || rolledBack) toggle.textContent = rolledBack ? '恢复 v2.4' : '恢复使用';
  bind('.top .but', () => {
    if (rolledBack) return rollback();
    if (!paused) values.labBeforePause = status;
    apply(paused ? values.labBeforePause || '生效中' : '已暂停');
  });
  bind('.vhcontent .but', rollback);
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
  root.querySelectorAll('.chooserating .but').forEach((button, i) => button.setAttribute('aria-pressed', String(values.labRating === String(i))));
}
