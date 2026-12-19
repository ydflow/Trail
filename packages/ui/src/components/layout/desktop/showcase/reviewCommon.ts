import type { Controls } from './controls';

export function elements(root: Element, selector: string) {
  return Array.from(root.querySelectorAll<HTMLElement>(selector));
}

// Keep the original control, including its SVG icon and focus target.
export function label(el: Element | null, value: string) {
  const node = el && Array.from(el.childNodes).find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  if (node) node.textContent = value;
}

export function display(el: HTMLElement, show: boolean) {
  el.style.display = show ? '' : 'none';
}

export const unchanged = [
  '经销渠道仍为主要销售方式', '收入按商品控制权转移确认', '预收货款形成合同负债',
  '合同负债按报告期末列示', '销售收现采用年初至期末累计口径', '现金流量表未分列各地区终端销量',
];

export function savedPlan(c: Controls) {
  return c.state.run?.settings ?? c.state.values;
}

export function retrieval(c: Controls) {
  const v = savedPlan(c);
  const limit = parseInt(v.planBudget || '12');
  const reportsOnly = v.permit1 === 'off';
  const used = v.planProbe === 'off' || reportsOnly ? 5 : Math.min(9, limit);
  const partial = used < 9 && !!c.state.values.runState;
  const cutoff = v.planDate || '2026.11.02';
  const conference = !reportsOnly && !partial && cutoff >= '2026.11.01';
  return { limit, used, partial, cutoff, conference, reportsOnly };
}

export function showReport(c: Controls, index: number) {
  c.state.values.statement = String(index);
  c.go('report');
}

export function track(c: Controls, inventory = false) {
  if (inventory) c.state.values.trackInventory = 'yes';
  c.go('watch');
}

export function citations(c: Controls) {
  const { conference, reportsOnly } = retrieval(c);
  const items = [
    '三季报 · 资产负债表 p.12', '三季报 · 现金流量表 p.16', '半年报附注 p.35',
    ...(conference ? ['业绩说明会 · 第 6 问'] : []),
    ...(reportsOnly ? [] : ['经销商调研摘要 · 同源报道']),
  ];
  c.choose('核对研究资料', items, (name, i) => {
    if (i < 2) return c.evidence(i ? 'receipts' : 'liability');
    if (name.startsWith('经销商')) return channel(c);
    c.state.values.traceStep = String(i - 1);
    c.go('trace');
  });
}

export function channel(c: Controls) {
  c.dialog('经销商调研摘要 · B 级', '10 月 23 日，两篇报道都引用了同一份调研，只覆盖少数地区。\n当地批价出现波动，报道未提供终端销量或付款条款，不能据此认定全国需求下降。', [
    { label: '核对付款条款', run: () => c.go('trace') },
    { label: '查看同源合并记录', run: () => c.go('audit') },
  ]);
}

export function extract(c: Controls) {
  c.state.savedMethod = true;
  c.state.values.labCategory = '0';
  c.go('learning');
  c.toast('已将回款核查方法存入本次演示的经验草稿。');
}
