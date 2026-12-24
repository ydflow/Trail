import type { Controls } from './controls';
import { evaluate, release } from './labReview';
import { experiment } from './labSearch';
import { label } from './reviewCommon';
import { original } from './views/LearningView';

const published = [
  ['合并同源转载', '来源判断', '把报道追溯到首次披露。同一份公告的转载只算一份依据。'],
  ['按实际披露日核对可用资料', '时间核验', '以公告首次公开日为准，剔除研究截止日之后才披露的资料。'],
  ['剔除非经常性损益后再比较利润', '财报分析', '对照净利润和扣非净利润，单列资产处置和补贴的贡献。'],
  ['换算币种后再对比营收', '跨市场', '先统一报表币种，并列明采用的汇率和日期。'],
  ['标记未经核实的渠道说法', '来源判断', '将访谈与公司披露分开，未获交叉印证的说法不作为定论。'],
  ['区分预测期与报告期', '时间核验', '单独标注预测，禁止将尚未公布的业绩当作已实现结果。'],
  ['比较单季与累计现金流', '财报分析', '从累计值中扣除前期累计值，得到单季现金流。'],
  ['对齐财务年度', '跨市场', '比较前先核实每家公司的财年截止日期。'],
];

const categories = ['研究方法', '路由规则', '检索策略'];
const keys = ['labTitle', 'labWhen', 'labAction', 'labSkip', 'labMissing', 'labScope'];
const fields = ['经验名称', '何时使用', '需要补查', '何时跳过', '证据不足时', '适用范围'];
const defaultScope = '适用于同类公司';
const alternativeRules = [
  original,
  ['先区分查数与争议研究', '问题涉及多个存在分歧的解释时。', '分别安排支持与反对路径，独立提取证据。', '只需要查找一个公开数字时，直接定位原表。', '保留未解决的疑点，不自动裁决。'],
  ['从报表项目追溯到附注', '报表列示的总额不足以解释变化时。', '先定位原表，再查附注、会计政策和上期同口径表格。', '原文已包含口径与明细时，停止扩展。', '给出已查阅的资料和缺失的原文位置。'],
];

