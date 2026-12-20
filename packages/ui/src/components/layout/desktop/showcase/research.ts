import type { Controls } from './controls';
import { citations, display, elements, label, retrieval, savedPlan, showReport } from './reviewCommon';
import { firstQuestion } from './session';
import { companies, stock } from './marketData';

const depths = ['快查', '标准研究', '争议深研'];
const settings = [
  ['截止日期', '2026.11.02', '2026.11.01', '2026.10.31'],
  ['原文检索', 'SAG2 多跳', '关键词检索', '全文检索'],
  ['最多检索', '12 次', '6 次', '16 次'],
  ['最长用时', '5 分钟', '4 分钟', '8 分钟'],
];
const localSources = ['公开资料', '仅用财报', '公开资料与示例笔记'];
const models = ['本地决策模型', '通用模型 A', '检索模型 B', '推理模型 C'];
const roles = ['文档取证', '财务分析', '公告检索', '渠道研究', '反证与裁决', '报告生成'];

function capturePlan(c: Controls) {
  const { question, depth, values } = c.state;
  const settings = Object.fromEntries(Object.entries(values).filter(([key]) => /^(plan|permit|approve|role)/.test(key)));
  settings.planVersion = values.labRelease === '生效中' ? 'v2.4' : 'v2.3';
  return { question, depth, settings };
}

function reset(c: Controls) {
  for (const key of Object.keys(c.state.values)) {
    if (/^(plan|permit|role|approve)/.test(key)) delete c.state.values[key];
  }
  c.state.depth = depths[2];
  c.refresh();
  c.toast('已恢复本次研究的默认设置。');
}

function selectDepth(c: Controls, value: string) {
  c.state.depth = value;
  c.state.values.planDepth = value;
  c.state.values.planBudget = ['6 次', '12 次', '12 次'][depths.indexOf(value)];
  c.state.values.planProbe = value === depths[0] ? 'off' : 'on';
  c.refresh();
}

function toggle(c: Controls, el: HTMLElement, key: string, initial: boolean, title: string) {
  const isOn = () => (c.state.values[key] ?? (initial ? 'on' : 'off')) === 'on';
  el.setAttribute('role', 'switch');
  el.classList.toggle('off', !isOn());
  el.setAttribute('aria-checked', String(isOn()));
  c.on(el, () => {
    c.state.values[key] = isOn() ? 'off' : 'on';
    c.refresh();
  }, title);
}

function entry(c: Controls) {
  const { root, state, go, choose } = c;
  const v = state.values;
  const input = root.querySelector<HTMLInputElement>('.tour-question')!;
  input.value = state.question;
  input.oninput = () => { state.question = input.value; };
  const preview = () => {
    if (!input.value.trim()) { input.focus(); return c.toast('先写下想研究的问题。'); }
    state.question = input.value.trim();
    const other = companies.find((item, i) => i && state.question.includes(item.name));
    if (other) return stock(c, other);
    if (!/茅台|负债|收现|需求|经销|付款|回款|现金|渠道|风险|预收|动销|库存/.test(state.question)) {
      return c.dialog('当前案例的资料范围', '演示按茅台渠道回款案例回放，无法为任意问题生成新的分析。原问题将保留在输入框中。', [
        { label: '使用案例问题', run: () => { state.question = firstQuestion; go('plan'); } },
        { label: '选择其他公司', run: () => go('discover') },
      ]);
    }
    state.company = '贵州茅台';
    go('plan');
  };
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); preview(); }
    if (e.key === 'Escape') input.blur();
  };
  c.bind('.qtools .send, .intentPreview', preview, '预览计划');
  c.bind('.ticker', () => choose('研究证券', companies.map(v => v.name), (_, i) => {
    if (i) stock(c, companies[i]); else input.focus();
  }));
  const setPrompt = (value: string) => {
    if (value.length > input.maxLength) {
      input.focus();
      return c.toast('问题超过 160 字，请先精简。已保留原文。');
    }
    state.question = input.value = value;
    input.focus();
  };
  c.bind('.qtools .lucide-mic', () => {
    c.toast('已填入示例语音转写，未启用麦克风。');
    const previous = input.value.trim();
    setPrompt((previous && previous !== firstQuestion ? previous + ' ' : '') + '经销商推迟打款，能解释合同负债下降吗？');
  }, '体验语音输入');
  c.bind('.qtools .lucide-circle-plus', () => choose('引用示例材料', ['三季报', '资产负债表', '现金流量表', '渠道调研'], material => {
    setPrompt('结合' + material + '核对，' + (input.value.trim() || firstQuestion));
  }), '添加示例材料');
  label(root.querySelector('.qtools .but'), v.planDepth || '自动选择');
  c.bind('.qtools .but', () => choose('研究深度', depths, value => selectDepth(c, value)));
  const tools = elements(root, '.qtools .sym');
  if (v.planDate) label(tools[0], '截至 ' + v.planDate);
  label(tools[1], v.permit2 === 'on' ? localSources[2] : v.permit1 === 'off' ? localSources[1] : localSources[0]);
  c.on(tools[0], () => choose('研究截止日期', settings[0].slice(1), value => { v.planDate = value; c.refresh(); }));
  c.on(tools[1], () => choose('允许使用的示例资料', localSources, (value, index) => {
    v.permit1 = index === 1 ? 'off' : 'on';
    v.permit2 = index === 2 ? 'on' : 'off';
    c.refresh();
  }));
  label(root.querySelector('.intentPreview span'), '建议' + state.depth);
  c.route('.entryRecent .act, .top .sym', 'archive');
  c.bind('.entryrow', (_, i) => i === 0 ? go('rev') : stock(c, companies.find(v => v.name === '宁德时代')!));
  c.bind('.shortcuts .sym', (_, i) => go((['report', 'compare', 'rev'] as const)[i]));
}

