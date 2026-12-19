import { answerFor } from '../sampleEvidence';
import { archive } from '../sampleCases';
import { brief, companies, financials, stock, watchlist } from './marketData';
import type { Choice, Controls, Screen } from './controls';
import { entryPoints, newSession } from './session';

const nav = ['entry', 'desk', 'discover', 'archive', 'tasks', 'graph', 'thesis', 'portfolio', 'methods', 'evaluation'] as const;
const sections: Partial<Record<Screen, Screen>> = {
  plan: 'entry', roles: 'entry', audit: 'run', debate: 'run', probe: 'run', trace: 'run',
  report: 'archive', watch: 'rev', compare: 'discover', release: 'learning',
  lab: 'evals', combos: 'evals', cov: 'evals', guard: 'evals',
};

function navigation(c: Controls) {
  const { root, state, go, on } = c;
  const active = sections[c.page] ?? c.page;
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
  const actions: Choice[] = [];
  const seen = new Set(claims.flatMap(item => item.sources));
  const captions = { liability: '资产负债表', receipts: '现金流量表', review: '复核记录' };
  for (const key of seen) actions.push({ label: captions[key], run: () => c.evidence(key) });
  const item = companies.find(co => text.includes(co.name)) ??
    (c.page === 'stock' ? companies.find(co => co.name === c.state.company) : undefined);
  let body = claims.map(item => item.text).join('');
  if (item && item !== companies[0]) {
    body = item.name + ' · 模拟三季报\n' + financials(item);
    actions.splice(0, actions.length, { label: '证券工作台', run: () => stock(c, item) });
  } else if (!seen.size) {
    const facts = c.root.querySelector('.response, .insight, .leadtext, .reasontext')?.textContent;
    if (facts) body = '当前资料能确认的是\n' + facts.trim() + '\n\n如需验证其他判断，请查看原文或调整研究问题。';
    actions.push({ label: '查看报告', run: () => c.go('report') });
  }
  actions.push({ label: '继续追问', run: () => c.edit('继续追问', '', value => answer(c, value)) });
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
    state.values[draft] = field.value = '';
  }
  field.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) { e.preventDefault(); send(); }
    if (e.key === 'Escape') field.blur();
  };
  c.bind('.asktools .send', send, '发送');
  c.bind('.pick', el => answer(c, el.textContent?.trim() ?? ''));
  c.bind('.askctx .lucide-x', () => root.querySelector('.askctx')?.remove(), '移除上下文');
  c.bind('.asktools .modes', el => c.choose('提问模式', ['自动', '快查', '深研'], value => {
    state.values.askMode = value;
    el.textContent = value;
  }));
  c.bind('.asktools .lucide-plus', () => c.choose('引用示例材料', ['合同负债', '销售收现', '复核记录'], value => {
    state.values[draft] = field.value = '请核对' + value + '的依据';
    field.focus();
  }), '引用材料');
  c.bind('.asktools .lucide-mic', () => {
    state.values[draft] = field.value = '最大的风险是什么？';
    field.focus();
    c.toast('已填入示例语音转写，未启用麦克风。');
  }, '体验语音输入');
  c.bind('.chatTop .lucide-square-pen', () => c.edit('新对话', '', q => answer(c, q)), '新对话');
  c.bind('.chatTop .lucide-panel-right', () => {
    const panel = root.querySelector<HTMLElement>('.advisor');
    if (!panel) return;
    panel.style.display = 'none';
    const restore = document.createElement('button');
    restore.className = 'but';
    restore.textContent = '展开侧栏';
    root.querySelector('.top')?.append(restore);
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
  c.bind('.miniActions .lucide-thumbs-up, .miniActions .lucide-thumbs-down', el => {
    values['feedback.' + c.page] = el.classList.contains('lucide-thumbs-up') ? '有帮助' : '需要改进';
    c.toast('本次演示已标记为“' + values['feedback.' + c.page] + '”。');
  }, '评价回答');
  c.bind('.miniActions .lucide-rotate-cw', () => answer(c, c.root.querySelector('.bubble')?.textContent ?? '有什么依据？'), '重新核对');
  c.bind('.top .lucide-share', () => c.dialog('分享预览', text(), [
    { label: '复制示例内容', run: () => void copy(text()) },
  ]), '分享预览');
  c.bind('.top .lucide-bookmark', el => {
    const key = 'bookmark.' + c.page;
    values[key] = values[key] ? '' : '1';
    el.style.fill = values[key] ? 'currentColor' : 'none';
    c.toast(values[key] ? '已加入本次演示的收藏。' : '已移除收藏。');
  }, '收藏');
  c.bind('.top .lucide-ellipsis', () => c.dialog('更多操作', '当前位于离线演示中。', [
    { label: '上一页', run: c.back }, { label: '复制当前页', run: () => void copy(text()) },
    { label: '查看档案', run: () => c.go('archive') },
  ]), '更多操作');
}
