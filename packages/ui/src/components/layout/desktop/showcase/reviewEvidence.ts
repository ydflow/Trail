import type { Controls, Screen } from './controls';
import { evidence, signed } from '../sampleEvidence';
import { citations, display, elements, label, retrieval, showReport, track } from './reviewCommon';

const statements = [evidence.liability, evidence.receipts];
const fields = ['合同负债', '销售收现'];

function chart(c: Controls) {
  const plot = c.root.querySelector<SVGSVGElement>('.diagram .plot')!;
  const count = Number(c.state.values.plotCount || 6);
  const start = 6 - count;
  const x = (i: number) => 64 + 645 * (i - start) / (count - 1);
  const paths = plot.querySelectorAll('path');
  const labels = elements(plot, 'text').filter(t => t.textContent?.includes('Q'));
  labels.forEach((el, i) => {
    display(el, i >= start);
    el.setAttribute('x', String(x(i)));
  });
  for (const [index, { rows, title }] of statements.entries()) {
    const path = rows.slice(start).map((row, j) => (j ? 'L' : 'M') + x(start + j) + ' ' + (44 - 3.5 * row.yoy)).join(' ');
    paths[2 + index].setAttribute('d', path);
    if (!index) paths[0].setAttribute('d', path + ' L709 184 L64 184Z');
    const marks = elements(plot, 'circle[stroke]').slice(index * 6, index * 6 + 6);
    marks.forEach((el, i) => {
      const row = rows[i];
      display(el, i >= start);
      el.setAttribute('cx', String(x(i)));
      const name = row.quarter + ' · ' + fields[index] + ' ' + signed(row.yoy);
      c.on(el, () => c.dialog(name, title + ' · 亿元\n' +
        row.priorPeriod + '　' + row.previous.toFixed(2) + '\n' + row.period + '　' + row.current.toFixed(2) +
        '\n同比变化 ' + signed(row.yoy), [
        { label: '查看六期底表', run: () => c.evidence(index ? 'receipts' : 'liability') },
      ]), name);
    });
  }
  label(c.root.querySelector('.diaghead .but'), '近 ' + count + ' 季 ');
  c.bind('.diaghead .but', () => c.choose('选择图表区间', ['近 3 季', '近 4 季', '近 6 季'], (_, i) => {
    c.state.values.plotCount = ['3', '4', '6'][i];
    c.refresh();
  }));
}

