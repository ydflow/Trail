import { signed } from '../sampleEvidence';
import type { Controls } from './controls';
import { all, brief, companies, compare, financials, label, one, setting, stock, watchlist, type Company } from './marketData';

const fixed = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Daily closes for the 74 candlesticks in the featured case.
const closes = [
  1312,1307,1315,1310,1328,1322,1334,1359,1352,1364,1353,1349,1334,1328,1341,1332,
  1346,1360,1341,1342,1321,1310,1293,1304,1289,1291,1282,1306,1309,1318,1312,1323,
  1334,1320,1345,1361,1352,1379,1387,1376,1364,1383,1399,1408,1394,1377,1369,1365,
  1372,1364,1356,1344,1354,1348,1331,1317,1329,1331,1327,1344,1343,1351,1347,
   1350.20,1362,1384,1377,1398,1401,1413,1407,1428,1421.19,1439.10,
];
const days: string[] = [];
for (let t = Date.UTC(2026, 10, 2); days.length < closes.length; t -= 86400000) {
  const date = new Date(t);
  const day = date.toISOString().slice(5, 10).replace('-', '.');
  if (date.getUTCDay() % 6 !== 0 && day !== '09.25' && (day < '10.01' || day > '10.07')) days.unshift(day);
}
const last = days.length - 1;
const presets = [[last - 10, last], [last - 10, last - 1], [last - 1, last]];
const period = ([start, end]: number[]) => days[start] + ' – ' + days[end];

function history(item: Company) {
  if (item === companies[0]) return closes;
  const prior = item.close / (1 + item.change / 100);
  return [...Array.from({ length: last }, (_, i) =>
    +(prior * (1 + Math.sin((last - 1 - i) * item.change) * .013 - (last - 1 - i) * item.change / 900)).toFixed(2)), item.close];
}

function brush(c: Controls, original: boolean, start: number, end: number) {
  const plot = c.root.querySelector<SVGSVGElement>('.kplot > svg')!;
  const from = original ? 9 : 12;
  const step = original ? 10.49 : 760 / last;
  const day = (e: PointerEvent) => {
    const rect = plot.getBoundingClientRect();
    const x = (e.clientX - rect.left) * 857 / rect.width;
    return Math.max(0, Math.min(last, Math.round((x - from) / step)));
  };
  let anchor: number | undefined;
  const area = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  area.setAttribute('height', '315');
  area.setAttribute('fill', '#8d5bdb22');
  area.setAttribute('pointer-events', 'none');
  plot.append(area);
  plot.style.touchAction = 'none';
  plot.style.cursor = 'crosshair';
  const handles = all(c, '.kplot [fill="url(#focus)"], .kplot [stroke="#a57ae1"], .kplot [fill="#9871d6"]');
  const paint = (a: number, b: number) => {
    handles.forEach(el => el.style.display = 'none');
    area.setAttribute('x', String(from + (Math.min(a,b) - .5) * step));
    area.setAttribute('width', String((Math.abs(a-b) + 1) * step));
  };
  if (start < 0) handles.forEach(el => el.style.display = 'none');
  else if (!original || start !== last - 10 || end !== last) paint(start, end);
  plot.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    if (e.target instanceof Element && e.target.closest('[data-market-event]')) return;
    anchor = day(e);
    plot.setPointerCapture(e.pointerId);
  };
  plot.onpointermove = e => {
    if (anchor != null && day(e) !== anchor) paint(anchor, day(e));
  };
  plot.onpointercancel = () => { anchor = undefined; c.refresh(); };
  plot.onpointerup = e => {
    const first = anchor, final = day(e);
    anchor = undefined;
    if (first == null || first === final) return;
    plot.addEventListener('click', event => event.stopPropagation(), { once: true });
    setting(c, 'marketRange', [Math.min(first,final), Math.max(first,final)].join(','));
  };
}

