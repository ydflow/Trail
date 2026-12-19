import { evidence, signed } from '../sampleEvidence';
import { examples } from '../sampleCases';
import type { Choice, Controls, Session } from './controls';

export interface MarketState {
  filters: { period: number; group: number; conditions: string }[];
  comparisons: { pair: string; period: number; tab: number; title: string }[];
  folders: { name: string; members: string[] }[];
}

export function newMarketState(): MarketState {
  return { filters: [], comparisons: [], folders: [] };
}

// Fictional examples. The two unavailable series must never be read as zeros.
export interface Company {
  name: string;
  code: string;
  sector: string;
  close: number;
  change: number;
  liability: number[];
  receipts: number[];
  operating: number;
}

function company(name: string, code: string, sector: string, close: number, change: number,
  operating: number, liability: number[] = [], receipts: number[] = []): Company {
  return { name, code, sector, close, change, operating, liability, receipts };
}

export const companies = [
  company('贵州茅台', '600519.SH', '白酒', 1439.10, 1.26, 4,
    evidence.liability.rows.map(r => r.yoy), evidence.receipts.rows.map(r => r.yoy)),
  company('海天味业', '603288.SH', '调味品', 43.65, .92, 7, [-12,-14,-20,-12,-24,-19], [6,7,9,7,12,11]),
  company('伊利股份', '600887.SH', '乳制品', 27.49, -.58, -3, [2,-7,-6,-11,-15,-8], [8,6,9,11,12,15]),
  company('五粮液', '000858.SZ', '白酒', 120.70, 1.73, 5, [4,5,-7,9,5,8], [-4,-3,1,3,5,7]),
  company('泸州老窖', '000568.SZ', '白酒', 124.20, -.29, -9, [7,6,3,7,4,6], [10,5,-2,-4,-11,-17]),
  company('洋河股份', '002304.SZ', '白酒', 67.54, 1.19, 9, [4,5,-2,4,9,12], [3,4,3,7,11,14]),
  company('青岛啤酒', '600600.SH', '啤酒', 74.00, -.87, 2, [9,14,4,7,12,16], [4,6,3,-1,-7,-9]),
  company('山西汾酒', '600809.SH', '白酒', 178.80, -.45, 1, [16,12,9,4,1,-4], [7,8,2,-3,-5,-10]),
  company('双汇发展', '000895.SZ', '食品加工', 25.57, -.34, -8, [-3,-4,-6,-9,-14,-17], [1,5,4,3,-2,-6]),
  company('光明乳业', '600597.SH', '乳制品', 8.27, .49, -12, [4,3,-9,-13,-17,-25], [2,3,5,-2,-7,-16]),
  company('汤臣倍健', '300146.SZ', '保健品', 12.50, -.56, 5),
  company('金龙鱼', '300999.SZ', '食品加工', 28.50, .53, -4),
  company('宁德时代', '300750.SZ', '动力电池', 238.18, -.83, 12, [4,5,7,11,8,13], [5,7,11,13,10,16]),
  company('恒瑞医药', '600276.SH', '创新药', 50.23, 2.15, 15, [-4,-1,5,-2,3,6], [6,5,7,11,13,18]),
  company('中芯国际', '688981.SH', '集成电路', 92.30, -1.32, 8, [4,7,5,3,-1,-7], [6,4,4,3,7,11]),
  company('腾讯控股', '00700.HK', '互联网', 516.00, .62, 7, [3,6,7,9,7,11], [1,3,5,7,5,9]),
];