function plan(c: Controls) {
  const { root, state, go, choose } = c;
  const v = state.values;
  const fields = ['planDate', 'planSearch', 'planBudget', 'planLimit'];
  c.route('.roleLink', 'roles');
  c.route('.flowstart', 'trace');
  c.route('.flowend', 'probe');
  c.route('.methodline', 'learning');
  if (v.labRelease === '生效中') label(root.querySelector('.methodline span'), '沿用经验库 v2.4');
  c.route('.top .sym', 'archive');
  c.route('.crumb .sub, .h2', 'entry');
  c.bind('.explain', el => {
    const reason = root.querySelector<HTMLElement>('.reasontext')!;
    const folded = reason.style.display !== 'none';
    display(reason, !folded);
    el.textContent = folded ? '展开' : '收起';
    el.setAttribute('aria-expanded', String(!folded));
  });
  const nodes = elements(root, '.nbox');
  const editTask = (el: HTMLElement) => {
    const description = el.querySelector('.nodepara')!;
    c.edit(el.querySelector('b')!.textContent + ' · 取证要求', description.textContent!, text => {
      v['planTask' + el.querySelector('b')!.textContent] = text;
      c.refresh();
    });
  };
  c.bind('.titleplan .but', () => choose('编辑计划 · 选择取证环节',
    nodes.map(el => el.querySelector('b')!.textContent!), (_, i) => editTask(nodes[i])));
  c.bind('.nbox', editTask);
  for (const el of nodes) {
    const task = v['planTask' + el.querySelector('b')!.textContent];
    if (task) {
      el.querySelector('.nodepara')!.textContent = task;
      el.title = task;
    }
  }
  label(root.querySelector('.routetitle b'), '建议用' + state.depth);
  label(root.querySelector('.sets .sethint'), [
    '只读财报，先核对两项数字，不追加补查。', '核对财报和公告，关注证据的披露时间。', '适合存在多种解释、需要独立取证的问题。',
  ][depths.indexOf(state.depth)]);
  elements(root, '.segplan span').forEach((el, i) => {
    el.classList.toggle('picked', depths[i] === state.depth);
    c.on(el, () => selectDepth(c, depths[i]));
  });
  elements(root, '.fieldplan .but').forEach((el, i) => {
    const [title, ...items] = settings[i];
    label(el, v[fields[i]] ?? items[0]);
    c.on(el, () => choose(title, items, value => { v[fields[i]] = value; c.refresh(); }), title);
  });
  elements(root, '.togplan .switchOn').forEach((el, i) =>
    toggle(c, el, i ? 'permit2' : 'planProbe', !i, i ? '使用示例笔记' : '证据不足时补查'));
  const scope = v.permit0 === 'off' ? '未授权财报' : v.permit1 === 'off' ?
    (v.permit2 === 'on' ? '财报与示例笔记' : '仅用财报') : v.permit2 === 'on' ? '公开资料与示例笔记' : '仅用公开资料';
  label(root.querySelector('.meta .sym:last-child'), scope);
  c.route('.meta .sym:has(.lucide-lock-keyhole)', 'roles');
  c.bind('.meta .sym:has(.lucide-calendar-days)', () =>
    choose('截止日期', settings[0].slice(1), date => { v.planDate = date; c.refresh(); }));
  c.bind('.configtitle .sym', () => reset(c));
  if (v.planLimit) label(root.querySelector('.actionbottom .sym'), '最长 ' + v.planLimit);
  c.bind('.actionbottom .primary', () => {
    if (v.permit0 === 'off') return c.dialog('需要公开财报', '没有财报就无法核对本案例的两项数字。请允许读取模拟财报后再开始。', [
      { label: '检查权限', run: () => go('roles') },
    ]);
    state.run = capturePlan(c);
    v.runState = 'running';
    v.statement = '0';
    go('run');
  });
}

