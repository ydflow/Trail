import { signed } from '../sampleEvidence';
import type { Controls } from './controls';
import {
  all, brief, companies, compare, financials, label, one, periods, positions, setting, stock, watchlist,
} from './marketData';
import { comparison } from './marketComparison';
import { security } from './marketStock';
import { holding } from './marketHolding';

export function market(c: Controls) {
  switch (c.page) {
    case 'discover': return discover(c);
    case 'compare': return comparison(c);
    case 'stock': return security(c);
    case 'archive': return archive(c);
    case 'holding': return holding(c);
  }
}

const conditions = ['合同负债同比 < 0%', '销售收现同比 > 0%', '经营现金流同比 > 0%'];

function discover(c: Controls) {
  const { values } = c.state;
  const period = Number(values.marketPeriod || 0);
  const q = 5 - period;
  const groups = [companies.slice(0, 12), watchlist(c.state), companies];
  const groupLabels = ['消费观察', '自选关注', '全部示例'].map((g, i) => g + ' · ' + groups[i].length + ' 家');
  const group = Number(values.marketGroup || 0);
  const available = groups[group].filter(s => s.liability.length);
  const missing = groups[group].filter(s => !s.liability.length);
  const filters = values.marketFilters ?? '01';
  const hits = available.filter(s => (!filters.includes('0') || s.liability[q] < 0) &&
    (!filters.includes('1') || s.receipts[q] > 0) && (!filters.includes('2') || s.operating > 0));
  const selection = (values.marketSelection ?? '贵州茅台,海天味业').split(',');
  const selected = hits.filter(s => selection.includes(s.name));
  const tags = all(c, '.scrtags .but');
  const setFilter = (i: number) => {
    const key = String(i);
    setting(c, 'marketFilters', filters.includes(key) ? filters.replace(key, '') : filters + key);
  };
  const edit = () => c.choose('筛选条件', conditions.map((v, i) => (filters.includes(String(i)) ? '移除 ' : '添加 ') + v)
    .concat('恢复初始条件'), (_, i) => i === 3 ? setting(c, 'marketFilters', '01') : setFilter(i));
  label(tags[0], groupLabels[group]);
  label(tags[1], periods[period]);
  c.on(tags[0], () => c.choose('证券范围', groupLabels, (_, i) => setting(c, 'marketGroup', String(i))));
  c.on(tags[1], () => c.choose('报告期', periods, (_, i) => setting(c, 'marketPeriod', String(i))));
  const plus = one(c, '.scrtags > .ico');
  c.on(plus, edit, '调整筛选条件');
  c.bind('.scrTitle', edit);
  c.bind('.scrtags .primary', () => c.toast('已完成筛选，' + hits.length + ' 家符合条件。'));
  const ops = tags[2].cloneNode(true) as HTMLElement;
  label(ops, conditions[2]);
  plus.before(ops);
  [tags[2], tags[3], ops].forEach((el, i) => {
    if (filters.includes(String(i))) c.on(el, () => setFilter(i), '移除' + conditions[i]);
    else el.remove();
  });
  c.bind('.screenmode .top .but', () => {
    const saved = c.state.market.filters;
    const conditions = filters.split('').sort().join('');
    if (!saved.some(f => f.period === period && f.group === group && f.conditions === conditions)) {
      saved.unshift({ period, group, conditions });
    }
    c.toast('已保存到本次演示的筛选历史。');
  });
  c.bind('.screenmode .top .sym', () => {
    const saved = c.state.market.filters;
    const entries = saved.length ? saved : [{ period: 0, group: 0, conditions: '01' }];
    c.dialog(saved.length ? '筛选历史' : '默认筛选', '点击一组条件重新筛选。', entries.map(entry => ({
      label: [groupLabels[entry.group], periods[entry.period], ...Array.from(entry.conditions, i => conditions[+i])].join(' · '),
      run: () => {
        Object.assign(values, { marketGroup: String(entry.group), marketPeriod: String(entry.period), marketFilters: entry.conditions });
        c.refresh();
      },
    })));
  });

  // All points, rows and the explanatory text share the same filtered snapshot.
  const plot = one(c, '.scrplot');
  const current = filters === '01' && group === 0 && period === 0;
  if (!current) {
    const descriptions = Array.from(filters, i => conditions[+i]);
    one(c, '.scrTitle b').textContent = descriptions.join('、') || '查看所有可比公司';
    if (filters.length === 3) {
      one(c, '.scrtags').style.gap = '5px';
      all(c, '.scrtags .but').forEach(el => el.style.padding = '0 6px');
    }
    one(c, '.scrChart .scrhead b').textContent = hits.length + ' 家公司符合当前筛选';
    label(one(c, '.scrChart .scrhead'), '符合条件 ' + hits.length);
    label(one(c, '.scrChart .scrhead'), '其他 ' + (available.length - hits.length), 1);
    one(c, '.scrchat .bubble').textContent = groupLabels[group] + ' · ' + periods[period];
    one(c, '.scrchat .para').textContent = '按本期披露的可比数据计算同比。';
    one(c, '.queryrules').textContent = descriptions.join('，') || '无附加筛选条件';
    all(c, '.scrchat .para')[1].textContent = hits.length + ' 家公司符合条件。先核对指标口径，再比较变化原因。';
    one(c, '.axisnote .small').textContent = missing.length ? missing.length + ' 家缺少可比数据，未纳入图表' : '同口径样例';
    all(c, '.scrplot rect, .scrplot circle, .scrplot text[fill="#7643b9"]').forEach(el => el.remove());
    for (const item of available) {
      const point = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      point.setAttribute('cx', String(83 + 10.76 * (40 + item.liability[q])));
      point.setAttribute('cy', String(109 - 4.5 * item.receipts[q]));
      point.setAttribute('r', '6');
      point.setAttribute('fill', hits.includes(item) ? '#8754d4' : '#c5bfcb');
      plot.append(point);
    }
  }
  all(c, '.scrplot circle:not([r="11"])').forEach((point, i) => {
    const item = available[i];
    c.on(point, () => stock(c, item), item.name + '，合同负债' + signed(item.liability[q]) + '，收现' + signed(item.receipts[q]));
  });
  c.bind('.scrplot text[fill="#7643b9"]', (_, i) => stock(c, hits[i]));
  const missingText = missing.length ? missing.map(s => s.name).join('、') + '缺少上年同期的可比数据，未将其当作 0。' : '当前范围内均有可比数据。';
  c.bind('.axisnote .small', () => c.dialog('样例数据覆盖', missingText));
  c.bind('.resultbox .sym, .queryrules', () => c.dialog('筛选口径',
    '合同负债取各季末余额，销售收现取年初至各季末累计金额。差值为销售收现同比减去合同负债同比。经营现金流为最新三季报同比。\n\n' + missingText));
  c.bind('.scrchat .pick', (_, i) => i ? c.dialog('数据覆盖', missingText) : setFilter(2));
  if (filters.includes('2')) label(one(c, '.scrchat .pick'), '移除经营现金流条件');
  if (missing.length !== 2) label(all(c, '.scrchat .pick')[1], missing.length ? '查看缺少数据的公司' : '查看数据覆盖');
  label(one(c, '.askctx'), groupLabels[group] + '公司');

  const rows = all(c, '.frow:not(.ishead)');
  const table = one(c, '.resultbox');
  const head = one(c, '.ishead .checkbox');
  const choose = (list: typeof hits) => setting(c, 'marketSelection', list.map(s => s.name).join(','));
  function mark(box: HTMLElement, checked: boolean, partial = false) {
    box.classList.toggle('checked', checked || partial);
    if (!checked && !partial) box.replaceChildren();
    else if (!box.firstChild || !partial && box === head) box.textContent = partial ? '−' : '✓';
    box.setAttribute('aria-pressed', String(checked));
  }
  mark(head, selected.length > 0 && selected.length === hits.length, selected.length > 0 && selected.length < hits.length);
  c.on(head, () => {
    if (!hits.length) return c.toast('没有符合条件的公司。');
    if (selected.length === hits.length) return choose([]);
    if (hits.length <= 3) return choose(hits);
    c.dialog('对比研究最多选择 3 家', '选择前三家，或清空后逐一勾选。', [
      { label: '选择前三家', run: () => choose(hits.slice(0, 3)) },
      { label: '清空选择', run: () => choose([]) },
    ]);
  }, '选择筛选结果');
  one(c, '.resultbox .scrhead .small').textContent = '已选 ' + selected.length + ' 家';
  table.style.maxHeight = '290px';
  table.style.overflowY = 'auto';
  rows.forEach(r => r.remove());
  for (const item of hits) {
    const checked = selected.includes(item);
    const row = rows[checked ? 0 : 2].cloneNode(true) as HTMLElement;
    table.append(row);
    const cells = row.querySelectorAll<HTMLElement>('span');
    mark(cells[0], checked);
    const change = () => !checked && selected.length === 3 ? c.toast('对比研究最多选择 3 家，请先取消一家。') :
      choose(checked ? selected.filter(s => s !== item) : [...selected, item]);
    c.on(cells[0], change, '选择' + item.name);
    cells[1].textContent = item.name;
    cells[2].textContent = signed(item.liability[q]);
    cells[3].textContent = signed(item.receipts[q]);
    cells[4].textContent = (item.receipts[q] - item.liability[q]) + ' 个百分点';
    if (item.liability[q] > 0) cells[2].style.color = '#d4574a';
    if (item.receipts[q] < 0) cells[3].style.color = '#13826b';
    c.on(row, () => stock(c, item), '打开' + item.name + '证券工作台');
  }
  if (!hits.length) {
    const empty = document.createElement('p');
    empty.textContent = '没有符合条件的公司，请调整筛选条件或扩大证券范围。';
    table.append(empty);
  }
  c.bind('.resultbox .primary', () => compare(c, selected));
}