function library(c: Controls) {
  const { root, state, bind, go, choose, edit, toast, dialog, refresh } = c;
  const values = state.values;
  const category = Number(values.labCategory || 0);
  if (values.labRelease && values.labRelease !== '已回滚') {
    root.querySelector('.widehead .mut')!.textContent = 'v2.4 · ' + values.labRelease;
  }
  const draft = (group: number) => keys.map((key, i) =>
    values[key + group] || alternativeRules[group][i] || defaultScope);
  const labels = draft(category);
  root.querySelectorAll<HTMLElement>('.methodtitle b, .ruletxt').forEach((node, i) => {
    node.textContent = labels[i];
    node.style.overflowWrap = 'anywhere';
  });
  const status = root.querySelector('.methodtitle .pill');
  if (status && (values['savedRule' + category] || (!category && state.savedMethod))) status.textContent = '已暂存';
  const history = (group: number): string[][] => JSON.parse(values['labDrafts' + group] || '[]');
  const drafts = history(category);
  if (drafts.length) c.on(status, () => choose('恢复之前的草稿', drafts.map((row, i) => {
    const newer = drafts[i - 1] || labels;
    const changed = row.findIndex((field, k) => k > 0 && field !== newer[k]);
    return `${i + 1}. ${row[0]}` + (changed > 0 ? ` · ${fields[changed]} · ${row[changed]}` : '');
  }), (_, i) => save(drafts[i])), '恢复之前的草稿');
  label(root.querySelector('.qlaunch .sym'), labels[5]);
  function save(next: string[], group = category) {
    const current = draft(group);
    if (current.some((value, i) => value !== next[i])) {
      const previous = history(group).filter(row => row.some((value, i) => value !== next[i]));
      values['labDrafts' + group] = JSON.stringify([current, ...previous].slice(0, 10));
    }
    keys.forEach((key, i) => { values[key + group] = next[i]; });
    values.labCategory = String(group);
    if (!group) state.savedMethod = true;
    values['savedRule' + group] = 'yes';
    refresh();
    toast('已暂存到本次演示，可切换页面后继续编辑。');
  }
  function scope() {
    choose('适用范围', [defaultScope, '仅当前公司', '跨行业通用'], value =>
      save(labels.map((text, i) => i === 5 ? value : text)));
  }
  function change(i: number, create = false) {
    if (i === 5) return scope();
    const title = create ? '新建' + categories[category] : fields[i];
    const limit = i ? 46 : 23;
    function submit(input: string) {
      const value = input.trim().replace(/\s+/g, ' ');
      if (!value || Array.from(value).length > limit) return edit(title + ' · 请输入 1 至 ' + limit + ' 个字', input, submit);
      const template = create ? [...alternativeRules[category], defaultScope] : labels;
      save(template.map((text, index) => index === i ? value : text));
    }
    edit(title, create ? '' : labels[i], submit);
  }
  function inspect(index: number) {
    const [title, categoryName, detail] = published[index];
    dialog(title, categoryName + '\n' + detail, [{
      label: '复制为候选草稿', run() {
        save([title, '研究涉及' + categoryName + '时。', detail, '原始材料已充分说明时，跳过重复核查。',
          '标明缺失材料，保留待核实状态。', defaultScope], 0);
        toast('已复制，可点选每一行编辑。');
      },
    }]);
  }
  function list(match: (row: string[]) => boolean) {
    const rows = published.filter(match);
    if (!rows.length) return toast('没有匹配的经验，请换一个关键词。');
    choose('已发布的经验', rows.map(row => row[0]), (_, i) => inspect(published.indexOf(rows[i])));
  }
  bind('.tabs .tab', (tab, i) => {
    values.labCategory = String(i);
    refresh();
  });
  root.querySelectorAll('.tabs .tab').forEach((tab, i) => tab.classList.toggle('tabon', i === category));
  bind('.tabs .sym', () => edit('演示笔记 · 仅保留在本次预览', values.labNote || '', text => {
    values.labNote = text;
    toast('演示笔记已更新，不会加入候选经验。');
  }));
  c.route('.top .sym', 'release');
  bind('.top .but', () => change(0, true));
  bind('.methodtitle', () => choose('编辑候选草稿', fields, (_, i) => change(i)), '编辑候选草稿');
  bind('.rule', (_, i) => change(i + 1));
  bind('.qlaunch .sym', scope);
  bind('.qlaunch .but', (_, i) => {
    if (!i) return save(labels);
    if (!category && labels.every((value, i) => value === (original[i] || defaultScope))) return go('lab');
    dialog('打开实验示例', '编辑内容仅保存在草稿中。实验室将演示原始回款案例的固定结果。', [
      { label: '查看实验示例', run: () => go('lab') },
    ]);
  });
  bind('.rtitle .mut', () => list(() => true), '查看全部已发布经验');
  bind('.rtitle .sym', () => choose('按类型筛选', ['全部', ...new Set(published.map(row => row[1]))],
    (type, i) => list(row => !i || row[1] === type)));
  bind('.rtitle > .ico', () => edit('搜索已发布的经验', '', text => list(row => row.join(' ').includes(text.trim()))), '搜索已发布经验');
  bind('.cardlisted', (_, i) => inspect(i));
  c.route('.metasm .act', 'probe');
  c.route('.legalexample', 'debate');
  bind('.learnchat .pick', () => dialog(fields[3], labels[3], [{ label: '编辑跳过条件', run: () => change(3) }]));
}

export function lab(c: Controls) {
  switch (c.page) {
    case 'learning': return library(c);
    case 'evals': return evaluate(c);
    case 'release': return release(c);
    case 'lab': case 'combos': case 'cov': return experiment(c);
  }
}
