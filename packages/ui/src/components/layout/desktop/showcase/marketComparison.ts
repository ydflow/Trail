import type { Controls } from './controls';
import { quarters, signed } from '../sampleEvidence';
import { all, companies, financials, label, namesToCompanies, one, periods, setting, stock, type Company } from './marketData';

interface Metric {
  label: string;
  note: string;
  unit: string;
  values: (item: Company) => number[];
}

const changes: Metric[] = [
  { label: '合同负债同比', note: '各季末余额', unit: '%', values: s => s.liability },
  { label: '销售收现同比', note: '年初至各季末累计', unit: '%', values: s => s.receipts },
];
function sample(label: string, note: string, base: number, unit = '%'): Metric {
  return {
    label, note, unit,
    values: s => s.receipts.map((v, i) => Math.round((base + v / 3 + Math.abs(s.liability[i]) / 2) * 10) / 10),
  };
}
const measures = [
  changes,
  [sample('毛利率', '季度口径', 32), sample('净利率', '季度口径', 12)],
  [sample('市盈率', '滚动十二个月', 14, ' 倍'), sample('市净率', '最近一期净资产', 1, ' 倍')],
  [sample('经销收入占比', '模拟估计值', 49), sample('平均回款周期', '模拟估计值', 22, ' 天')],
];
const colors = ['#8350d1', '#318fac', '#d77d38'];

function plot(container: HTMLElement, items: Company[], metric: Metric, end: number) {
  const data = items.map(s => metric.values(s).slice(0, end + 1));
  const min = Math.min(0, ...data.flat());
  const max = Math.max(0, ...data.flat());
  const step = Math.max(1, Math.ceil((max - min) / 4));
  const x = (i: number) => 41 + i * 273 / end;
  const y = (value: number) => 141 - 129 * (value - min) / (4 * step);
  container.querySelector('b')!.textContent = metric.label;
  container.querySelector('.small')!.textContent = metric.note;
  const svg = container.querySelector('svg')!;
  svg.replaceChildren();
  function draw(type: string, attributes: Record<string, string | number>, content = '') {
    const node = document.createElementNS('http://www.w3.org/2000/svg', type);
    Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value)));
    node.textContent = content;
    svg.append(node);
    return node;
  }
  for (let i = 0; i <= 4; i++) {
    const value = min + i * step;
    const offset = y(value);
    draw('line', { x1: 37, x2: 328, y1: offset, y2: offset, stroke: '#eae7ef', 'stroke-dasharray': '3 3' });
    draw('text', { x: 30, y: offset + 4, fill: '#8a8491', 'font-size': 11, 'text-anchor': 'end' }, String(value));
  }
  quarters.slice(0, end + 1).forEach((quarter, i) => {
    draw('text', { x: x(i), y: 169, fill: '#817d88', 'font-size': 12, 'text-anchor': 'middle' }, quarter);
  });
  data.forEach((series, j) => {
    const stroke = colors[j];
    draw('polyline', { points: series.map((v, i) => x(i) + ',' + y(v)).join(' '), stroke, 'stroke-width': 2.3, fill: 'none' });
    series.forEach((v, i) => {
      const point = draw('circle', { cx: x(i), cy: y(v), r: 4, stroke, fill: i === end ? stroke : 'white' });
      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = items[j].name + ' · ' + quarters[i] + ' · ' + v + metric.unit;
      point.append(title);
    });
  });
  // Similar values share an endpoint. Separate the labels without moving the data.
  const ends = data.map((series, i) => ({ value: series[end], fill: colors[i] })).sort((a, b) => b.value - a.value);
  let next = 12;
  ends.forEach(({ value, fill }, i) => {
    const top = Math.min(141 - (ends.length - i - 1) * 14, Math.max(next, y(value)));
    if (top !== y(value)) draw('line', { x1: 318, x2: 324, y1: y(value), y2: top, stroke: fill });
    draw('text', { x: 325, y: top + 4, fill, 'font-size': 12 }, value + metric.unit);
    next = top + 14;
  });
}