function archive(c: Controls) {
  const { values } = c.state;
  const records = [
    ['贵州茅台','合同负债与销售收现背离','v3','待复核','11.02'],
    ['宁德时代','海外电池毛利率变化','v2','已更新','11.01'],
    ['中芯国际','新增产能的消化进度','v1','待复核','10.30'],
    ['腾讯控股','广告业务的增长来源','v4','研究中','10.28'],
    ['恒瑞医药','许可收入与主营业务','v2','已更新','10.24'],
    ...companies.slice(1, 8).map((s, i) => [s.name, '收现与预收款变动', 'v1', '已更新', '10.' + (22 - i)]),
  ];
  const filter = Number(values.marketArchive || 0);
  const search = values.marketSearch || '';
  const { folders, comparisons } = c.state.market;
  const tracked = (values.marketTracked || '贵州茅台,宁德时代').split(',');
  // Newly followed companies may not have a preloaded archive.
  for (const name of tracked) {
    if (!records.some(row => row[0] === name)) records.unshift([name, '收现与预收款变动', 'v1', '已跟踪', '11.02']);
  }
  const visible = records.filter(([name, topic, , status]) => {
    const item = companies.find(s => s.name === name)!;
    return [name, topic, item.code].some(t => t.toUpperCase().includes(search.toUpperCase())) &&
      (filter > 2 ? folders[filter - 3]?.members.includes(name) :
        [true, status === '待复核', tracked.includes(name)][filter]);
  });
  if (values.marketAlpha) visible.sort((a,b) => a[0].localeCompare(b[0], 'zh-CN'));
  const groups = ['全部','待复核','已跟踪', ...folders.map(f => f.name)];
  function show(i: number) {
    values.marketSearch = '';
    setting(c, 'marketArchive', String(i));
  }
  c.bind('.archiveview .widehead .sym', (_, i) => i ? c.choose('选择分组', groups, (_, idx) => show(idx)) :
    c.edit('搜索公司、代码或主题', search, term => {
      values.marketArchive = '0';
      setting(c, 'marketSearch', term.trim());
    }));
  c.bind('.archiveview .widehead .but', () => c.edit('为当前 ' + visible.length + ' 家公司新建分组', '', name => {
    const title = name.trim();
    if (!title || title.length > 12 || !visible.length) return c.toast('请在有结果时输入 1 至 12 字的分组名称。');
    if (groups.includes(title)) return c.toast('已有同名分组，请使用其他名称。');
    folders.push({ name: title, members: visible.map(r => r[0]) });
    show(2 + folders.length);
  }));
  for (const folder of folders) {
    const group = one(c, '.archfilters .rounded').cloneNode() as HTMLElement;
    group.textContent = folder.name;
    one(c, '.archfilters .space').before(group);
  }
  Object.assign(one(c, '.archfilters').style, { whiteSpace: 'nowrap', overflowX: 'auto', scrollbarWidth: 'thin' });
  all(c, '.archfilters .rounded').forEach((el, i) => {
    el.classList.toggle('active', i === filter);
    c.on(el, () => show(i));
  });
  one(c, '.archiveview .widehead > .mut').textContent = (search ? '搜索“' + search.slice(0, 10) + '” · ' : '') + visible.length + ' 家公司';
  if (values.marketAlpha) one(c, '.archfilters .mut').textContent = '按公司名称';
  c.bind('.archfilters > .mut, .archfilters > .ico', () => setting(c, 'marketAlpha', values.marketAlpha ? '' : '1'), '切换排序');
  const rows = all(c, '.arow:not(.arhead)');
  const table = one(c, '.archtable');
  const grid = !!values.marketGrid;
  const results = document.createElement('div');
  // Keep the column titles visible when the user scrolls beyond the five most recent records.
  Object.assign(results.style, { maxHeight: '280px', overflowY: 'auto', scrollbarWidth: 'thin', scrollSnapType: 'y proximity' });
  table.append(results);
  if (grid) {
    Object.assign(results.style, { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', maxHeight: '320px' });
    one(c, '.arhead').remove();
  }
  rows.forEach(row => row.remove());
  for (const [name, topic, version, status, date] of visible) {
    const item = companies.find(s => s.name === name)!;
    const row = rows[status === '待复核' ? 0 : status === '研究中' ? 3 : 1].cloneNode(true) as HTMLElement;
    label(row.querySelector('.acomp')!, name);
    row.querySelector('.atopic')!.textContent = topic;
    row.querySelector('.astat .pill')!.textContent = status;
    row.querySelector('.aver .tag')!.textContent = version;
    row.querySelector('.adate')!.textContent = date;
    if (grid) {
      Object.assign(row.style, { flexWrap: 'wrap', padding: '10px', height: 'auto', border: '1px solid var(--edge)', borderRadius: '9px' });
      row.querySelectorAll<HTMLElement>('.acomp, .atopic').forEach(el => el.style.width = '100%');
      row.querySelector<HTMLElement>('.astat')!.style.width = '33%';
    }
    row.style.scrollSnapAlign = 'start';
    results.append(row);
    c.on(row, () => {
      c.state.company = item.name;
      if (item === companies[0]) c.go('report');
      else brief(c, item);
    });
  }
  if (!visible.length) results.append('没有符合条件的档案。点击“全部”清除筛选。');
  const saved = comparisons.filter(entry => !filter && entry.title.includes(search));
  if (saved.length) {
    const button = document.createElement('button');
    button.textContent = '已保存对比 · ' + saved[0].title + (saved.length > 1 ? '（共 ' + saved.length + ' 份）' : '');
    Object.assign(button.style, { padding: '6px 10px', marginBottom: '6px', borderRadius: '6px', background: '#f5f0fb', color: 'var(--p)', fontSize: '14px' });
    table.querySelector('.rtitle')!.after(button);
    function restore(i: number) {
      const { pair, period, tab } = saved[i];
      Object.assign(values, { marketPair: pair, marketPeriod: String(period), marketTab: String(tab) });
      c.go('compare');
    }
    c.on(button, () => saved.length === 1 ? restore(0) :
      c.choose('选择已保存的对比', saved.map(s => s.title), (_, i) => restore(i)));
  }
  all(c, '.rtitle .ico').forEach((el, i) => {
    el.style.color = !!i === grid ? 'var(--p)' : 'var(--muted)';
    c.on(el, () => setting(c, 'marketGrid', i ? '1' : ''), i ? '网格视图' : '列表视图');
  });
  if (!visible.some(row => row[0] === positions[0].name)) {
    // A search hit must never inherit the featured company's version history or citations.
    one(c, '.memorychart').remove();
    const selected = companies.find(s => s.name === visible[0]?.[0]);
    one(c, '.onchat .bubble').textContent = selected ? selected.name + '的最新研究有哪些线索？' : '没有匹配的研究档案';
    const paragraphs = all(c, '.onchat .para');
    paragraphs[0].textContent = selected ? financials(selected) : '换一个证券代码或名称，也可以清除筛选。';
    paragraphs[0].style.whiteSpace = 'pre-line';
    paragraphs[1].textContent = selected ? '示例数据仅用来演示核对流程。' : '';
    one(c, '.highlink').remove();
    label(one(c, '.askctx'), selected ? selected.name + ' · 研究档案' : '研究档案');
    const picks = all(c, '.onchat .pick');
    label(picks[0], '清除筛选');
    c.on(picks[0], () => show(0));
    if (!selected) picks[1].remove();
    else {
      label(picks[1], '打开' + selected.name + '摘要');
      c.on(picks[1], () => brief(c, selected));
    }
    return;
  }
  c.bind('.archname .act, .archops .but, .highlink, .versionBlock', el => {
    c.state.company = positions[0].name;
    if (el.matches('.v0, .v1')) return c.dialog('贵州茅台 · 旧版判断', el.textContent || '', [
      { label: '对比新旧判断', run: () => c.go('rev') },
    ]);
    c.go(el.matches('.highlink, .primary') ? 'rev' : el.matches('.but') ? 'watch' : 'report');
  });
  c.bind('.archops .sym', () => c.evidence('review'));
  c.bind('.onchat .pick', (_, i) => i ? c.dialog('三次研究摘要', '一季报发现预收下降，半年报据此判断需求走弱。三季报复核销售收现后暂缓判断，仍需渠道库存与结算条款。') : show(1));
}
