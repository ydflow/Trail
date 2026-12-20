import type { Controls } from './controls';
import { elements, label, retrieval, showReport, track, unchanged } from './reviewCommon';

const judgments = [
  {
    name: '终端需求', status: '证据不足',
    before: '合同负债同比下降，说明终端需求持续走弱。',
    after: '合同负债同比下降，但同期销售收现仍在增长。现有证据还不足以判断终端需求是否走弱。',
  },
  {
    name: '经销商结算政策', status: '待补证',
    before: '合同负债减少，说明经销商推迟打款。',
    after: '公司未确认付款条款调整，尚需核实经销商的约定账期与实际打款日期。',
  },
];

export function revisions(c: Controls) {
  const { root, state, bind, route, refresh, go, dialog, toast } = c;
  const v = state.values;
  const i = Number(v.reviewIndex || 0);
  const item = judgments[i];
  const choices = [v.decision0, v.decision1];
  const done = choices.filter(Boolean).length;
  const edit = v['revision' + i];
  const move = (index: number) => {
    v.reviewIndex = String(index);
    refresh();
  };
  const history = () => dialog('复核记录 · 茅台的渠道回款', v.savedDecisions || '尚未保存复核结果。先对每条判断选择采纳、保留或编辑，再保存。', [
    { label: '查看报告', run: () => go('report') }, { label: '查看跟踪计划', run: () => go('watch') },
  ]);
  function decide(value: string) {
    v['decision' + i] = value;
    if (!choices[1 - i]) move(1 - i);
    else refresh();
    toast(item.name + ' · ' + value);
  }
  bind('.top .sym:not(.pbjump), .crumb .sub', history);
  route('.meta .sym', 'report');
  bind('.vselect', (_, j) => j === 0 ? c.evidence('review') : go('report'));
  bind('.stepper > .ico, .reviewclosed', () => move(1 - i), '切换待复核判断');
  label(root.querySelector('.stepper'), (i + 1) + ' / 2');
  label(root.querySelector('.caption .pill'), done === 2 ? '已全部复核' : (2 - done) + ' 条待复核');
  label(root.querySelector('.tab .nt'), String(2 - done));
  bind('.tabs .tab', (_, index) => {
    if (index) return dialog('6 条未受影响的判断', unchanged.join('\n'));
    const pending = judgments.filter((_, j) => !choices[j]);
    if (!pending.length) return dialog('已全部复核', '可在下方保存复核结果，或点选判断继续编辑。');
    c.choose('待复核判断', pending.map(row => row.name), (_, j) => move(judgments.indexOf(pending[j])));
  });
  const full = v.showContext === 'yes';
  root.querySelector('.switchOn')?.classList.toggle('off', full);
  bind('.tabs .sym, .switchOn', () => {
    v.showContext = full ? '' : 'yes';
    refresh();
  }, '切换上下文显示');
  elements(root, '.rt').forEach((row, j) => {
    const id = j ? 1 - i : i;
    label(row.querySelector('.itemno'), '0' + (id + 1));
    label(row.querySelector('b'), judgments[id].name);
    label(row.querySelector('.tag'), choices[id] || judgments[id].status);
    row.querySelector('.tag')?.classList.toggle('mint', !!choices[id]);
  });
  if (i || full) {
    root.querySelector('.old .chgwords')!.textContent = item.before;
    label(root.querySelector('.who'), item.name + ' · 原判断');
    label(root.querySelector('.askquote'), item.before);
  }
  if (i) {
    const { conference } = retrieval(c);
    label(root.querySelector('.askctx'), '判断 02 · 经销商结算政策');
    label(root.querySelector('.refsRev .chip'), '半年报 p.35');
    label(elements(root, '.refsRev .chip')[1], conference ? '业绩说明会' : '三季报');
    const [first, last] = elements(root, '.revchat .para');
    first.textContent = conference
      ? '半年报附注和业绩说明会均提到按合同收款，未说明预付比例或期限发生变化。'
      : '半年报附注提到按合同收款。三季报的期末余额无法确认预付比例或期限发生变化。';
    last.textContent = '销售收现增长也不能证明每家经销商都按时打款。应先核对历史合同和实际到账日。';
    label(root.querySelector('.revchat .pick'), '把付款条款加入跟踪');
  }
  if (i || edit || full) root.querySelector('.new .chgwords')!.textContent = (edit || item.after) +
    (full ? ' 下一步应对照公司原文和独立渠道数据。' : '');
  bind('.reviewopen .rt', () => dialog(item.name + ' · 对照', '原判断　' + item.before + '\n\n修订稿　' + (edit || item.after),
    [{ label: '查看判断图谱', run: () => go('graph') }]));
  bind('.refsRev .chip', (_, j) => {
    if (!i) return showReport(c, j);
    v.traceStep = j && !retrieval(c).conference ? '0' : String(j + 1);
    go('trace');
  });
  bind('.refsRev .sym', () => c.dialog('为什么要改掉这句话？', edit || item.after, [
    { label: '查看反证', run: () => go('debate') }, { label: '设置跟踪', run: () => track(c, !i) },
  ]));
  bind('.choose .but', (_, j) => decide(j ? '保留原判断' : '采纳修订'));
  bind('.choose .sym', () => c.edit('编辑修订 · ' + item.name, edit || item.after, text => {
    if (!text.trim() || text.trim().length > 76) return toast('请填写 1 至 76 个字的修订。');
    v['revision' + i] = text.trim();
    decide('已编辑');
  }));
  label(root.querySelector('.footrev span'), '已复核 ' + done + ' / 2');
  root.querySelector<HTMLElement>('.revtrack')!.style.background =
    'linear-gradient(to right, var(--p) ' + done * 50 + '%, #f0edf4 0)';
  const [later, save] = elements(root, '.footrev .but');
  save.classList.toggle('disabledbtn', !done);
  save.classList.toggle('primary', !!done);
  c.on(later, () => go('desk'));
  c.on(save, () => {
    if (!done) return toast('请先采纳、保留或编辑一条判断。');
    // A decision is only reflected in the graph and the report once saved.
    // Further edits may be left pending without replacing that snapshot.
    v.savedDecisions = judgments.map((row, j) => {
      const choice = choices[j];
      const text = choice === '保留原判断' ? row.before : v['revision' + j] || row.after;
      v['savedDecision' + j] = choice || '';
      v['savedText' + j] = choice ? text : '';
      return row.name + ' · ' + (choice ? choice + '\n' + text : '稍后处理');
    }).join('\n\n');
    toast('复核结果已保存到本次演示。');
    history();
  });
  route('.pairCompare', 'graph');
  bind('.revchat .pick', () => track(c, !i));
  bind('.revchat .cite', (_, j) => c.evidence(j ? 'receipts' : 'liability'));
}

