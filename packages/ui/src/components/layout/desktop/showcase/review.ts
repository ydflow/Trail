import type { Controls } from './controls';
import { answerFor } from '../sampleEvidence';
import { audit, guard } from './reviewAudit';
import { report, trace } from './reviewEvidence';
import { channel, citations, extract, label, elements, retrieval, showReport, track, unchanged } from './reviewCommon';
import { revisions, watch } from './reviewTracking';

function debate(c: Controls) {
  const { root, state, go, bind, route, dialog } = c;
  const { reportsOnly, conference } = retrieval(c);
  if (state.run) label(root.querySelector('.meta .depth'), state.run.depth);
  if (!conference) label(root.querySelector('.meta .sym'), '查看研究资料');
  const second = !!state.values.debateSecond;
  if (second) {
    label(root.querySelector('.h2'), '经销商是否改变了付款时间？');
    label(root.querySelector('.stepper'), '分歧 2 / 2');
    label(root.querySelector('.askctx'), '分歧 2 · 付款条款');
    label(root.querySelector('.rp'), '合同负债同比下降，可能与经销商的年末备货和预付款节奏变化有关。');
    label(elements(root, '.rp')[1], '调研记录只有批价，没有样本经销商的约定账期和实际到账日。');
    label(root.querySelector('.countertext'), '累计销售收现增长 6%，公司也没有披露条款变更。企业收现总额能反映单个经销商的付款时点吗？');
    label(root.querySelector('.originalClaim'), '预收款减少，');
    label(root.querySelector('.originalClaim .del'), '说明经销商推迟打款。');
    label(root.querySelector('.rulingline'), '对照经销商的付款期限与实际打款日。');
  }
  route('.top .primary, .roleh .act', 'report');
  route('.top .sym:not(.pbjump)', 'audit');
  route('.debateTitle .sym', 'roles');
  bind('.stepper > .ico', () => {
    state.values.debateSecond = second ? '' : 'yes';
    c.refresh();
  }, '切换分歧');
  if (reportsOnly) {
    root.querySelector('.evinspect .guardnote')?.remove();
    label(elements(root, '.rp')[1], '仅凭财报无法判断终端销量和经销商实际打款日，需另行补证。');
    label(elements(root, '.rolerefs .chip')[1], '半年报 p.35');
    const item = elements(root, '.evpart')[2];
    label(item.querySelector('b'), '半年报附注');
    label(item.querySelector('.grade'), 'A 级');
    label(item.querySelector('.small'), '半年报　·　2026.08.28');
    label(item.querySelector('.evnote'), '经销商按合同支付预付款。');
    label(item.querySelector('.evcheck'), '尚未确认条款变化');
  }
  const third = () => {
    if (!reportsOnly) return channel(c);
    state.values.traceStep = '1';
    go('trace');
  };
  bind('.evpart', (_, i) => i === 2 ? third() : showReport(c, i));
  bind('.rolerefs', (_, i) => i ? third() : showReport(c, 0));
  bind('.cite', el => {
    const n = Number(el.textContent);
    if (n === 3) third();
    else showReport(c, n - 1);
  });
  bind('.counter .sym, .counter .tag', () => dialog('如何排除其他解释？',
    '先核实销售收现，再检查合同条款和终端出货。仅有两张报表无法判断经销商是否推迟打款。', [
      { label: '核对现金流', run: () => showReport(c, 1) }, { label: '检查付款条款', run: () => go('trace') },
    ]));
  bind('.rulingactions .but', (_, i) => i ? track(c, !second) : extract(c));
  bind('.chatTop .lucide-search, .meta .sym', () => citations(c), '查找研究资料');
  bind('.guardnote', () => dialog('3 条未采纳的线索', '匿名渠道转述没有样本量。\n终端销量预测没有原始记录。\n网传付款期限缺少生效日期。\n\n这些线索仅供补查，未写入报告。'));
}