// Alternative intervals use fictional bars. Every interval closes at the same snapshot.
function draw(c: Controls, item: Company, daily: number[], mode: number) {
  const plot = one(c, '.kplot > svg');
  const size = mode === 0 ? 60 : mode === 1 ? daily.length : 24;
  const count = mode === 1 ? size - daily.length : size - 1;
  const origin = mode === 1 ? daily[0] : item.close;
  const bars = Array.from({ length: count }, (_, i) => {
    const k = count - i;
    return origin * (1 + (.04 * Math.sin(k * .42) - k * .0015 + .02 * Math.cos(k * item.change)) * (mode === 0 ? .24 : mode));
  }).concat(mode === 1 ? daily : [item.close]);
  const max = Math.max(...bars) * 1.01, min = Math.min(...bars) * .99;
  const x = (i: number) => 12 + i * 760 / (size - 1);
  const y = (n: number) => 14 + (max - n) * 285 / (max - min);
  plot.replaceChildren();
  function add(type: string, attrs: Record<string, string | number>, text = '') {
    const el = document.createElementNS('http://www.w3.org/2000/svg', type);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    el.textContent = text;
    plot.append(el);
  }
  for (let i = 0; i <= 5; i++) {
    const value = min + i * (max - min) / 5;
    add('line', { x1: 0, y1: y(value), x2: 789, y2: y(value), stroke: '#ebe7ef' });
    add('text', { x: 852, y: y(value) + 4, fill: '#817d88', 'text-anchor': 'end', 'font-size': 12 }, fixed(value));
  }
  bars.forEach((close, i) => {
    const open = i ? bars[i-1] : close;
    const fill = close >= open ? '#d85249' : '#129679';
    if (mode !== 0) {
      add('line', { x1: x(i), x2: x(i), y1: Math.min(y(close), y(open)) - 5, y2: Math.max(y(close), y(open)) + 5, stroke: fill });
      add('rect', { x: x(i) - 4, y: Math.min(y(close), y(open)), width: 8, height: Math.max(2, Math.abs(y(close) - y(open))), fill });
    }
    if (i % Math.ceil(size / 6) === 0 || i === size - 1) {
      const text = mode === 0 ? ['09:30','10:10','10:50','13:00','13:40','14:20','15:00'][Math.round(i / 10)] :
        (i === size - 1 ? '11/02' : (size - i - 1) + ['',' 日前',' 周前',' 月前'][mode]);
      add('text', { x: x(i) + (i ? 0 : 7), y: 335, 'font-size': 12, 'text-anchor': 'middle', fill: '#837e88' }, text);
    }
  });
  if (!mode) add('polyline', { points: bars.map((v, i) => x(i) + ',' + y(v)).join(' '), fill: 'none', stroke: '#8754d4', 'stroke-width': 2 });
  [5, 20].forEach((n, i) => {
    const avg = bars.map((_, j) => bars.slice(Math.max(0, j - n + 1), j + 1).reduce((a,b) => a+b, 0) / Math.min(n,j+1));
    all(c, '.klegend > span')[i].textContent = 'MA' + n + '　' + fixed(avg.at(-1)!);
    add('path', { d: 'M' + avg.map((v, j) => x(j) + ',' + y(v)).join(' L'), stroke: i ? '#eb9d4d' : '#9562d6', 'stroke-width': 1.6, fill: 'none' });
  });
}

