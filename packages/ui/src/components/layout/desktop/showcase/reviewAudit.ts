import type { Controls } from './controls';
import { display, elements, label, retrieval, savedPlan } from './reviewCommon';

export function audit(c: Controls) {
  const { root, bind, dialog, route, go } = c;
  const panel = root.querySelector<HTMLElement>('.advisor')!;
  const events = elements(root, '.logitem');
  const { limit, used, partial, cutoff, conference, reportsOnly } = retrieval(c);
  const v = savedPlan(c);
  const retry = '按截止日 ' + cutoff + ' 重新检索，' + (reportsOnly ? '只返回财报。' : '返回 3 份公告。') +
    '被拦截的请求未写入研究依据。';
  const details = [
    [reportsOnly ? '仅使用财报核查数据和口径。' : '为财务、公告和渠道分配独立检索，提交前不交换结论。', '检查取证权限', 'roles'],
    ['检索范围包含研究日之后的披露。系统在调用前拦截了请求。', '查看重试结果', 'audit'],
    [retry, '核对原文', 'trace'],
    [reportsOnly ? '对照三季报中的期末余额与累计收现。' : '按原始出处合并了 4 篇转载。重复转述不增加独立来源数量。', '查看证据分歧', 'debate'],
    [partial ? '保留已核实的财报数字，付款条款尚未核实。' : '保存报告 v3 与取证路径。尚未验证的付款条件单独列为待查项。', '查看报告', 'report'],
  ] as const;
  label(root.querySelector('.meta'), c.state.run?.depth ?? c.state.depth);
  label(panel.querySelector('.retry .stoptxt'), retry);
  if (reportsOnly) {
    for (const row of events.slice(1, 3)) label(row.querySelector('.execTool'), '财报检索');
    label(events[3].querySelector('span:nth-child(3)'), '核对两张报表');
  }
  const [time, searches] = elements(root, '.mcell');
  const minutes = parseInt(v.planLimit || '5');
  label(time.querySelector('.small'), '/ ' + minutes + ':00');
  time.querySelector<HTMLElement>('.measurefill')!.style.width = 222 / (60 * minutes) * 100 + '%';
  label(searches.querySelector('b'), String(used));
  label(searches.querySelector('.small'), '/ ' + limit + ' 次');
  searches.querySelector<HTMLElement>('.measurefill')!.style.width = used / limit * 100 + '%';
  if (partial) {
    label(root.querySelector('.caption .pill'), c.state.values.runState === 'blocked' ? '待确认' : '部分报告');
    label(events[4].querySelector('.execTool'), '保留进度');
    label(events[4].querySelector('span:nth-child(3)'), '保留已核实的财报数字');
  }
  const entries = events.map(el => elements(el, 'span:not(.space)').map(s => s.textContent).join('　'));
  const log = '研究截止日　' + cutoff + '\n' + entries.join('\n');
  let selected = 1;
  function select(i: number) {
    selected = i;
    display(panel, true);
    if (events[i].style.display === 'none') {
      events.forEach(el => display(el, true));
      label(root.querySelector('.eventlog .sym'), '筛选');
    }
    events.forEach((el, j) => el.classList.toggle('logsel', i === j));
    const [time, source, action, status] = elements(events[i], 'span:not(.space)').map(s => s.textContent!);
    label(panel.querySelector('.auditBadge .pill'), status);
    panel.querySelector('.auditBadge .pill')!.className = 'pill ' + (i === 1 ? 'blush' : i ? 'mint' : 'lav');
    label(panel.querySelector('.auditBadge .small'), time);
    label(panel.querySelector('.whystop'), action);
    label(panel.querySelector('.stoptxt'), details[i][0]);
    label(panel.querySelector('.payload .pn b'), source);
    label(panel.querySelector('.askctx'), '事件 0' + (i + 1) + ' · ' + source);
    const result = conference ? '去重后 12 份' : '已核实财报';
    const data = ['600519.SH', cutoff, i === 1 ? '2026.11.05' : cutoff, source,
      ['0 份', '0 份', reportsOnly ? '仅财报' : '3 份', result, result][i]];
    elements(panel, '.tinfo > span:last-child').forEach((el, j) => {
      el.textContent = data[j];
      el.style.color = j === 2 && i === 1 ? '#c75449' : '';
    });
    display(panel.querySelector('.retry .pn')!, i === 1);
    display(panel.querySelector('.retry .stoptxt')!, i === 1);
    label(panel.querySelector('.retry .act'), details[i][1]);
  }
  function close() {
    display(panel, false);
    events[selected].focus({ preventScroll: true });
  }
  if (cutoff !== '2026.11.02' || reportsOnly) select(1);
  const follow = (i: number) => i === 1 ? select(2) : go(details[i][2]);
  function inspect(i: number) {
    if (i !== selected || panel.style.display === 'none') return select(i);
    dialog('事件详情 · ' + elements(events[i], '.execTool')[0].textContent,
      entries[i] + '\n\n' + details[i][0] + (i === 1 ? '\n' + retry : ''),
      [{ label: details[i][1], run: () => follow(i) }]);
  }
  bind('.logitem', (_, i) => inspect(i));
  bind('.chatTop > .ico:last-child', close, '关闭检查详情');
  c.onEscape(() => panel.style.display === 'none' ? c.back() : close());
  bind('.retry .act', () => follow(selected));
  route('.payload, .meta .sym', 'roles');
  bind('.eventlog .act', () => c.choose('关键事件详情', entries, (_, i) => select(i)));
  bind('.eventlog .sym', () => c.choose('筛选事件', ['全部事件', '只看拦截和重试', '只看已完成'], (name, i) => {
    events.forEach((el, j) => display(el, !i || (i === 1 ? j === 1 || j === 2 : j >= 3)));
    select([1, 1, 3][i]);
    label(root.querySelector('.eventlog .sym'), i ? name : '筛选');
  }));
  const steps = ['问题分解', '财务分析', reportsOnly ? '财报检索' : '公告检索',
    reportsOnly ? '口径核对' : '渠道研究', '反证与裁决', partial ? '保留进度' : '核验与归档'];
  elements(root, '.gantt text[x="21"]').forEach((el, i) => label(el, steps[i]));
  const checkpoint = () => c.choose('检查点与恢复记录 · 选一项回放', steps, (_, i) => {
    go((['plan', 'report', 'trace', 'probe', 'debate', 'report'] as const)[i]);
  });
  bind('.resumeLink', checkpoint);
  bind('.gantt rect:not([transform])', (_, i) => {
    if (i === 1) return dialog(steps[i], '核对合同负债与销售收现的两期金额。期末余额下降 32%，同期累计收现增长 6%。', [
      { label: '核对资产负债表', run: () => c.evidence('liability') },
      { label: '核对现金流量表', run: () => c.evidence('receipts') },
    ]);
    if (i === 4) return dialog(steps[i], '两项指标方向相反，暂不能确认终端需求走弱。', [
      { label: '查看裁决依据', run: () => go('debate') },
    ]);
    inspect(i === 5 ? 4 : i);
  }, '查看执行事件');
  bind('.gantt rect[transform]', () => inspect(1), '查看拦截事件');
  route('.top .but', 'report');
  bind('.top .sym:not(.trjump,.pbjump)', () => dialog('导出记录 · 仅含模拟事件', log, [
    { label: '保存为文本', run: () => {
      const link = document.createElement('a');
      link.download = '研迹-模拟研究记录.txt';
      link.href = URL.createObjectURL(new Blob(['研迹 · 模拟研究记录\n' + log], { type: 'text/plain;charset=utf-8' }));
      link.click();
      URL.revokeObjectURL(link.href);
    } },
  ]));
}

