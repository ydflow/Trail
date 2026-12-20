import type { Controls } from './controls';
import { all, label, one, positions, setting, stock } from './marketData';
import { signed } from '../sampleEvidence';

const allocations = [
  { name: '示例组合', weights: [26, 22, 18, 14, 12] },
  { name: '均衡组合', weights: [17, 17, 17, 17, 17] },
  { name: '稳健组合', weights: [12, 9, 15, 5, 9] },
];

export function holding(c: Controls) {
  const { values } = c.state;
  const account = allocations[+(values.marketAccount || 0)];
  // The presets are shared across visits. Only edit a copy for this simulation.
  const weights = values.marketWeights ? values.marketWeights.split(',').map(Number) : [...account.weights];
  const cash = 100 - weights.reduce((sum, w) => sum + w, 0);
  const order = weights.map((_, i) => i).sort((a,b) => weights[b] - weights[a]);
  const top = order.slice(0, 3).reduce((sum, i) => sum + weights[i], 0);
  const hidden = !!values.marketHidden;
  const show = (n: number) => hidden ? '•••' : n + '%';
  const load = (index: number) => {
    delete values.marketWeights;
    values.marketShock = '-10';
    values.marketScenario = '0';
    setting(c, 'marketAccount', String(index));
  };
  const choose = () => c.choose('切换模拟组合', allocations.map(p => p.name), (_, i) => load(i));
  c.on(one(c, '.pickaccount'), choose);
  label(one(c, '.pickaccount'), values.marketWeights ? '模拟调仓' : account.name);
  const tools = all(c, '.holdingmode .widehead .sym');
  c.on(tools[0], () => c.dialog('导入示例持仓', '仅演示本地模拟组合，不读取账户或文件。选择组合将替换本次模拟。', allocations.map((p, i) => ({
    label: p.name, run: () => load(i),
  }))));
  c.on(tools[1], () => setting(c, 'marketHidden', hidden ? '' : '1'));
  if (hidden) label(tools[1], '显示金额');
  label(one(c, '.askctx'), (values.marketWeights ? '模拟调仓' : account.name) + ' · 5 只证券');

  const weightAlert = Number(values.marketAlert);
  const alertText = () => {
    const names = positions.filter((_, i) => weights[i] >= weightAlert).map(s => s.name).join('、');
    return (names ? names + '达到 ' : '暂无持仓达到 ') + weightAlert + '% 的权重阈值。';
  };
  const adjust = (i: number) => {
    if (hidden) return c.toast('请先显示金额。');
    const cap = cash + weights[i];
    c.edit(positions[i].name + ' · 模拟持仓权重（1–' + cap + '%）', String(weights[i]), input => {
      const n = Number(input);
      if (!Number.isInteger(n) || n < 1 || n > cap) return c.toast('请输入 1 至 ' + cap + ' 的整数，增减部分由现金补足。');
      weights[i] = n;
      setting(c, 'marketWeights', weights.join(','));
      if (weightAlert) c.toast(alertText());
    });
  };
  const rebalance = () => c.choose('模拟调仓 · 从现金增减', positions.map(s => s.name), (_, i) => adjust(i));
  c.bind('.allpositions .pTitle .ico', rebalance, '模拟调仓');
  c.bind('.exposure .pTitle .ico', () => c.dialog('管理模拟组合', '调仓仅影响当前演示，现金随仓位变化。', [
    { label: '模拟调仓', run: rebalance }, { label: '恢复原组合', run: () => load(allocations.indexOf(account)) },
  ]), '组合操作');

  const ring = one(c, '.allocbody > svg');
  const legend = all(c, '.cleg');
  let offset = 0;
  all(c, '.allocbody circle').forEach((sector, i) => {
    const n = [...weights, cash][i];
    const width = hidden ? 100 / 6 : n;
    sector.setAttribute('stroke-dasharray', Math.max(0, width - .48) + ' ' + (100 - width + .48));
    sector.setAttribute('stroke-dashoffset', String(-offset));
    sector.style.display = width ? '' : 'none';
    offset += width;
    legend[i].querySelector('b')!.textContent = show(n);
    const action = () => i < positions.length ? stock(c, positions[i]) : rebalance();
    c.on(sector, action, positions[i]?.name ?? '现金');
    c.on(legend[i], action);
  });
  ring.querySelector('text:last-child')!.textContent = show(100 - cash);
  one(c, '.conc b').textContent = show(top);
  if (order[0] !== 0 || values.marketWeights || account !== allocations[0]) {
    one(c, '.explainpos').textContent = order.slice(0,3).map(i => positions[i].name).join('、') + '可在右侧一起模拟波动。';
  }
  if (weightAlert && !hidden) one(c, '.explainpos').textContent = alertText();
  const open = (page: 'report' | 'rev') => {
    c.state.company = '贵州茅台';
    c.go(page);
  };
  c.bind('.pLink', () => open('report'));
  const rows = all(c, '.posdetail');
  rows.forEach((row, i) => {
    c.on(row, () => stock(c, positions[i]), '查看' + positions[i].name);
    const cell = row.querySelector('.pos3')!;
    label(cell, show(weights[i]));
    cell.querySelector<HTMLElement>('.posfill')!.style.width = hidden ? '0' : weights[i] / Math.max(30, ...weights) * 100 + '%';
    c.on(cell, () => adjust(i), '调整' + positions[i].name + '权重');
    if (i === 0) c.on(row.querySelector('.pos4 .pill'), () => open('rev'));
  });
  if (values.marketAscending) {
    order.reverse();
    one(c, '.poshead .pos3').textContent = '持仓权重 ↑';
  }
  const grid = one(c, '.allpositions');
  order.forEach(i => grid.append(rows[i]));
  c.bind('.poshead .pos3', () => setting(c, 'marketAscending', values.marketAscending ? '' : '1'));
  const scenario = Number(values.marketScenario || 0);
  const multi = scenario === positions.length;
  const weight = multi ? top : weights[scenario];
  const name = multi ? '前三大持仓' : positions[scenario].name;
  const select = () => c.choose('模拟波动', [...positions.map(s => s.name), '前三大持仓同时波动'], (_, i) =>
    setting(c, 'marketScenario', String(i)));
  c.bind('.expActions .but', (_, i) => i ? open('rev') : select());
  c.bind('.scenario .pn, .scnval', select);
  c.bind('.holdchat .pick', (_, i) => {
    if (!i) return setting(c, 'marketScenario', String(positions.length));
    c.edit('权重提醒阈值（1–100%，输入 0 取消）', values.marketAlert || '25', value => {
      const n = Number(value);
      if (!value.trim() || !Number.isInteger(n) || n < 0 || n > 100) return c.toast('请输入 0 至 100 之间的整数。');
      setting(c, 'marketAlert', String(n));
      c.toast(n ? '已在本次演示设置 ' + n + '% 的权重提醒。' : '已取消权重提醒。');
    });
  });
  one(c, '.scenario .pn b').textContent = multi ? '多只持仓压力测试' : '单一持仓压力测试';
  one(c, '.scnval span').textContent = name;
  const slider = one(c, '.scnslider');
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '-20';
  range.max = '20';
  range.value = values.marketShock ?? '-10';
  range.setAttribute('aria-label', name + '模拟涨跌幅');
  // Native range input supplies keyboard and screen reader semantics.
  Object.assign(range.style, { width: '100%', height: '24px', margin: '0', position: 'absolute', top: '-9px', opacity: '0', cursor: 'pointer' });
  range.onfocus = () => slider.style.outline = '2px solid #bda5ed';
  range.onblur = () => slider.style.outline = '';
  const track = document.createElement('div');
  Object.assign(track.style, { position: 'absolute', inset: '0', zIndex: '1', borderRadius: '4px', pointerEvents: 'none' });
  slider.append(track, range);
  slider.querySelector('span')!.style.pointerEvents = 'none';
  function update(initial = false) {
    const shock = Number(range.value);
    const pct = (shock + 20) * 2.5;
    const impact = weight * shock / 100;
    const result = (impact > 0 ? '+' : impact < 0 ? '−' : '') + Math.abs(impact).toFixed(2) + '%';
    values.marketShock = range.value;
    track.style.background = 'linear-gradient(to right,#eeeaf3 ' + Math.min(pct, 50) + '%,#a471e1 ' + Math.min(pct, 50) + '% ' +
      Math.max(pct, 50) + '%,#eeeaf3 ' + Math.max(pct, 50) + '%)';
    slider.querySelector('span')!.style.left = pct + '%';
    const total = one(c, '.scnend b');
    total.textContent = hidden ? '•••' : result;
    total.style.color = impact > 0 ? '#d85249' : '#159277';
    one(c, '.scnval b').textContent = signed(shock);
    one(c, '.scnexpr').textContent = hidden ? '已隐藏' : weight + '% × (' + signed(shock) + ') = ' + result;
    if (initial && !hidden && !multi && scenario === 0 && shock === -10 && weight === 26) return;
    one(c, '.holdchat .bubble').textContent = '如果' + name + '波动 ' + signed(shock) + '，组合会怎样？';
    const paragraphs = all(c, '.holdchat .para');
    paragraphs[0].textContent = hidden ? '金额已隐藏。' : '其余持仓、汇率和现金余额不变时，组合变动约 ' + result + '。';
    paragraphs[1].textContent = multi ? '前三大持仓按相同比例波动，其他持仓不变。' : '仅估算' + name + '这只持仓的影响。';
  }
  range.oninput = () => update();
  update(true);
}
