import { answerFor } from '../sampleEvidence';
import { archive } from '../sampleCases';
import { brief, companies, financials, marketAnswer, stock, watchlist } from './marketData';
import type { Choice, Controls, Screen } from './controls';
import { entryPoints, newSession, pendingReviews } from './session';

const nav = ['entry', 'desk', 'discover', 'archive', 'tasks', 'graph', 'thesis', 'portfolio', 'methods', 'evaluation'] as const;
const sections: Partial<Record<Screen, Screen>> = {
  plan: 'entry', roles: 'entry', audit: 'run', debate: 'run', probe: 'run', trace: 'run',
  report: 'archive', watch: 'rev', compare: 'discover', release: 'learning',
  lab: 'evals', combos: 'evals', cov: 'evals', guard: 'evals',
};

function navigation(c: Controls) {
  const { root, state, go, on } = c;
  const active = sections[c.page] ?? c.page;
  const count = root.querySelector('.rail .count');
  if (count) count.textContent = String(pendingReviews(state));
  if (state.values.runState && state.values.runState !== 'running') root.querySelector('.rail .runicon')?.remove();
  root.querySelectorAll('.rail .navitem').forEach((el, i) => {
    const target = entryPoints[nav[i]] ?? 'desk';
    el.classList.toggle('active', target === active);
    if (target === active) el.setAttribute('aria-current', 'page');
    el.setAttribute('data-testid', 'desktop-nav-' + nav[i]);
    on(el, () => go(target));
  });
  c.route('.brand', 'desk', '返回研究台');
  root.querySelector('.labgo')?.setAttribute('data-testid', 'desktop-nav-lab');
  c.route('.labgo', 'lab', '自进化实验室');
  c.route('.recent-heading', 'archive');
  const rows = Array.from(root.querySelectorAll<HTMLElement>('.rail .srow'));
  const list = watchlist(state);
  list.forEach((item, i) => {
    const row = rows[i] ?? rows[0].cloneNode(true) as HTMLElement;
    if (!rows[i]) root.querySelector('.quotes')!.append(row);
    const name = row.querySelector('.sname')!;
    if (name.textContent !== item.name) {
      name.textContent = item.name;
      row.querySelector('svg')?.remove();
      const pct = row.querySelector<HTMLElement>('.pct')!;
      pct.textContent = (item.change > 0 ? '+' : '') + item.change.toFixed(2) + '%';
      pct.style.color = item.change > 0 ? '#d65346' : '#159277';
    }
    row.classList.toggle('selectedquote', c.page === 'stock' && state.company === item.name);
    on(row, () => stock(c, item));
  });
  rows.slice(list.length).forEach(row => row.remove());
  c.bind('.raillead:has(.lucide-plus)', () => {
    const items = companies.filter(item => !list.includes(item));
    if (!items.length) return c.toast('模拟证券已全部加入自选。');
    c.choose('添加自选证券', items.map(item => item.name), name => {
      state.values.marketWatch = [...list.map(item => item.name), name].join(',');
      c.refresh();
    });
  }, '添加自选证券');
  c.bind('.rail .rec', (_, i) => i ? brief(c, companies.find(v => v.name === archive[i].name)!) : go('report'));
  c.bind('.me', () => c.dialog('离线演示', '所有行情、财报和实验均为模拟数据，不会连接账户或执行交易。Alt + ← 返回上一页，Ctrl + N 新建研究。', [
    { label: '模型与权限', run: () => go('roles') },
    { label: '返回研究台', run: () => go('desk') },
    { label: '重置演示', run: () => c.dialog('重新开始体验？', '仅重置本次模拟研究和实验，不修改真实资料。', [
      { label: '确认重置', run: () => { Object.assign(state, newSession()); go('desk'); } },
    ]) },
  ]));
}