export const positions = examples.map(e => companies.find(s => s.name === e.name)!);
export const periods = ['2026 三季报', '2026 半年报', '2026 一季报'];
export function watchlist(state: Session) {
  const list = state.values.marketWatch;
  return list == null ? positions : namesToCompanies(list);
}
export function namesToCompanies(list: string) {
  return list.split(',').flatMap(name => companies.filter(s => s.name === name));
}
export function stock(c: Controls, item: Company) {
  c.state.company = item.name;
  c.go('stock');
}
export function compare(c: Controls, list: Company[]) {
  if (list.length < 2 || list.length > 3) return c.toast('请勾选 2 至 3 家公司再对比。');
  if (list.some(s => !s.liability.length)) return c.toast('部分公司未披露可比数据，请换一家。');
  c.state.values.marketPair = list.map(s => s.name).join(',');
  c.go('compare');
}
export function financials(item: Company, quarter = 5) {
  if (!item.liability.length) return '上年同期未按相同口径披露，两项指标暂时无法比较。';
  return (['liability', 'receipts'] as const).map((key, i) => {
    const row = evidence[key].rows[quarter];
    const label = i ? '销售收现' : '合同负债';
    const yoy = (i ? item.receipts : item.liability)[quarter];
    const basis = item === companies[0]
      ? row.previous.toFixed(2) + ' → ' + row.current.toFixed(2) + ' 亿元'
      : '上年同期取 100，本期为 ' + (100 + yoy);
    return label + ' · ' + row.period + '\n' + basis + '，同比 ' + signed(yoy);
  }).join('\n\n');
}
export function brief(c: Controls, item: Company) {
  const sample = examples.find(e => e.name === item.name);
  c.dialog(item.name + ' · 三季报摘要', [sample?.note, financials(item)].filter(Boolean).join('\n\n'), [
    { label: '证券工作台', run: () => stock(c, item) },
    { label: '对比研究', run: () => compare(c, [item, companies[item === companies[0] ? 1 : 0]]) },
  ]);
}

export const all = (c: Controls, selector: string) => Array.from(c.root.querySelectorAll<HTMLElement>(selector));
export const one = (c: Controls, selector: string) => c.root.querySelector<HTMLElement>(selector)!;

// Preserve inline icons and spacing in labelled controls.
export function label(el: Element, value: string, index = 0) {
  const nodes = Array.from(el.childNodes).filter(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  if (nodes[index]) nodes[index].textContent = value;
  else el.append(value);
}
export function setting(c: Controls, key: string, value: string) {
  c.state.values[key] = value;
  c.refresh();
}

// Answer from the current screen, including the selected period and any live slider edits.
export function marketAnswer(c: Controls, mode: string | undefined): { body: string; actions: Choice[] } | undefined {
  const { values } = c.state;
  const text = (selector: string) => c.root.querySelector(selector)?.textContent?.trim() ?? '';
  const quick = mode === '快查';
  const stockAction = (item: Company) => ({ label: '查看' + item.name, run: () => stock(c, item) });
  if (c.page === 'compare') {
    const items = namesToCompanies(values.marketPair || '贵州茅台,海天味业');
    const rows = all(c, '.ctr:not(.ctr0)').slice(0, quick ? 1 : mode === '深研' ? 4 : 2);
    const details = items.map((item, i) => item.name + '　' + rows.map(row =>
      row.children[0].textContent + ' ' + row.children[i+1].textContent).join('，'));
    const title = text('.comparelist .sym') + ' · ' + text('.comparemode .tabon');
    if (mode === '深研') details.push(text('.cfoot'));
    return { body: [title, ...details].join('\n\n'), actions: items.map(stockAction) };
  }
  if (c.page === 'archive' && !c.root.querySelector('.memorychart')) {
    const name = text('.arow:not(.arhead) .acomp');
    const item = companies.find(s => s.name === name);
    if (!item) return {
      body: '当前筛选没有匹配的公司档案。可以先清除筛选，再查找研究主题。',
      actions: [{ label: '清除筛选', run: () => {
        values.marketSearch = '';
        setting(c, 'marketArchive', '0');
      } }],
    };
    const title = name + ' · ' + text('.arow:not(.arhead) .atopic');
    const note = examples.find(e => e.name === name)?.note;
    const body = [title, quick ? note ?? financials(item) : financials(item), mode === '深研' && note];
    return { body: body.filter(Boolean).join('\n\n'), actions: [stockAction(item)] };
  }
  if (c.page === 'holding') {
    if (values.marketHidden) return {
      body: '模拟持仓金额已隐藏，显示后可以查看压力测试结果。',
      actions: [{ label: '显示金额', run: () => setting(c, 'marketHidden', '') }],
    };
    const lines = [text('.scnval span') + '波动 ' + text('.scnval b') + '，模拟组合变动 ' + text('.scnend b') + '。'];
    if (!quick) lines.push(text('.scnexpr'), text('.conc') + '。其余持仓、汇率和现金余额保持不变。');
    if (mode === '深研') lines.push(text('.explainpos'));
    const multi = Number(values.marketScenario) === positions.length;
    return { body: lines.join('\n\n'), actions: [{
      label: multi ? '切换到单只持仓' : '模拟前三大持仓同时波动',
      run: () => setting(c, 'marketScenario', multi ? '0' : String(positions.length)),
    }] };
  }
}