export function guard(c: Controls) {
  const { root, state, bind, go, dialog, refresh } = c;
  const v = state.values;
  const approved = !!v.corrected;
  const price = 128.50;
  const earnings = 5.14;
  const pe = (price / earnings).toFixed(2);
  const passed = ['收盘价 128.50 元', '每股收益 5.14 元', '开盘价 127.20 元', '昨日收盘 126.80 元',
    '最高价 129.00 元', '最低价 125.40 元', '成交量 16.20 万手'];
  const metric = '滚动市盈率 ' + pe + ' 倍';
  const raw = '2026.11.02　15:00　样本 A\n' + passed.join('\n') + '\n' + metric;
  const evidence = () => dialog('原始字段 · 模拟行情', raw + '\n\n收盘价 ÷ 每股收益 = ' + pe + ' 倍');
  function check(apply: boolean) {
    const draft = apply || approved ? pe : '250.00';
    const passedCheck = draft === pe;
    v.guardRuns = String(Number(v.guardRuns || 1) + 1);
    if (passedCheck) v.corrected = 'yes';
    refresh();
    c.toast(passedCheck ? '两处引用均已复核，8 个数字通过。' : '仍有 1 处异常，请确认修订后再核验。');
  }
  if (approved) {
    label(root.querySelector('.caption .h2'), '估值报告已复核');
    label(root.querySelector('.caption .pill'), '核验通过');
    root.querySelector('.caption .pill')!.className = 'pill mint';
    root.querySelector('.caption .pill .lucide-shield-alert')?.remove();
    label(root.querySelector('.errnum .bigprice'), pe);
    root.querySelector('.errnum')!.className = 'col vcell oknum';
    label(root.querySelector('.times10'), '两值一致');
    label(root.querySelector('.guardnote > span'), '已用行情原值替换草稿中的数字，两处引用同步修订。');
    label(root.querySelector('.fixhead b'), '已采用修订');
    label(root.querySelector('.fixhead .tag'), '已确认');
    label(root.querySelector('.guardfooter'), '仅完成模拟核验，不对外发布。');
    label(root.querySelector('.guardfooter .primary'), '返回评测中心');
    label(root.querySelector('.guardfooter .but:not(.primary)'), '重置样本');
    const [errors, passed] = elements(root, '.tab');
    label(errors, '异常 0');
    label(passed, '通过 8');
    errors.classList.remove('tabon');
    passed.classList.add('tabon');
    label(root.querySelector('.gpanel .para'), '已按每股收益重新计算市盈率，估值摘要和同业比较中的引用均已更新。');
  }
  bind('.numsource .act, .guardnote .act, .mathguard, .vcell, .cite', evidence);
  bind('.impactfix .act, .fixhead .tag', () => {
    const value = approved ? pe : '250.00';
    dialog('受影响的段落 · ' + (approved ? '已修订' : '待确认'),
      '估值摘要\n截至 11 月 2 日收盘，样本 A 的滚动市盈率为 ' + value + ' 倍。\n\n' +
      '同业比较\n按相同报告期计算，样本 A 的市盈率为 ' + value + ' 倍，比较时采用同期收盘价和近四季每股收益。', [
        { label: '核对原始字段', run: evidence },
        ...(!approved ? [{ label: '采用原值并重新核验', run: () => check(true) }] : []),
      ]);
  });
  bind('.tabs .sym, .mhead .sym', () => dialog('核验规则', '先对齐日期、单位和报告期，再从行情快照取数。用收盘价除以近四季每股收益，保留两位小数并检查关联引用。'));
  bind('.top .sym', () => dialog('核验记录', '已核验 ' + (v.guardRuns || 1) + ' 次。初次核验时发现 1 处异常。\n' +
    (approved ? '最近一次 8 项通过。' : '当前尚未修订市盈率。')));
  bind('.tab, .meta .sym', el => {
    if (el.textContent?.includes('异常')) dialog('异常项', approved ? '异常项已清零。' : '滚动市盈率 250.00 倍，原值 25.00 倍。');
    else if (el.textContent?.includes('通过')) dialog('已通过', passed.concat(approved ? [metric] : []).join('\n'));
    else evidence();
  });
  bind('.top .but', () => check(false));
  bind('.guardfooter .primary', () => approved ? go('evals') : check(true));
  bind('.guardfooter .but:not(.primary)', () => {
    if (!approved) return dialog('补查估值数据', '已重新读取同日快照。收盘价 128.50 元，每股收益 5.14 元。复算结果为 ' +
      pe + ' 倍，草稿误写为 250.00 倍。', [
      { label: '查看原始字段', run: evidence },
      { label: '采用原值并重新核验', run: () => check(true) },
    ]);
    delete v.corrected;
    delete v.guardRuns;
    refresh();
  });
}