function permissions(c: Controls) {
  const { root, state, go, choose } = c;
  const v = state.values;
  c.route('.top .primary', 'plan');
  c.route('.crumb .sub', 'entry');
  c.route('.actionbottom .but', 'audit');
  c.route('.wf7', 'guard');
  c.bind('.top .sym', () => reset(c));
  label(root.querySelector('.routingrow .but'), state.depth);
  c.bind('.routingrow .but', () => choose('研究深度', depths, value => selectDepth(c, value)));
  c.bind('.tabs .tab', (_, i) => {
    if (!i) return c.toast('下方列出各环节的模型与资料范围。');
    if (i === 2) return choose('个人记忆 · 仅限模拟笔记', ['不使用', '使用示例笔记'], (_, j) => {
      v.permit2 = j ? 'on' : 'off'; c.refresh();
    });
    c.dialog('工具权限', '可检索模拟财报、核对公告并执行本地算式。不会访问账户、真实文件、麦克风或外部模型。', [
      { label: '查看执行记录', run: () => go('audit') },
    ]);
  });
  c.bind('.tabs .sym', () => c.dialog('模拟模型', models.join('\n') + '\n\n在下方表格逐项选择。所有模型均为教学角色。'));
  elements(root, '.wfmodel .but').forEach((el, i) => {
    const key = 'role' + i;
    if (v[key]) label(el, v[key]);
    const change = () => choose('为本环节选择模型', models, value => { v[key] = value; c.refresh(); });
    c.on(el, change);
    c.on(el.closest('.wfrow')?.querySelector(':scope > .ico'), change, '调整模型');
  });
  c.route('.wf1 .wfrole', 'trace');
  const allowed: string[] = [];
  elements(root, '.accrow').forEach((el, i) => {
    const key = 'permit' + i;
    const active = (v[key] ?? (i < 2 ? 'on' : 'off')) === 'on';
    const name = Array.from(el.childNodes).find(node => node.nodeType === 3 && node.textContent?.trim())!.textContent!.trim();
    if (active) allowed.push(name);
    const status = el.querySelector<HTMLElement>('.small')!;
    status.textContent = active ? '允许' : '关闭';
    status.className = 'small ' + (active ? 'wfgreen' : 'mt');
    if (active !== (i < 2)) {
      const icon = document.createElement('span');
      icon.textContent = active ? '✓' : '−';
      icon.className = active ? 'wfgreen' : 'mt';
      el.querySelector('svg')?.replaceWith(icon);
    }
    el.setAttribute('role','switch');
    el.setAttribute('aria-checked', String(active));
    c.on(el, () => {
      const change = () => { v[key] = active ? 'off' : 'on'; c.refresh(); };
      if (active || i < 2) return change();
      c.dialog('仅在演示中允许' + name + '？', '将使用虚构记录，不授予本机读取权限。', [
        { label: '允许模拟资料', run: change },
      ]);
    }, name);
  });
  if (allowed.length !== 2 || v.permit2 === 'on' || v.permit0 === 'off' || v.permit1 === 'off') {
    label(root.querySelector('.wfcap .pill'), '允许 ' + allowed.length + ' 类示例');
    label(root.querySelector('.wfinfo span'), '仅在本机模拟授权。不会向模型发送任何内容。');
  }
  c.bind('.wfcap .sym', () => c.dialog('预览发送内容 · 模拟', [
    '问题　' + state.question, '范围　' + (allowed.join('、') || '未授权资料'),
    '仅用于演示，不会实际发送。',
  ].join('\n')));
  elements(root, '.apprrow .switchOn').forEach((el, i) =>
    toggle(c, el, 'approve' + i, true, el.parentElement!.textContent!));
}