export function comparison(c: Controls) {
  const { values } = c.state;
  const items = namesToCompanies(values.marketPair || '贵州茅台,海天味业');
  const period = +(values.marketPeriod || 0);
  const end = 5 - period;
  const tab = +(values.marketTab || 0);
  const metrics = measures[tab];
  const names = items.map(s => s.name).join(' + ');
  const tabs = all(c, '.comparemode .tab');
  const chips = all(c, '.comparelist .selectname');
  const add = one(c, '.comparelist .but');
  const update = (next: Company[]) => setting(c, 'marketPair', next.map(s => s.name).join(','));
  const choose = (index?: number) => {
    const others = companies.filter(item => item.liability.length && !items.includes(item));
    if (index == null && items.length === 3) return c.toast('最多对比三家公司。可先移除一家。');
    c.choose(index == null ? '添加公司' : '替换对比公司', others.map(s => s.name), (_, i) => {
      if (index == null) update([...items, others[i]]);
      else update(items.map((s, n) => n === index ? others[i] : s));
    });
  };
  c.on(add, () => choose());
  c.bind('.comparemode .top .sym', () => c.choose('编辑对比项', items.map(s => '替换' + s.name).concat('添加公司'), (_, i) =>
    choose(i < items.length ? i : undefined)));
  c.bind('.comparemode .top .but', () => {
    const pair = items.map(s => s.name).join(',');
    const title = pair.split(',').join(' / ') + ' · ' + periods[period] + ' · ' + tabs[tab].textContent;
    const saved = c.state.market.comparisons;
    if (!saved.some(entry => entry.title === title)) saved.unshift({ pair, period, tab, title });
    c.dialog('已存入研究档案', title, [{ label: '打开档案', run: () => {
      values.marketArchive = '0';
      values.marketSearch = '';
      c.go('archive');
    } }]);
  });
  c.route('.comparemode .crumb .sub', 'discover');
  if (items.length === 3) {
    const chip = chips[0].cloneNode(true) as HTMLElement;
    add.before(chip);
    chips.push(chip);
    chips.forEach(el => { el.style.gap = '5px'; el.style.padding = '8px'; });
  }
  chips.forEach((chip, i) => {
    const item = items[i];
    if (!item) return chip.remove();
    chip.querySelector('b')!.textContent = item.name;
    chip.querySelector('.small')!.textContent = item.code;
    chip.querySelector<HTMLElement>('.cdot')!.style.background = colors[i];
    c.on(chip, () => stock(c, item), '查看' + item.name);
    c.on(chip.querySelector('.ico'), () => items.length === 1 ?
      c.toast('请至少保留一家公司。') : update(items.filter(s => s !== item)), '移除' + item.name);
  });
  label(one(c, '.comparelist .sym'), periods[period]);
  c.bind('.comparelist .sym', () => c.choose('比较期间', periods, (_, i) => setting(c, 'marketPeriod', String(i))));
  const select = (i: number) => setting(c, 'marketTab', String(i));
  tabs.forEach((el, i) => {
    el.classList.toggle('tabon', tab === i);
    c.on(el, () => select(i));
  });
  c.bind('.comparemode .tabs .sym', () => c.choose('自定义比较指标', tabs.map(el => el.textContent!), (_, i) => select(i)));
  c.bind('.comparechat .pick', (_, i) => {
    if (!i) return select(3);
    const tracked = new Set([...(values.marketTracked || '贵州茅台,宁德时代').split(','), ...items.map(s => s.name)]);
    values.marketTracked = Array.from(tracked).join(',');
    values.marketArchive = '2';
    values.marketSearch = '';
    c.dialog('已加入持续跟踪', names + '\n本次演示中可在研究档案查看。', [{ label: '查看已跟踪', run: () => c.go('archive') }]);
  });
  const statements = () => {
    const body = items.map(item => {
      const detail = tab ? metrics.map(metric => metric.label + '（' + metric.note + '）　' +
        metric.values(item)[end] + metric.unit).join('\n') : financials(item, end);
      return item.name + '\n' + detail;
    }).join('\n\n');
    c.dialog(periods[period] + (tab ? ' · 模拟指标明细' : ' · 模拟报表'), body);
  };
  if (tab) label(one(c, '.compevh .sym'), '查看指标明细');
  c.bind('.compevh .sym, .ctr:not(.ctr0, .ctr4)', statements);
  c.bind('.ctr4', () => c.dialog('付款条款变化 · ' + periods[period],
    names + '的示例报表未披露付款条款变化。合同负债和销售收现不能单独说明付款周期是否改变。', [
      { label: '查看报表', run: statements },
      { label: '比较回款周期', run: () => select(3) },
    ]));
  c.bind('.multiplot', (_, i) => c.dialog(metrics[i].label,
    items.map(s => s.name + '\n' + metrics[i].values(s).slice(0, end + 1).map((v, j) => quarters[j] + '　' + v + metrics[i].unit).join('　')).join('\n\n')));
  if (names === '贵州茅台 + 海天味业' && !period && !tab) return;

  all(c, '.multiplot').forEach((el, i) => plot(el, items, metrics[i], end));
  one(c, '.comparemode .h2').textContent = names + ' · ' + tabs[tab].textContent;
  all(c, '.ctr').forEach((row, i) => {
    const cells = Array.from(row.children);
    const extra = items.length === 3;
    if (extra) {
      const cell = document.createElement('span');
      cells[3].before(cell);
      cells.splice(3, 0, cell);
    }
    if (items.length === 1) cells[2].remove();
    if (tab && i > 2) return row.remove();
    if (i === 1 || i === 2) cells[0].textContent = metrics[i-1].label;
    items.forEach((s, j) => {
      const cell = cells[1+j];
      if (!i) cell.textContent = s.name;
      else if (i < 3) {
        const metric = metrics[i-1];
        const v = metric.values(s)[end];
        cell.textContent = tab ? v + metric.unit : signed(v);
      } else if (i === 3) cell.textContent = (s.receipts[end] - s.liability[end]) + ' 个百分点';
      else if (i === 4) cell.textContent = '未确认';
    });
    if (extra) row.querySelectorAll<HTMLElement>(':scope > span').forEach(el => el.style.width = '20%');
  });
  one(c, '.cfoot').textContent = tab ? '使用同一报告期的模拟指标，仅供演示。' : '增速差 = 销售收现同比 − 合同负债同比。';
  one(c, '.comparechat .bubble').textContent = '这些指标应该怎么比较？';
  const paragraphs = all(c, '.comparechat .para');
  paragraphs[0].textContent = '先确认统计期限和计算口径是否一致。';
  paragraphs[1].textContent = '比较期间为' + periods[period] + '。同一指标的变化也可能来自不同原因。';
  const warning = one(c, '.cvwarn');
  warning.replaceChildren();
  items.forEach(s => {
    const para = document.createElement('p');
    para.textContent = s.name + ' · ' + metrics.map(m => m.label + ' ' + m.values(s)[end] + m.unit).join('，');
    warning.append(para);
  });
  label(one(c, '.askctx'), names);
  const picks = all(c, '.comparechat .pick');
  label(picks[0], '核对渠道政策');
  label(picks[1], '加入持续跟踪');
}