function graph(c: Controls) {
  const { bind, state, root, route, dialog, go } = c;
  const cards = elements(root, '.gcard');
  const names = ['期末合同负债', '销售收现', '终端需求', '经销商结算政策', '终端销量', '付款政策'];
  const question = root.querySelector<HTMLElement>('.gtell')!;
  const body = root.querySelector<HTMLElement>('.gbody')!;
  const context = root.querySelector<HTMLElement>('.gctx')!;
  const info = root.querySelector('.gdeskbottom');
  const saved = [state.values.savedDecision0, state.values.savedDecision1];
  label(root.querySelector('.gmeta .cutoff'), retrieval(c).cutoff);
  if (state.values.savedDecisions) {
    const pending = saved.filter(v => !v).length;
    label(root.querySelector('.gmeta b'), pending ? '1 条判断待复核' : '已复核 2 条判断');
    elements(root, '.gdecision').forEach((card, i) => {
      if (!saved[i]) return;
      label(card.querySelector('.pill'), saved[i]);
      label(card.querySelector('.gdnext'), '查看复核记录');
      const text = card.querySelector<HTMLElement>('.gdtext')!;
      text.textContent = state.values['savedText' + i];
      text.title = text.textContent;
      Object.assign(text.style, { display: '-webkit-box', webkitBoxOrient: 'vertical', webkitLineClamp: '2',
        overflow: 'hidden', overflowWrap: 'anywhere' });
      c.on(card.querySelector('.gdnext'), () => dialog('已保存的复核记录', state.values.savedDecisions, [
        { label: '继续复核', run: () => { state.values.reviewIndex = String(i); go('rev'); } },
      ]));
    });
  }
  if (state.tracking) label(root.querySelector('.gact.gsecond .but'), '管理跟踪');
  let zoom = 100;
  let selection = 1;
  const scale = (next: number) => {
    zoom = Math.min(105, Math.max(65, next));
    label(info, zoom + '%');
    body.style.transform = 'scale(' + zoom / 100 + ')';
  };
  const select = (i: number) => {
    selection = i;
    cards.forEach((el, j) => {
      el.classList.toggle('gselect', i === j);
      el.querySelector('.cite')?.classList.toggle('sel', i === j);
    });
    label(context, (names[i] || '全部判断') + ' ');
  };
  function filter(i: number) {
    cards.forEach((el, j) => {
      const visible = i === 0 || j < 2 || j % 2 === i - 1;
      el.style.opacity = visible ? '1' : '0.24';
    });
    label(root.querySelector('.top .sym:last-of-type'), ['筛选', '仅看终端需求', '仅看结算政策'][i]);
  }
  function send() {
    const prompt = question.textContent!;
    const answer = prompt.includes('为什么这条证据改变') ? [
      '合同负债只表示期末预收余额，无法说明消费者买了多少。',
      '销售收现同比增加 6%，与合同负债的降幅方向相反。两项数据都不能单独证明终端需求走弱。',
      '渠道库存和终端销量尚未补齐，需要暂缓判断。',
      '打款节奏可能使余额变动，但尚无证据表明付款条款已经调整。',
      '分地区出货和库存数据能帮助区分销量变化与经销商备货变化。',
      '对照公司披露的预付比例与付款期限才能确认付款条件是否改变。',
    ][selection] : answerFor(prompt).map(x => x.text).join('');
    dialog(prompt, answer || '需要同时核对资产负债表与现金流量表，查看终端销量仍缺哪些证据。', [
      { label: '查看反证与裁决', run: () => go('debate') }, { label: '查看补查对比', run: () => go('probe') },
    ]);
  }
  route('.top .version', 'archive');
  route('.top .sym:has(.lucide-file-text)', 'report');
  bind('.top .sym:last-of-type', () => c.choose('筛选影响路径', ['全部路径', '终端需求', '结算政策'], (_, i) => filter(i)));
  route('.gmeta b', 'rev');
  bind('.gdecision', (_, i) => {
    if (i && !saved[i]) return go('probe');
    state.values.reviewIndex = String(i);
    go('rev');
  });
  route('.gact.gsecond, .genotice', 'watch');
  bind('.gact.gfirst, .gemissing', () => {
    state.question = '如何用分地区销量和渠道库存核对贵州茅台的终端需求？';
    go('plan');
  });
  bind('.ge1, .ge2', (_, i) => showReport(c, i));
  bind('.gcard .cite', (_, i) => showReport(c, i));
  bind('.gefact, .gdech, .gnexth', (_, i) => {
    if (selection !== i) return select(i);
    if (i < 2) return showReport(c, i);
    send();
  });
  bind('.gdeskbottom .sym, .gctx', () => c.choose('选择节点追问', names, (_, i) => select(i)));
  bind('.gctx .lucide-x', () => select(-1), '移除节点');
  bind('.gmod > span', (_, i) => {
    filter(0);
    if (i) dialog('全部关系 · 8 条判断', '本次受影响　终端需求、经销商结算政策\n\n未受影响\n' + unchanged.join('\n'));
    else c.choose('查看影响路径', ['终端需求', '经销商结算政策'], (_, j) => { filter(j + 1); select(j + 2); });
  });
  bind('.gother', () => dialog('未受影响的判断', unchanged.join('\n'), [{ label: '查看复核记录', run: () => go('rev') }]));
  elements(root, '.gdeskbottom > .ico').forEach((el, i) =>
    c.on(el, () => {
      const before = zoom;
      scale(i === 0 ? zoom - 10 : i === 1 ? zoom + 10 : 100);
      if (before === zoom) c.toast(i === 2 ? '图谱已是原始大小。' : '已达到缩放上限或下限。');
    }, ['缩小图谱', '放大图谱', '恢复原始大小'][i]));
  bind('.gmeta .sym', () => { filter(0); scale(100); select(1); c.toast('已恢复完整图谱。'); });
  bind('.gtell, .gdockinside > .lucide-mic', () => c.edit('追问当前判断 · 本地文字演示', question.textContent!, q => {
    if (q.length > 34) return c.toast('请将追问缩短到 34 个字以内。');
    question.textContent = q;
    send();
  }));
  bind('.gdock .send', send, '发送问题');
}