function task(c: Controls) {
  const { root, state, go, bind } = c;
  const v = state.values;
  const settings = savedPlan(c);
  const { limit: budget, used, conference, reportsOnly } = retrieval(c);
  const paused = v.runState === 'paused';
  const done = v.runState === 'done';
  const blocked = v.runState === 'blocked';
  const partial = settings.planProbe === 'off' || reportsOnly || (done && budget < 9);
  const finish = () => {
    v.runState = 'done';
    c.refresh();
  };
  const retry = () => c.dialog('示例检索预算已用完', '已保留财报和公告。可授权追加 6 次模拟检索，仅重试付款条款补查，或直接查看已核实的资料。', [
    { label: '追加预算并重试', run: () => {
      settings.planBudget = '12 次'; v.runState = 'running'; c.refresh(); c.toast('已保留前两步，仅重试补查。');
    } },
    { label: '查看部分报告', run: () => { v.runState = 'done'; go('report'); } },
  ]);
  function advance() {
    if (paused) return c.toast('研究已暂停，点击右上方继续。');
    if (blocked || (budget < 9 && !partial && !done)) {
      v.runState = 'blocked';
      c.refresh();
      return;
    }
    if (done) { go('report'); return; }
    finish();
  }
  const action = root.querySelector<HTMLElement>('.top .but')!;
  const status = root.querySelector<HTMLElement>('.meta .pill')!;
  const last = root.querySelector<HTMLElement>('.step.yet')!;
  const live = root.querySelector('.livework span:last-child')!;
  const description = root.querySelector('.step.going .when')!;
  description.textContent = '已用 ' + used + ' / ' + budget + ' 次检索';
  elements(root, '.worker .insight').forEach((el, i) => {
    const key = ['财务分析', '渠道研究'][i];
    if (i === 1 && reportsOnly) el.textContent = '半年报未披露付款条件变化，仍需核实打款时间。';
    if (key && settings['planTask' + key]) el.title = el.textContent = settings['planTask' + key];
  });
  if (state.run) label(root.querySelector('.crumb b'), state.run.depth);
  if (!conference) {
    elements(root, '.worker .chip')[3]?.remove();
    label(root.querySelector('.tabs .nt'), '2 轮');
    label(root.querySelector('.meta .sym:has(.lucide-files)'), '可用资料');
    label(elements(root, '.tl .step.done .stepLead b')[1], reportsOnly ? '核对财报原文' : '核对截至当日的公开资料');
    root.querySelector('.sec .logos')?.remove();
    label(root.querySelector('.sec span'), reportsOnly ? '三季报与半年报 · 查看检索路径' : '按资料范围过滤 · 查看检索路径');
  }
  if (partial) {
    label(root.querySelector('.step.going .stepLead b'), '核对财报，汇总现有证据');
    root.querySelector('.response')!.textContent = reportsOnly ? '已按计划限定为财报，不使用公告或调研材料。' :
      settings.planProbe === 'off' ? '本次未开启补查，报告会标明待核实的判断。' : '本次检索预算已用完，部分报告中已标出未完成的补查。';
    root.querySelector('.planh')?.parentElement?.remove();
    live.textContent = '正在核对财报…';
  }
  if (paused || blocked || done) {
    status.textContent = done ? '已完成' : paused ? '已暂停' : '待确认';
    action.textContent = done ? '查看报告' : paused ? '继续研究' : '失败重试';
    root.querySelector('.step.going .pill.lav')!.textContent = done ? (partial ? '未补查' : '已核对') : status.textContent;
    live.textContent = done ? (partial ? '按计划仅保留已核实的结论。' : '未发现足以确认回款延期的证据。') :
      paused ? '进度已保留，继续后从此处恢复。' : '补查预算不足，已保留前两步。';
    root.querySelector('.sweep')?.remove();
    root.querySelector('.livework .livedot')?.remove();
    if (done) {
      last.querySelector('b')!.textContent = '打开研究报告';
      last.classList.remove('yet');
      last.classList.add('done');
      last.querySelector('.when')!.textContent = '已完成 · 查看原文';
      root.querySelectorAll('.stepdot.going, .stepdot.yet').forEach(el => {
        el.setAttribute('class', 'stepdot done'); el.textContent = '✓';
      });
      label(elements(root, '.tab')[3], '研究报告');
    }
  } else {
    const tick = () => {
      if (document.querySelector('[role="dialog"]') || root.querySelector('textarea:focus')) c.later(1000, tick);
      else advance();
    };
    c.later(7500, tick);
  }
  c.on(action, () => {
    if (done) return go('report');
    if (blocked) return retry();
    v.runState = paused ? 'running' : 'paused';
    c.refresh();
  });
  c.on(last, done ? () => go('report') : blocked ? retry : advance);
  c.route('.execution-link', 'audit');
  const showPlan = () => c.dialog('本次研究计划', [
    state.run!.question, state.run!.depth + ' · 截至 ' + (settings.planDate || '2026.11.02'),
    (settings.planSearch || 'SAG2 多跳') + ' · 最多 ' + budget + ' 次 · 最长 ' + (settings.planLimit || '5 分钟'),
    '经验库 ' + settings.planVersion,
    ...roles.flatMap((name, i) => settings['role' + i] ? [name + '　' + settings['role' + i]] : []),
    ...Object.entries(settings).filter(([key]) => key.startsWith('planTask')).map(([key, text]) => key.slice(8) + '　' + text),
  ].join('\n'), [{ label: '查看执行记录', run: () => go('audit') }]);
  c.bind('.meta .sym:has(.lucide-calendar-days), .top .sym:has(.lucide-clock-3)', showPlan);
  c.route('.crumb .sub', 'plan');
  c.route('.sec', 'trace');
  c.route('.checknote', 'probe');
  c.bind('.meta .sym:has(.lucide-files)', () => citations(c));
  c.bind('.worker', (_, i) => go((['report', 'trace', 'debate'] as const)[i]));
  c.bind('.worker .chip', (_, i) => {
    if (i < 2) return showReport(c, i);
    v.traceStep = String(i - 1);
    go('trace');
  });
  c.bind('.tab', (_, i) => {
    if (i === 0) return c.toast('当前正在查看本次研究进展。');
    go((['run', 'trace', 'debate', 'report', 'probe'] as const)[i]);
  });
  bind('.tabs .sym', el => {
    const rows = elements(root, '.tl > .step.done').slice(0, 2);
    const folded = rows[0].style.display !== 'none';
    rows.forEach(row => display(row, !folded));
    label(el, folded ? '展开已完成' : '收起已完成');
  });
  c.bind('.step.done .stepLead', (_, i) => i === 0 ? showPlan() : go(i === 1 ? 'trace' : 'report'));
}

export function research(c: Controls) {
  if (c.page === 'entry') return entry(c);
  if (c.page === 'roles') return permissions(c);
  if (c.page !== 'plan' && c.page !== 'run') return;
  // Opening the sample task directly must not attach an unrelated unsent draft.
  if (c.page === 'run' && !c.state.run) {
    c.state.run = { question: firstQuestion, depth: depths[2], settings: { planVersion: 'v2.3' } };
  }
  const question = (c.page === 'run' && c.state.run?.question) || c.state.question;
  const values = c.page === 'run' ? savedPlan(c) : c.state.values;
  const title = c.root.querySelector<HTMLElement>('.h2')!;
  if (question) {
    title.textContent = question;
    title.title = question;
    Object.assign(title.style, { whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' });
  }
  if (values.planDate) {
    label(c.root.querySelector('.meta .sym:has(.lucide-calendar-days)'), '截至 ' + values.planDate);
  }
  if (c.page === 'plan') plan(c);
  else task(c);
}