function answer(c: Controls, text: string) {
  if (!text.trim()) return c.toast('请输入想核对的问题。');
  const claims = answerFor(text);
  const mode = c.state.values.askMode;
  const context = !c.state.values['detached.' + c.page];
  const actions: Choice[] = [];
  const seen = new Set(claims.flatMap(item => item.sources));
  const captions = { liability: '资产负债表', receipts: '现金流量表', review: '复核记录' };
  for (const key of seen) actions.push({ label: captions[key], run: () => c.evidence(key) });
  const explicit = companies.find(co => text.includes(co.name));
  const market = context && !explicit && marketAnswer(c, mode);
  const item = explicit ??
    (context && c.page === 'stock' ? companies.find(co => co.name === c.state.company) : undefined);
  let body = claims.map(item => item.text).join('');
  if (market) {
    body = market.body;
    actions.splice(0, actions.length, ...market.actions);
  } else if (item && item !== companies[0]) {
    const info = financials(item);
    body = item.name + ' · 模拟三季报\n' + (mode === '快查' ? info.split('\n\n')[0] : info);
    if (mode === '深研') body += '\n\n' + (archive.find(row => row.name === item.name)?.note || '可在证券工作台对比各季财报，核实增长来源。');
    actions.splice(0, actions.length, { label: '证券工作台', run: () => stock(c, item) });
  } else if (!seen.size) {
    actions.push({ label: '查看报告', run: () => c.go('report') });
  } else if (mode === '快查') {
    body = claims.find(claim => claim.kind === '判断')?.text || body.split('。')[0] + '。';
  } else if (mode === '深研') {
    body = body + '\n\n交叉核对\n把 9 月末预收余额和前 9 个月的销售收现分开看。再对照经销商的约定账期、实际付款日和渠道库存，区分回款时点与终端需求。';
    actions.push({ label: '核对判断图谱', run: () => c.go('graph') });
  }
  actions.push({ label: '继续追问', run: () => c.edit('继续追问', '', value => answer(c, value), '发送') });
  c.dialog(text.slice(0, 70), body, actions);
}

function assistant(c: Controls) {
  const { root, state } = c;
  const box = root.querySelector('.asktxt');
  const draft = 'ask.' + c.page;
  const field = document.createElement('textarea');
  field.className = 'asktxt';
  field.rows = 2;
  field.maxLength = 500;
  field.placeholder = box?.textContent || '继续追问';
  field.setAttribute('aria-label', field.placeholder);
  field.value = state.values[draft] ?? '';
  field.oninput = () => { state.values[draft] = field.value; };
  box?.replaceWith(field);
  function send() {
    if (!field.value.trim()) return field.focus();
    answer(c, field.value.trim());
    resetContext();
    state.values[draft] = field.value = '';
  }
  field.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) { e.preventDefault(); send(); }
    if (e.key === 'Escape') field.blur();
  };
  c.bind('.asktools .send', send, '发送');
  c.bind('.pick', el => answer(c, el.textContent?.trim() ?? ''));
  const context = root.querySelector<HTMLElement>('.askctx');
  const key = 'detached.' + c.page;
  const resetContext = () => {
    delete state.values[key];
    if (context) context.style.display = '';
  };
  if (context && state.values[key]) context.style.display = 'none';
  c.bind('.askctx .lucide-x', () => {
    state.values[key] = '1';
    if (context) context.style.display = 'none';
    c.toast('下一次提问不附带当前页面。');
    field.focus();
  }, '移除上下文');
  const modes = root.querySelector('.asktools .modes');
  if (modes) {
    const choices = ['自动', '快查', '深研'].map(mode => {
      const el = document.createElement('span');
      el.textContent = mode;
      c.on(el, () => { state.values.askMode = mode; paint(); });
      return el;
    });
    function paint() {
      for (const el of choices) {
        const selected = el.textContent === (state.values.askMode || '自动');
        el.classList.toggle('on', selected);
        el.setAttribute('aria-pressed', String(selected));
      }
    }
    modes.replaceChildren(...choices);
    paint();
  }
  function append(text: string) {
    const next = [field.value, text].filter(Boolean).join(' ');
    if (next.length > field.maxLength) return c.toast('超过 500 字，已保留原文。');
    state.values[draft] = field.value = next;
    field.focus();
    field.setSelectionRange(next.length, next.length);
  }
  c.bind('.asktools .lucide-plus', () => c.choose('引用示例材料', ['合同负债', '销售收现', '复核记录'], value => {
    append('请核对' + value + '的依据');
  }), '引用材料');
  c.bind('.asktools .lucide-mic', () => {
    c.toast('已填入示例语音转写，未启用麦克风。');
    append('最大的风险是什么？');
  }, '体验语音输入');
  c.bind('.chatTop .lucide-square-pen', () => c.edit('新对话', '', q => {
    answer(c, q);
    resetContext();
  }, '发送'), '新对话');
  c.bind('.chatTop .lucide-panel-right', () => {
    const panel = root.querySelector<HTMLElement>('.advisor');
    if (!panel) return;
    panel.style.display = 'none';
    const restore = document.createElement('button');
    restore.className = 'but';
    restore.textContent = '展开侧栏';
    (root.querySelector('.top') ?? root).append(restore);
    c.on(restore, () => { panel.style.display = ''; restore.remove(); });
  }, '收起侧栏');
}