function probe(c: Controls) {
  const { root, bind, route, go } = c;
  const { limit, partial, conference, cutoff } = retrieval(c);
  const budget = partial || limit < 9 ? 12 : limit;
  label(root.querySelector('.meta .sym'), '截至 ' + cutoff);
  if (!conference) {
    label(elements(root, '.meta .sym')[1], '可用资料');
    label(elements(root, '.pbB .chip')[1], '三季报');
  }
  if (partial) {
    label(root.querySelector('.crumb b'), '补查对比 · 完整示例');
    label(root.querySelector('.pbUsage b'), '示例检索');
    label(root.querySelector('.pbHint'), '本次未完成补查。以下为独立回放。');
  }
  label(root.querySelector('.pbCount'), ' / ' + budget + ' 次');
  label(elements(root, '.pbCost')[3].querySelector('span:last-child'), budget - 9 + ' 次');
  const meter = root.querySelector('.pbMeter')!;
  while (meter.childElementCount < budget) meter.append(meter.lastElementChild!.cloneNode());
  route('.top .sym', 'audit');
  route('.top .primary', 'debate');
  route('.meta .sym.violet', 'trace');
  route('.pbLastTitle .act', 'report');
  route('.pbActions .sym', 'graph');
  bind('.meta .sym:not(.violet)', (_, i) => i === 0 ? go('plan') : citations(c));
  bind('.pbCue .cite', () => showReport(c, 0));
  bind('.pbA .chip, .pbFacts .col', (_, i) => showReport(c, i % 2));
  bind('.pbB .chip, .pbTerm', (_, i) => {
    c.state.values.traceStep = i % 2 && !conference ? '0' : String(1 + i % 2);
    go('trace');
  });
  bind('.pbSave', () => extract(c));
  bind('.pbWatch', () => track(c));
  bind('.pbCost', (el, i) => c.dialog(el.textContent!, [
    '财报与渠道材料各自核查，首轮检索 5 次。', '核对合同负债和销售收现，检索 2 次。',
    '核对半年报附注与' + (conference ? '业绩说明会' : '三季报') + '原文，检索 2 次。', '总预算 ' + budget + ' 次，已使用 9 次，剩余 ' + (budget - 9) + ' 次。',
  ][i], [{ label: '查看执行记录', run: () => go('audit') }]));
  if (c.state.savedMethod) label(root.querySelector('.pbSave'), '查看已提炼经验');
}

export function review(c: Controls) {
  const handlers = { debate, report, graph, rev: revisions, watch, audit, guard, trace, probe };
  if (!Object.hasOwn(handlers, c.page)) return;
  if (['debate', 'audit', 'trace', 'probe'].includes(c.page)) c.route('.crumb .sub', 'run');
  if (c.page === 'guard') c.route('.crumb .sub', 'evals');
  handlers[c.page as keyof typeof handlers](c);
}
