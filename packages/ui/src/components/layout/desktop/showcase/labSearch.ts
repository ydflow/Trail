import type { Controls } from './controls';
import { label } from './reviewCommon';

const rounds = [72.5, 75, 77.5, 82.5, 82.5, 87.5, 92.5, 92.5];
const variants = [
  { id: 'C07', search: 'SAG2', flow: '对照 + 反证', hits: 37, kept: 38, cost: 7600 },
  { id: 'C12', search: 'SAG2', flow: '全量并行', hits: 38, kept: 38, cost: 8410 },
  { id: 'C14', search: 'SAG2', flow: '仅反证', hits: 35, kept: 38, cost: 7460 },
  { id: 'C05', search: 'SAG2', flow: '仅补查', hits: 34, kept: 37, cost: 7250 },
  { id: 'C02', search: 'BM25', flow: '对照 + 反证', hits: 32, kept: 38, cost: 6890 },
  { id: 'v2.3', search: 'SAG2', flow: '固定流程', hits: 29, kept: 38, cost: 7400 },
];
const tokens = (cost: number) => cost.toLocaleString('en-US');

export function openFrozen(c: Controls) {
  c.state.values.labBudget = '7770';
  c.state.values.labCombo = 'C07';
  c.go('combos');
}

export function experiment(c: Controls) {
  const { bind, go, choose, dialog } = c;
  c.route('.labtop .primary, .crumb .sub', 'evals');
  bind('.labtabs .tab', (_, i) => go((['lab', 'combos', 'cov'] as const)[i]));
  bind('.labtabs .version', () => choose('查看实验记录', ['候选 v2.4 · C07', '当前 v2.3 · 固定流程'], (_, i) => {
    c.state.values.labCombo = i ? 'v2.3' : 'C07';
    if (c.page === 'combos') c.refresh();
    else go('combos');
  }));
  bind('.labtop > .sym', (_, i) => i
    ? dialog('留出集已锁定', '40 道独立题目只用于冻结候选后的评测，搜索和调参均不可读取题目。')
    : dialog('开发集 · 80 题', '40 道题需要补查，另有 40 道题已具备充分证据。不同候选在相同资料快照上比较。'));
  if (c.page === 'combos') return combinations(c);
  if (c.page === 'cov') return covariance(c);

  bind('.labtitle .but', (_, i) => go(i ? 'release' : 'learning'));
  bind('.goCard', (_, i) => i ? go(i === 1 ? 'cov' : 'evals') : openFrozen(c));
  bind('.labcell', (cell, i) => dialog(cell.firstElementChild!.textContent || '', [
    '入围组命中 37 / 40，相比当前版本多命中 8 题。', '入围组和当前版本均保留了 38 / 40 条正确结论。',
    '每题多用 200 Token，仍在上限 7,770 以内。', '跨权限读取、超截止日资料和题目泄漏均不允许进入候选。',
  ][i], [{ label: '查看代表组合', run: () => openFrozen(c) }]));
  bind('.gateRow', (row, i) => {
    const remaining = [64, 58, 42, 7, 1];
    dialog(row.querySelector('b')!.innerText, `${row.querySelector('.mt')!.textContent}。\n${remaining[i]} 个候选 → ${remaining[i + 1]} 个候选。`, [
      { label: '查看代表组合', run: () => openFrozen(c) },
    ]);
  });
  function inspect(i: number) {
    dialog('第 ' + (i + 1) + ' 代', `应补查题命中 ${Math.round(rounds[i] * .4)} / 40。开发题会反复使用，不能据此判断独立表现。`, [
      { label: '查看独立评测', run: () => go('evals') },
    ]);
  }
  const names = rounds.map((r, i) => `第 ${i + 1} 代 · ${r}%`);
  bind('.evoplot > svg', () => choose('查看每代入围策略', names, (_, i) => inspect(i)), '查看各代召回率');
  c.root.querySelector('.evoplot circle[r="10"]')?.setAttribute('pointer-events', 'none');
  c.root.querySelectorAll('.evoplot circle:not([r="10"])').forEach((dot, i) => {
    c.on(dot, () => inspect(i), names[i]);
    c.on(dot.previousElementSibling, () => inspect(i), names[i]);
  });
}