const inventoryChange = '公司披露库存天数从 38 天变为 45 天。';

export function watch(c: Controls) {
  const { root, state, bind, route, refresh, dialog, toast } = c;
  const v = state.values;
  const inventory = !!v.trackInventory;
  const topic = v.watchTopic || '只在公司确认变化后提醒';
  const inventoryOnly = inventory && topic.includes('库存') && !/付款|打款|预付|结算|账期/.test(topic);
  const term = !inventoryOnly && /期限|账期/.test(topic) && !topic.includes('预付');
  const cadence = v.watchCadence || '每个交易日收盘后';
  const duration = v.watchDuration || '观察 90 天';
  const channel = v.watchChannel || '桌面提醒';
  const quiet = channel === '仅记录';
  const scope = inventoryOnly ? '渠道库存' : (term ? '付款期限' : '付款条件') + (inventory ? '与渠道库存' : '');
  const detail = topic + '\n' + [scope, cadence, duration, channel].join(' · ');
  const changed = state.tracking && v.activeWatch !== detail;
  const status = state.tracking ? (changed ? '修改未应用' : '跟踪中')
    : v.watchDraft === detail ? (v.activeWatch === detail ? '已暂停' : '已保存') : '草稿';
  const pick = (title: string, key: string, options: string[]) =>
    c.choose(title, options, value => { v[key] = value; refresh(); });
  const test = () => {
    const results = elements(root, '.wcase').map(row => {
      const [claim, , result] = elements(row, ':scope > span');
      return result.textContent + '　' + claim.textContent;
    });
    if (inventory && !inventoryOnly) results.push((quiet ? '仅记录' : '提醒复核') + '　' + inventoryChange);
    v.watchTest = detail + '\n\n' + results.join('\n');
    dialog('测试结果 · 合并同源后', v.watchTest + '\n\n仅演示，不触发系统通知。', [
      { label: '查看受影响的判断', run: () => c.go('graph') },
    ]);
  };
  route('.crumb .sub', 'rev');
  bind('.top .but', () => {
    v.reviewIndex = inventoryOnly ? '0' : '1';
    c.go('rev');
  });
  route('.meta .sym', 'report');
  label(root.querySelector('.meta .pill'), status);
  label(root.querySelector('.wtopic b'), topic);
  label(root.querySelector('.wftitle .sym'), cadence + ' ');
  if (state.tracking) label(root.querySelector('.crumb b'), '管理跟踪');
  if (inventory || term || quiet) {
    label(root.querySelector('.h2'), scope + '有变化时，' + (quiet ? '只记录' : '提醒我'));
    label(root.querySelector('.wex'), '跟踪公司披露的' + scope + '变化，合并相同来源。');
    label(root.querySelector('.watchchat .bubble'), scope + '真的变了再' + (quiet ? '记录。' : '告诉我。'));
    label(root.querySelector('.watchchat .para'), '我会核对公司原文，合并转载。' +
      (quiet ? '符合条件的披露只记录，不发送提醒。' : '有变化时只提示你复核相关判断。'));
    label(elements(root, '.wnode .routet')[1], '对照上次披露，合并转载和重复内容。');
    label(elements(root, '.wcase')[2].querySelector('span'), '部分地区批价下跌，未披露相关变化。');
    label(root.querySelector('.askctx'), inventoryOnly ? '判断 01 · 终端需求' : inventory ? '终端需求与结算政策' : '判断 02 · 经销商结算政策');
  }
  if (inventoryOnly || term) {
    const change = inventoryOnly ? inventoryChange : '公司将付款期限从 30 天调整为 45 天。';
    label(root.querySelector('.wcase > span'), change);
    label(root.querySelector('.wntitle'), '贵州茅台 · ' + (inventoryOnly ? '渠道库存变化' : '付款期限变更'));
    label(root.querySelector('.wbod'), change + (inventoryOnly ? '还需对照终端销量。' : '可能影响预收款的确认时点。'));
    label(root.querySelector('.wold'), inventoryOnly ? '38 天' : '30 天');
    label(root.querySelector('.wnew'), '45 天');
    label(root.querySelector('.wchange .tag'), inventoryOnly ? '+7 天' : '+15 天');
  }
  if (quiet) {
    label(root.querySelector('.wpheader b'), '记录预览');
    label(root.querySelector('.wcase .tag'), '仅记录');
    label(root.querySelector('.wtestlabel b'), '先试一下记录规则');
    label(elements(root, '.wnode b')[2], '记录相关判断');
  }
  bind('.top .sym', () => dialog('提醒记录 · 本次演示',
    (state.tracking ? '跟踪中\n' + v.activeWatch : status + '\n' + detail) +
    (changed ? '\n\n待应用\n' + detail : '') +
    (v.watchTest ? '\n\n上一次模拟测试\n' + v.watchTest : '\n\n暂未测试。本次仅使用模拟公告。'),
    [{ label: '重新测试', run: test }]));
  bind('.wtopic .but', () => c.edit('编辑提醒条件', topic, text => {
    if (!text.trim() || text.trim().length > 26) return toast('请填写 1 至 26 个字的提醒条件。');
    const apply = (value: string) => {
      v.watchTopic = value.trim();
      v.trackInventory = value.includes('库存') ? 'yes' : '';
      refresh();
    };
    if (text.trim() === topic) return;
    if (/库存|付款|打款|预付|结算|账期/.test(text)) return apply(text);
    c.choose('本地演示支持以下条件', ['公司确认付款条件变化', '公司确认渠道库存变化', '付款条件或渠道库存有变化'], apply);
  }));
  bind('.wftitle .sym', () => pick('检查频率', 'watchCadence', ['每个交易日收盘后', '每周五汇总', '披露后检查']));
  bind('.wnode', (_, i) => c.go((['trace', 'probe', 'graph'] as const)[i]));
  bind('.wtestlabel .sym, .wtestlabel .tag', test);
  bind('.wcase', (row, i) => dialog(row.querySelector('.wsource')!.textContent!,
    row.querySelector('span')!.textContent + '\n\n' + [
      '公司直接披露' + scope + '变化，' + (quiet ? '只记录一次。' : '进入复核队列。'),
      '相同原始公告只保留一条，转载不额外触发提醒。',
      '没有公司披露的' + scope + '变化，调研中的批价不满足触发条件。',
    ][i], [{ label: '测试全部情景', run: test }]));
  route('.wpreview .act', 'graph');
  bind('.watchchat .pick', (_, i) => {
    if (i) v.watchCadence = cadence === '每周五汇总' ? '' : '每周五汇总';
    else {
      v.trackInventory = inventory ? '' : 'yes';
      if (inventory && topic.includes('库存')) delete v.watchTopic;
    }
    refresh();
  });
  if (inventory) label(root.querySelector('.watchchat .pick'), inventoryOnly ? '改为跟踪付款条件' : '取消渠道库存跟踪');
  if (cadence === '每周五汇总') label(elements(root, '.watchchat .pick')[1], '恢复每日收盘后检查');
  // The design places the captions between icons as bare text nodes.
  const footer = root.querySelector('.wbtm')!;
  const options = Array.from(footer.childNodes).filter(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  const durationMenu = () => pick('观察期限', 'watchDuration', ['观察 30 天', '观察 90 天', '观察 180 天']);
  const channelMenu = () => pick('提醒方式 · 模拟', 'watchChannel', ['桌面提醒', '站内通知', '仅记录']);
  options.forEach((node, i) => {
    const span = document.createElement('span');
    span.textContent = i ? channel : duration;
    node.replaceWith(span);
    c.on(span, i ? channelMenu : durationMenu);
  });
  elements(footer, ':scope > .ico').forEach((icon, i) => c.on(icon, i < 2 ? durationMenu : channelMenu, i < 2 ? '观察期限' : '提醒方式'));
  const [save, enable] = elements(footer, '.but');
  if (state.tracking) label(enable, changed ? '应用修改' : '暂停跟踪');
  c.on(save, () => {
    v.watchDraft = detail;
    refresh();
    toast('已保存到本次演示，可随时返回查看。');
  });
  c.on(enable, () => {
    state.tracking = !state.tracking || changed;
    v.watchDraft = detail;
    v.activeWatch = detail;
    refresh();
    toast(changed ? '已更新模拟跟踪条件。' : state.tracking ? '已开启模拟跟踪，不发送真实通知。' : '已暂停模拟跟踪。');
  });
}