export function common(c: Controls) {
  navigation(c);
  assistant(c);
  c.route('.trjump', 'trace');
  c.route('.pbjump', 'probe');
  c.route('.lablaunch', 'lab');
  c.bind('.cite', el => c.evidence(el.textContent === '1' ? 'liability' : el.textContent === '2' ? 'receipts' : 'review'));
  const { values } = c.state;
  const text = () => c.root.querySelector<HTMLElement>('.main')!.innerText;
  const copy = async (content: string) => {
    try { await navigator.clipboard.writeText(content); c.toast('已复制示例内容。'); }
    catch { c.dialog('选取并复制', content); }
  };
  c.bind('.miniActions .lucide-copy', () => void copy(c.root.querySelector<HTMLElement>('.response')?.innerText ?? text()), '复制回答');
  const feedback = 'feedback.' + c.page;
  const votes = Array.from(c.root.querySelectorAll('.miniActions .lucide-thumbs-up, .miniActions .lucide-thumbs-down'));
  for (const el of votes) {
    const title = el.classList.contains('lucide-thumbs-up') ? '有帮助' : '需要改进';
    el.setAttribute('aria-pressed', String(values[feedback] === title));
    c.on(el, () => {
      values[feedback] = values[feedback] === title ? '' : title;
      votes.forEach(icon => icon.setAttribute('aria-pressed', String(icon.getAttribute('aria-label') === values[feedback])));
      c.toast(values[feedback] ? '已标记为“' + title + '”。' : '已撤销评价。');
    }, title);
  }
  c.bind('.miniActions .lucide-rotate-cw', () => answer(c, c.root.querySelector('.bubble')?.textContent ?? '有什么依据？'), '重新核对');
  c.bind('.top .lucide-share', () => c.dialog('分享预览', text(), [
    { label: '复制示例内容', run: () => void copy(text()) },
  ]), '分享预览');
  for (const el of Array.from(c.root.querySelectorAll<SVGElement>('.top .lucide-bookmark'))) {
    const key = 'bookmark.' + c.page + (c.page === 'stock' ? c.state.company : '');
    const paint = () => {
      el.style.fill = values[key] ? 'currentColor' : 'none';
      el.setAttribute('aria-pressed', String(!!values[key]));
    };
    paint();
    c.on(el, () => {
      values[key] = values[key] ? '' : '1';
      paint();
      c.toast(values[key] ? '已加入本次演示的收藏。' : '已移除收藏。');
    }, '收藏');
  }
  c.bind('.top .lucide-ellipsis', () => c.dialog('更多操作', '当前位于离线演示中。', [
    { label: '上一页', run: c.back }, { label: '复制当前页', run: () => void copy(text()) },
    { label: '查看档案', run: () => c.go('archive') },
  ]), '更多操作');
}