function combinations(c: Controls) {
  const { root, state: { values }, bind, go, choose, dialog, refresh } = c;
  const budget = Number(values.labBudget || 7770);
  const rank = (a: typeof variants[number], b: typeof variants[number]) => b.hits - a.hits || a.cost - b.cost;
  const eligible = variants.filter(row => row.cost <= budget && row.kept >= 38 && row.id !== 'v2.3').sort(rank);
  const winner = eligible[0];
  const selected = variants.find(row => row.id === values.labCombo) || winner;
  if (selected.id !== 'C07') label(root.querySelector('.labtabs .version'),
    selected.id === 'v2.3' ? '当前 v2.3 ' : '试算 ' + selected.id + ' ');
  const order = ['按选择顺序', '按补查命中', '按成本升序'];
  const rows = variants.slice();
  if (values.labOrder === '1') rows.sort(rank);
  if (values.labOrder === '2') rows.sort((a, b) => a.cost - b.cost);
  function select(id: string) {
    values.labCombo = id;
    refresh();
  }
  const status = (row: typeof selected) => row.id === 'v2.3' ? '基线'
    : row.cost > budget ? '超预算' : row === winner ? '入围' : row.kept < 38 ? '保留不足' : '备选';
  root.querySelectorAll<HTMLElement>('.crow:not(.blockhead)').forEach((row, i) => {
    const v = rows[i];
    const data = [v.id, v.search, v.flow, v.hits + ' / 40', v.kept + ' / 40', tokens(v.cost)];
    data.forEach((value, k) => { row.children[k].textContent = value; });
    const tag = row.querySelector('.tag')!;
    tag.textContent = status(v);
    tag.classList.toggle('honey', v.cost > budget);
    tag.classList.toggle('lav', v === winner);
    row.classList.toggle('block0', v === selected);
    row.classList.toggle('block1', v.cost > budget);
    row.setAttribute('aria-pressed', String(v === selected));
    c.on(row, () => select(v.id));
  });
  label(root.querySelector('.combotable .sym'), order[Number(values.labOrder || 0)]);
  bind('.combotable .sym', () => choose('组合排序', order, (_, i) => {
    values.labOrder = String(i);
    refresh();
  }));
  bind('.labtitle .sym', () => choose('试算每题 Token 上限 · 至少保留 38 题', ['7,000', '7,770 · 原实验', '8,500'], (_, i) => {
    values.labBudget = String([7000, 7770, 8500][i]);
    values.labCombo = '';
    refresh();
  }));
  const scatter = root.querySelector('.cbplot > svg')!;
  const x = 55 + (budget - 6600) * .165;
  const maxLine = scatter.querySelector('line[stroke="#d69452"]')!;
  maxLine.setAttribute('x1', String(x));
  maxLine.setAttribute('x2', String(x));
  scatter.querySelector('rect')!.setAttribute('width', String(x - 55));
  const limit = scatter.querySelector('text[fill="#bd7930"]')!;
  limit.setAttribute('x', String(x + 6));
  limit.textContent = '上限 ' + tokens(budget);
  scatter.querySelectorAll('circle:not([r="12"])').forEach((point, i) => {
    const v = variants[i];
    const color = v.id === 'v2.3' ? '#414050' : v === winner ? '#7941cb' : v.cost > budget ? '#d28943' : '#a193bc';
    const text = point.nextElementSibling!;
    point.setAttribute('r', v === winner ? '6.5' : '5.6');
    point.setAttribute('fill', color);
    text.setAttribute('fill', color);
    c.on(point, () => select(v.id), '选择 ' + v.id);
    c.on(text, () => select(v.id), '切换到组合 ' + v.id);
    if (variants[i] === selected) {
      const halo = scatter.querySelector('circle[r="12"]')!;
      halo.setAttribute('cx', point.getAttribute('cx')!);
      halo.setAttribute('cy', point.getAttribute('cy')!);
    }
  });
  root.querySelector('.chainBox .labhead b')!.textContent = selected.id;
  const chip = root.querySelector('.chainBox .tag')!;
  chip.textContent = status(selected);
  chip.classList.toggle('mint', selected === winner);
  chip.classList.toggle('honey', selected.cost > budget);
  if (selected !== variants[0] || budget !== 7770) {
    root.querySelector('.chainBox .labhead .mt')!.textContent = '开发集 · ' + selected.hits + ' / 40 题命中';
    const nodes = root.querySelectorAll('.cnode b');
    nodes[1].textContent = selected.search === 'SAG2' ? 'SAG2 多跳' : 'BM25';
    nodes[2].textContent = selected.flow;
    root.querySelector('.cbdecision .labhead b')!.textContent = '条件试算 · ' + winner.id + ' 入围';
    root.querySelector('.cbdecision .cbtxt')!.textContent =
      `预算 ${tokens(budget)}，至少保留 38 题。符合条件的 ${eligible.length} 组中，${winner.id} 命中 ${winner.hits} 题。原实验仍冻结 C07。`;
  }
  bind('.cnode', (node, i) => dialog(node.innerText, [
    '从原始报表提取数字，再对照上期与当期口径。', selected.search === 'SAG2' ? '沿原表、附注和说明会逐层补查。' : '只使用关键词匹配。',
    selected.flow + '，保留了 ' + selected.kept + ' / 40 条正确结论。', '固定推理模型，所有成本来自离线示例，不调用在线模型。',
  ][i]));
  bind('.labtitle .but', () => {
    go('cov');
    if (selected.id !== 'C07' || budget !== 7770) c.toast('连续调参只回放原实验中冻结的 C07。');
  });
  c.route('.cbdecision .act', 'lab');
}