export function report(c: Controls) {
  const { root, state, bind, route, go, dialog } = c;
  const facts = elements(root, '.fact');
  const panel = root.querySelector<HTMLElement>('.advisor')!;
  const toggle = root.querySelector<HTMLElement>('.tabs .sym')!;
  const heading = panel.querySelector<HTMLElement>('.srchead b')!;
  const body = elements(panel, '.pr');
  // The second fact starts out as a bare text node. Give both claims the
  // same selection affordance without replacing any clickable citations.
  const second = Array.from(facts[1].childNodes).find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  if (second) {
    const span = document.createElement('span');
    span.textContent = second.textContent;
    second.replaceWith(span);
  }
  let current = Number(state.values.statement || 0);
  let opener = facts[current];
  function select(i: number, trigger?: HTMLElement) {
    current = i;
    state.values.statement = String(i);
    const doc = statements[i];
    const { previous, current: amount, yoy } = doc.rows.at(-1)!;
    const page = i ? '16' : '12';
    const rows = i
      ? [['项目', '2026.1–9', '2025.1–9'], ['收到返还', '2.30', '2.16'],
         ['销售收现', amount.toFixed(2), previous.toFixed(2)], ['购买商品', '56.20', '54.18'], ['支付税费', '91.20', '88.60']]
      : [['项目', '2026.09', '2025.09'], ['应付账款', '28.40', '25.30'],
         ['合同负债', amount.toFixed(2), previous.toFixed(2)], ['其他应付款', '31.12', '29.63'], ['应交税费', '20.40', '21.50']];
    display(panel, true);
    toggle.setAttribute('aria-expanded', 'true');
    label(panel.querySelector('.printname'), doc.title + '同期对比');
    body.forEach((line, j) => elements(line, 'span').forEach((cell, k) => { cell.textContent = rows[j][k]; }));
    label(panel.querySelector('.pno'), page);
    label(panel.querySelector('.pager'), page + ' / 26');
    label(panel.querySelector('.formula'), '(' + amount.toFixed(2) + ' − ' + previous + ') ÷ ' + previous + ' = ');
    label(panel.querySelector('.formula b'), signed(yoy));
    label(panel.querySelector('.calc .desc'), i ? '同比口径 · 每期均取前 9 个月累计收现。' : '同比口径 · 每期均取 9 月 30 日余额。');
    label(panel.querySelector('.askctx'), '引用 ' + (i + 1) + ' · ' + fields[i]);
    facts.slice(0, 2).forEach((el, j) => {
      el.querySelector('.cite')?.classList.toggle('sel', i === j);
      el.querySelector('span:nth-of-type(2)')?.classList.toggle('textsel', i === j);
      el.setAttribute('aria-pressed', String(i === j));
    });
    if (trigger) {
      opener = trigger;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }
  function close() {
    display(panel, false);
    toggle.setAttribute('aria-expanded', 'false');
    opener.focus({ preventScroll: true });
  }
  const expand = () => c.evidence(current ? 'receipts' : 'liability');
  const { partial, used, cutoff, conference } = retrieval(c);
  if (cutoff !== '2026.11.02') label(root.querySelector('.meta'), '截至 ' + cutoff);
  if (!conference) label(root.querySelector('.meta .sym'), '可用资料');
  if (partial) {
    label(root.querySelector('.caption .h2'), '茅台的渠道回款 · 部分报告');
    label(root.querySelector('.meta .sym'), '已核实财报');
    label(root.querySelector('.pbjump'), '查看完整补查示例');
    root.querySelector('.leadtext')!.textContent = (used === 5 ? '按计划未追加补查。' : '检索预算已用完，付款条款补查未完成。') +
      '保留两份报表中已核实的数字。仅凭这些资料还不能确定销量变化或经销商是否推迟打款。';
  }
  if (state.tracking) label(root.querySelector('.top .but'), '管理跟踪');
  if (state.values.savedDecisions) {
    label(root.querySelector('.factshead .mut'), '已保存复核结果 · 查看记录');
    bind('.factshead .mut', () => dialog('已保存的判断', state.values.savedDecisions, [
      { label: '继续复核', run: () => go('rev') }, { label: '查看图谱', run: () => go('graph') },
    ]));
  }
  route('.crumb .sub, .caption .version', 'archive');
  bind('.meta .sym', (_, i) => i ? go('archive') : partial ? expand() : citations(c));
  bind('.top .but', () => track(c));
  const tabs: Screen[] = ['report', 'graph', 'audit', 'trace', 'rev'];
  bind('.tab', (_, i) => {
    if (i) return go(tabs[i]);
    dialog('研究结论', root.querySelector('.leadpara')!.textContent!, [
      { label: '核对合同负债', run: () => select(0, facts[0]) },
      { label: '核对销售收现', run: () => select(1, facts[1]) },
      { label: '查看反证', run: () => go('debate') },
    ]);
  });
  bind('.fact', (el, i) => {
    if (i === 2) {
      dialog('付款条款 · 待补证', conference ? '半年报披露了付款方式，但三季报和业绩说明会都未确认条款是否变化。'
        : '半年报披露了付款方式，但三季报未确认条款是否变化。', [
        { label: '核对条款原文', run: () => { state.values.traceStep = '1'; go('trace'); } },
        { label: '设置跟踪', run: () => track(c) },
      ]);
    } else select(i, el);
  });
  bind('.fact .cite', (el, i) => { opener = el; select(i); expand(); });
  bind('.pager > .ico', () => select(1 - current), '切换资产负债表和现金流量表');
  bind('.pager .sym, .pdfpage, .srchead > .ico:nth-last-child(2)', expand, '查看两期原文与六期底表');
  bind('.srchead > .ico:last-child', close, '关闭证据核验');
  bind('.tabs .sym', () => panel.style.display === 'none' ? select(current, toggle) : close());
  c.onEscape(() => panel.style.display === 'none' ? c.back() : close());
  select(current);
  chart(c);
}

const sources = [
  ['2026 年第三季度报告', '2026.10.30', '财务报表', '合同负债与销售收现', '三季度末合同负债为 156.40 亿元，上年同期为 230.00 亿元。', '前 9 个月销售商品、提供劳务收到的现金为 551.20 亿元，上年同期为 520.00 亿元。', '12、16', '26', '期末余额和累计收现方向不同。需要在附注中核对预收与结算政策。'],
  ['2026 年半年度报告', '2026.08.28', '财务报表附注', '合同负债', '合同负债主要为公司向经销商预收的货款。经销商按合同约定的预付比例和付款期限支付货款。', '公司在商品控制权转移时确认收入，结转相应的合同负债。', '35', '128', '它说明经销商按约定付款。要确认三季度是否有变化，还需要对比二、三季度的合同条款。'],
  ['业绩说明会', '2026.11.01', '渠道政策问答', '第 6 问', '经销商的打款政策在三季度是否调整？', '公司按合同约定收取货款。说明会未提供两期付款条款的对比。', '6', '12', '回答仅确认按合同收款。现有记录不足以确认付款期限或预付比例发生变化。'],
];

export function trace(c: Controls) {
  const { root, state, bind, route, go, refresh } = c;
  const { cutoff, conference } = retrieval(c);
  const rounds = conference ? 3 : 2;
  const i = Math.min(Number(state.values.traceStep ?? 1), rounds - 1);
  label(root.querySelector('.meta .sym'), '截至 ' + cutoff);
  if (!conference) {
    label(elements(root, '.meta .sym')[1], '可用资料');
    display(elements(root, '.trBridge')[1], false);
    display(elements(root, '.trNode')[2], false);
    label(root.querySelector('.trMapFt'), '只展示本次范围内的两份财报，未采用说明会材料。');
    label(root.querySelector('.trListHd b'), '财报原文核对');
  }
  const only = state.values.traceOnly === 'yes';
  const [source, date, title, topic, a, b, page, pages, summary] = sources[i];
  const select = (step: number) => {
    state.values.traceStep = String(step);
    refresh();
  };
  const open = () => c.dialog(source + ' · ' + title, topic + '\n' + a + '\n' + b + '\n\n' + summary,
    i === 0 ? [{ label: '查看资产负债表', run: () => showReport(c, 0) }, { label: '查看现金流量表', run: () => showReport(c, 1) }]
      : [{ label: '核对前后两轮', run: () => select(i === 1 && conference ? 2 : i - 1) }, { label: '查看补查对比', run: () => go('probe') }]);
  if (i !== 1) {
    label(root.querySelector('.pdfgrade b'), source);
    label(root.querySelector('.pdfname .small'), '贵州茅台  ·  ' + date);
    label(root.querySelector('.trSub'), title);
    label(root.querySelector('.trPaper b'), topic);
    elements(root, '.trPara').forEach((el, j) => { el.textContent = j ? b : a; });
    label(root.querySelector('.trLabel:last-child'), page);
    label(root.querySelector('.pager'), page + ' / ' + pages);
    label(root.querySelector('.trAnswer'), summary);
    label(root.querySelector('.askctx'), '第 ' + (i + 1) + ' 轮 · ' + topic);
  }
  elements(root, '.trNode').forEach((el, index) => el.classList.toggle('trN2', index === i));
  elements(root, '.trRow').forEach((el, index) => {
    el.classList.toggle('trR1', index === i);
    display(el, index < rounds && (!only || index === i));
  });
  root.querySelector('.trListHd .switchOn')?.classList.toggle('off', !only);
  route('.trGraph', 'graph');
  route('.trAudit', 'audit');
  route('.trReport', 'report');
  route('.trProbe', 'probe');
  route('.trWatch', 'watch');
  bind('.meta .sym', (_, j) => j === 0 ? go('plan') : j === 1 ? citations(c) : go('roles'));
  for (const sel of ['.trNode', '.trRow']) bind(sel, (_, j) => j === i ? open() : select(j));
  bind('.trBridge', (_, j) => select(j + 1));
  bind('.trListHd .sym, .trListHd .switchOn', () => {
    state.values.traceOnly = only ? '' : 'yes';
    refresh();
  }, '仅看选中轮次');
  bind('.srchead > .ico:nth-last-child(2), .pager .sym, .trPaper', open, '打开模拟原文');
  bind('.pager > .ico', (_, j) => select((i + (j === 0 ? rounds - 1 : 1)) % rounds), '切换取证轮次');
}