export function security(c: Controls) {
  const { values } = c.state;
  const item = companies.find(s => s.name === c.state.company) || companies[0];
  const daily = history(item);
  const previous = daily[last - 1];
  const mode = +(values.marketMode ?? 1);
  const watch = watchlist(c.state);
  const star = one(c, '.stockmode .top .starred');
  star.classList.toggle('starred', watch.includes(item));
  c.on(star, () => {
    const next = watch.includes(item) ? watch.filter(s => s !== item) : [...watch, item];
    setting(c, 'marketWatch', next.map(s => s.name).join(','));
  }, watch.includes(item) ? '取消自选' : '加入自选');
  c.bind('.stockmode .top .sym, .stockmode .crumb .sub', () => c.choose('选择证券', companies.map(s => s.name + ' ' + s.code), (_, i) => stock(c, companies[i])));
  c.bind('.stockmode .top .but', () => compare(c, [item, companies[item === companies[0] ? 1 : 0]]));
  const details = () => c.dialog(item.name + ' · 2026 三季报', financials(item), item === companies[0]
    ? [{ label: '核对资产负债表', run: () => c.evidence('liability') }, { label: '核对现金流量表', run: () => c.evidence('receipts') }] : []);
  const startResearch = () => {
    c.state.company = companies[0].name;
    c.go('plan');
  };
  c.bind('.stockmode .tabs .but', () => item === companies[0] ? startResearch() :
    c.dialog(item.name + ' · 示例研究', financials(item), [{ label: '体验茅台深度研究', run: startResearch }]));
  const report = () => item === companies[0] ? c.go('report') : brief(c, item);
  c.bind('.stockmode .top > .ico:last-child', () => c.dialog(item.name, item.code + ' · ' + item.sector,
    [{ label: '三季报', run: details }, { label: '查看研究', run: report }]), '更多证券操作');
  c.bind('.stockmode .tab', (_, i) => {
    if (i === 0) setting(c, 'marketMode', '1');
    if (i === 1) details();
    if (i === 2) c.dialog('公司公告 · 10 月 30 日收盘后', item.name + '披露 2026 年第三季度报告。', [{ label: '查看报表', run: details }]);
    if (i === 3) c.dialog('行业新闻 · 10 月 23 日', item.sector + '行业调研更新。渠道价格波动，还需核对公司披露。');
    if (i === 4) report();
  });
  if (item !== companies[0]) {
    one(c, '.stockmode .crumb b').textContent = one(c, '.securityname .h2').textContent = item.name;
    one(c, '.mktcode').textContent = item.code;
    one(c, '.securityname .tag').textContent = item.sector;
    const price = one(c, '.marketprice');
    price.style.color = item.change >= 0 ? '#d85249' : '#129679';
    price.querySelector('b')!.textContent = fixed(item.close);
    label(price, (item.change > 0 ? '+' : '') + fixed(item.close - previous));
    price.querySelector('span')!.textContent = signed(item.change);
    const summary = [fixed(previous), fixed(Math.max(previous, item.close) * 1.006), fixed(Math.min(previous, item.close) * .994), '8.60 万手'];
    all(c, '.snapshot .metric b').forEach((el, i) => el.textContent = summary[i]);
    all(c, '.evRow .eventword')[1].textContent = item.name + '披露 2026 年第三季度报告';
    label(one(c, '.askctx'), item.name + ' · 已选区间');
    label(one(c, '.kchat .pick'), '和同期行业指数对比');
  }
  all(c, '.chartctrl > span').slice(0, 4).forEach((el, i) => {
    el.classList.toggle('cpick', i === mode);
    c.on(el, () => setting(c, 'marketMode', String(i)));
  });
  const [start, end] = values.marketRange?.split(',').map(Number) ?? presets[0];
  const chooseRange = () => c.choose('区间追问 · 也可在日 K 上拖选', presets.map(period), (_, i) => {
    values.marketMode = '1';
    setting(c, 'marketRange', presets[i].join(','));
  });
  if (item !== companies[0] || mode !== 1) draw(c, item, daily, mode);
  if (mode === 1) brush(c, item === companies[0], start, end);
  const indicators = ['MA5 + MA20','仅 MA5','仅 MA20','隐藏均线'];
  const index = +(values.marketIndicator || 0);
  [0, 1].forEach(i => {
    if (index === 3 || index === 2 - i) {
      all(c, '.kplot > svg > path')[i].style.display = 'none';
      all(c, '.klegend > span')[i].style.display = 'none';
    }
  });
  const settings = () => c.choose('均线指标', indicators, (_, i) => setting(c, 'marketIndicator', String(i)));
  c.bind('.chartctrl .sym', (_, i) => i ? chooseRange() : settings());
  c.bind('.floatbar > .ico', () => setting(c, 'marketRange', '-1,-1'), '取消区间选择');
  c.bind('.kplot > svg, .floatbar', chooseRange, '选择行情区间');
  c.bind('.chartctrl > .ico', () => c.dialog(item.name + ' · 交易日收盘明细', daily.map((v, i) =>
    days[i] + '　　 ' + fixed(v)).slice(start < 0 ? last - 10 : start, start < 0 ? undefined : end + 1).join('\n'),
    [{ label: '选择区间', run: chooseRange }]), '查看收盘明细');
  c.bind('.klegend > span:last-child', () => c.dialog('前复权', '示例区间没有分红和拆股，复权和未复权收盘价一致。'));
  const announcements = !!values.marketNotices;
  if (announcements) label(one(c, '.evBody .sym'), '全部事件');
  const events = all(c, '.evRow');
  const dates = events.map(row => days.indexOf(row.querySelector('.small')!.textContent!.trim()));
  const inRange = (day: number) => start < 0 || (day >= start && day <= end);
  events.forEach((row, i) => {
    if (!inRange(dates[i]) || (announcements && !i)) row.style.display = 'none';
  });
  if (events.every(row => row.style.display === 'none')) {
    const empty = document.createElement('p');
    empty.className = 'mut';
    empty.textContent = announcements ? '所选区间没有公司公告，可切换到全部事件。' : '所选区间没有示例事件，可重新拖选日期。';
    one(c, '.evBody').append(empty);
  }
  c.bind('.evBody .act', () => setting(c, 'marketNotices', announcements ? '' : '1'));
  const eventDetails = (i: number) => !i ?
    c.dialog('行业调研', '10 月 23 日，' + item.sector + '调研更新，部分地区价格出现波动。') : details();
  c.bind('.evRow, .evRow .cite', el => eventDetails(events.indexOf(el.closest('.evRow')!)));
  all(c, '[data-market-event]').forEach((el, i) => c.on(el, () => eventDetails(i), el.dataset.marketEvent));
  c.bind('.kchat .cite', details);
  const movement = (a: number, b: number) => +(100 * (daily[b] / daily[a] - 1)).toFixed(2);
  const before = movement(last - 10, last - 1);
  const selected = start < 0 ? 0 : movement(start, end);
  const bar = one(c, '.floatbar');
  if (start < 0 || mode !== 1) bar.style.display = 'none';
  if (start >= 0) {
    bar.querySelector('b')!.textContent = '已选 ' + (end - start + 1) + ' 个交易日';
    bar.querySelector('span:last-of-type')!.textContent = period([start,end]);
  }
  if (item !== companies[0] || values.marketRange) {
    label(one(c, '.selectedperiod'), item.name + ' · ' + (start < 0 ? '区间未选' : period([start, end])));
    const paragraphs = all(c, '.kchat .para');
    one(c, '.kchat .bubble').textContent = '这段行情和三季报有关吗？';
    paragraphs[0].textContent = start < 0 ? '在日 K 上选一段行情，再核对披露时点。' :
      '收盘价从 ' + fixed(daily[start]) + ' 变为 ' + fixed(daily[end]) + '，变动 ' + signed(selected) + '。';
    paragraphs[1].textContent = '10 月 30 日收盘后发布三季报。' + (end >= 0 && end < last ? '所选区间均在披露前。' : '');
    paragraphs[2].textContent = '公告后首个交易日变化 ' + signed(item.change) + '。先后顺序不能证明因果关系。';
    all(c, '.movechart .perrow b').forEach((el, i) => el.textContent = signed(i ? item.change : before));
    all(c, '.movechart .perf').forEach((el, i) => el.style.width = Math.min(100, Math.abs(i ? item.change : before) * 15) + '%');
  }
  c.bind('.kchat .pick', () => {
    if (start < 0) return chooseRange();
    const index = (i: number) => i === last ? 102.1 : 101.8 - (last - 1 - i) * .2;
    const benchmark = +((index(end) / index(start) - 1) * 100).toFixed(2);
    c.dialog(item.sector + '行业对比 · ' + period([start,end]), item.name + ' ' + signed(selected) + '\n模拟行业指数 ' + signed(benchmark) +
      '\n相差 ' + (selected - benchmark).toFixed(2) + ' 个百分点。');
  });
}