function covariance(c: Controls) {
  const { root, state: { values }, bind, choose, dialog, refresh } = c;
  const params = ['证据门槛', '扩词权重', '首轮预算', '反证预留'];
  const [matrix, cloud] = Array.from(root.querySelectorAll('.cxbox > svg'));
  const generation = Number(values.labGeneration || 8);
  const selected = Number(values.labPair || 3);
  const a = Math.floor(selected / 4), b = selected % 4;
  const [matrixFoot, chartFoot] = Array.from(root.querySelectorAll('.cxfoot'));
  const cells = matrix.querySelectorAll('rect[width="90"]');
  let association = 0;
  cells.forEach((cell, i) => {
    const x = Math.floor(i / 4), y = i % 4;
    const focus = (a === x && b === y) || (a === y && b === x);
    const text = cell.nextElementSibling!;
    // The first seven frames are illustrative interpolations from an
    // uncorrelated starting point to the reference matrix at generation 8.
    const final = Number(text.textContent!.replace('−', '-'));
    const start = x === y ? 1 : 0;
    const value = start + (final - start) * generation / 8;
    text.textContent = value.toFixed(Math.abs(value) < .005 ? 3 : 2).replace('-', '−');
    cell.setAttribute('fill-opacity', String(.06 + .84 * Math.abs(value)));
    text.setAttribute('fill', value > .62 ? 'white' : value < 0 ? '#744218' : '#432468');
    text.setAttribute('pointer-events', 'none');
    cell.setAttribute('stroke', focus ? '#c98234' : 'none');
    text.setAttribute('font-weight', focus ? '665' : '560');
    c.on(cell, () => {
      values.labPair = String(i);
      refresh();
    }, params[x] + ' × ' + params[y] + ' ' + text.textContent);
    if (!focus || i !== selected) return;
    matrixFoot.querySelector('b')!.textContent = params[a] + ' × ' + params[b];
    matrixFoot.querySelector('.tag')!.textContent = text.textContent;
    association = value;
    matrixFoot.querySelector('.tag')!.classList.toggle('honey', value < 0);
    matrixFoot.querySelector('.tag')!.classList.toggle('lav', value >= 0);
    if (selected !== 3) label(chartFoot, a === b
      ? '对角线表示该参数的搜索方差。右图保留门槛和反证预留的示例。'
      : '模拟搜索中，两项参数倾向' + (value < 0 ? '反向' : '同向') + '变化。');
  });
  bind('.cxfoot', (_, i) => dialog(i ? '两项参数的搜索范围' : '标准化参数空间',
    i ? '紫色点是试验参数，椭圆标出搜索范围。降低门槛会纳入更多材料，需要留出额外预算检查反例。'
      : '对角线是各参数的方差。其他格子表示联动方向，负值表示一增一减，不代表实际效果提升。'));
  c.on(root.querySelector('.labtitle .but'), () => openFrozen(c));
  const gen = root.querySelectorAll('.labtitle .but')[1];
  c.on(gen, () => choose('回放连续参数搜索', rounds.map((_, i) => '第 ' + (i + 1) + ' 代'), (_, i) => {
    values.labGeneration = String(i + 1);
    refresh();
  }));
  label(gen, '第 ' + generation + ' 代 / 8 ');
  if (generation !== 8) root.querySelector('.cxbox .labhead .mt')!.textContent = '第 ' + generation + ' 代 · 模拟回放';
  label(root.querySelectorAll('.cxbox .lableg')[1], '第 ' + generation + ' 代');
  // Each mirrored pair shares a projection. A diagonal cell describes a
  // single variance, so keep the original pair on the right for context.
  const h = a === b ? 0 : Math.min(a, b);
  const v = a === b ? 3 : Math.max(a, b);
  const first = [67, 44, 60, 22];
  const last = [55, 48, 54, 29];
  const centre = (k: number) => first[k] + (last[k] - first[k]) * generation / 8;
  const fmt = (k: number, n: number) => k > 1 ? Math.round(n) + '%' : (n / 100).toFixed(2);
  const low = [0, 30, 40, 10][v];
  const left = h === 1 ? 20 : 30;
  const x = (n: number) => 70 + 460 * (n - left) / 60;
  const y = (n: number) => 246 - (n - low) * 6.8;
  // The original chart uses a horizontal scale from 0.30 to 0.90.
  const originalX = (n: number) => 70 + 460 * (n - 30) / 60;
  const cx = x(centre(h)), cy = y(centre(v));
  const valuesLabel = (data: number[]) => params[h] + ' ' + fmt(h, data[h]) + '，' + params[v] + ' ' + fmt(v, data[v]);
  if (h !== 0 || v !== 3 || generation !== 8) {
    cloud.querySelector('text[x="8"]')!.textContent = params[v] + ' ↑';
    cloud.querySelector('text[x="531"]')!.textContent = params[h] + ' →';
    cloud.querySelectorAll('text[x="57"]').forEach((el, i) => { el.textContent = fmt(v, low + 10 * i); });
    cloud.querySelectorAll('text[y="269"]').forEach((el, i) => { el.textContent = fmt(h, left + 10 * i); });
    const tilt = a === b ? 20 * generation / 8 : -20 * association / .51;
    const move = `translate(${cx - originalX(55)} ${cy - 116.8}) rotate(${tilt - 20} ${originalX(55)} 116.8)`;
    cloud.querySelectorAll('ellipse:not(:first-of-type), circle:not([fill="#a39aae"])').forEach(el => {
      el.setAttribute('transform', move + ' ' + (el.getAttribute('transform') || ''));
    });
    const offset = `translate(${x(first[h]) - originalX(67)} ${y(first[v]) - 164.4})`;
    cloud.querySelectorAll('ellipse:first-of-type, circle[fill="#a39aae"], text:last-child').forEach(el => el.setAttribute('transform', offset));
    const marker = cloud.querySelector('line[stroke="#8656c4"]')!;
    marker.setAttribute('x1', String(cx));
    marker.setAttribute('x2', String(cx));
    marker.setAttribute('y1', String(cy - 9));
    const tag = cloud.querySelector('rect')!;
    tag.setAttribute('transform', `translate(${cx - originalX(55)} 0)`);
    const caption = tag.nextElementSibling!;
    caption.setAttribute('transform', `translate(${cx - originalX(55)} 0)`);
    caption.textContent = `第 ${generation} 代　${fmt(h, centre(h))} / ${fmt(v, centre(v))}`;
  }
  c.on(cloud, () => dialog('第 ' + generation + ' 代 · 搜索中心',
    '初始值：' + valuesLabel(first) + '。\n当前值：' + valuesLabel(first.map((_, k) => centre(k))) +
    '。\n紫色散点展示本代尝试的参数组合，模拟搜索不会修改原始策略。', [
      { label: generation === 8 ? '回到第 1 代' : '下一代', run: () => { values.labGeneration = String(generation % 8 + 1); refresh(); } },
    ]), '查看本代搜索中心');
  bind('.cxresult', el => dialog(el.firstElementChild!.textContent || '', el.innerText + '\n在相同预算下各重复 5 次。完整协方差仅比固定参数提高 0.5 个百分点，低于跨次波动。'));
  c.route('.cxdecision .act', 'lab');
}
