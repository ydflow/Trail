import { expect, it } from 'bun:test';
import React, { act } from 'react';
import { installHappyDom } from '../../../../test/setupHappyDom';
import { interactions } from './interactions';
import { newSession, type Slide } from './session';
import type { Choice, Controls, Screen } from './controls';
import { views } from './views';
import { review } from './review';

it('traces the same figures across report, evidence, review and tracking without a provider', async () => {
  const { restore } = installHappyDom();
  const { createRoot } = await import('react-dom/client');
  const root = document.createElement('div');
  document.body.appendChild(root);
  const react = createRoot(root);
  const state = newSession();
  let destination: Screen | undefined;
  let dialog: Choice[] = [];
  let source = '';
  let revision = 0;
  let controls = interactions(root);
  const go: Controls['go'] = next => { destination = next; };
  async function render(page: Slide) {
    controls.dispose();
    const View = views[page];
    await act(async () => react.render(<View key={++revision} />));
    controls = interactions(root);
    review({
      ...controls, root, state, page, go,
      refresh() {}, back() {}, toast() {}, edit() {}, choose() {},
      route: (sel, next) => controls.bind(sel, () => go(next)),
      evidence: key => { source = key; },
      dialog: (_, __, actions) => { dialog = actions || []; },
    });
  }
  const find = (query: string, i = 0) => root.querySelectorAll<HTMLElement>(query)[i];
  const press = (query: string, i = 0) => find(query, i).dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  try {
    await render('graph');
    press('.ge2');
    expect(destination).toBe('report');
    await render('report');
    expect(find('.formula').textContent).toContain('551.20 − 520');
    expect(find('.formula b').textContent).toBe('+6%');
    press('.fact');
    expect(find('.pr.mark').textContent).toContain('156.40');
    expect(find('.formula b').textContent).toBe('−32%');
    press('.pager .sym');
    expect(source).toBe('liability');
    controls.escape(() => {});
    expect(document.activeElement === find('.fact')).toBe(true);
    press('.tab', 4);
    expect(destination).toBe('rev');
    await render('rev');
    press('.choose .but');
    await render('rev');
    expect(find('.reviewopen b').textContent).toBe('经销商结算政策');
    press('.choose .but', 1);
    await render('rev');
    press('.footrev .primary');
    expect(state.values.savedDecisions).toContain('终端需求 · 采纳修订');
    expect(state.values.savedDecisions).toContain('结算政策 · 保留原判断');
    dialog.find(action => action.label === '查看跟踪计划')!.run();
    expect(destination).toBe('watch');
    await render('watch');
    press('.wbtm .primary');
    expect(state.tracking).toBe(true);
    await render('watch');
    expect(find('.meta .pill').textContent).toBe('跟踪中');
    press('.wtestlabel .sym');
    expect(state.values.watchTest).toContain('合并同源');
    await render('graph');
    expect(find('.gmeta b').textContent).toBe('已复核 2 条判断');
    expect(find('.gdecision .pill', 1).textContent).toBe('保留原判断');
    await render('report');
    expect(find('.top .but').textContent).toContain('管理跟踪');
    expect(find('.factshead .mut').textContent).toContain('已保存复核结果');
    await render('watch');
    press('.wbtm .primary');
    expect(state.tracking).toBe(false);
    await render('probe');
    press('.pbB .chip', 1);
    expect(destination).toBe('trace');
    await render('trace');
    expect(find('.trSub').textContent).toBe('渠道政策问答');
    press('.trNode', 1);
    await render('trace');
    expect(find('.trSub').textContent).toBe('财务报表附注');
    await render('debate');
    press('.rulingactions .but');
    expect(destination).toBe('learning');
    expect(state.savedMethod).toBe(true);
    await render('audit');
    press('.retry .act');
    expect(find('.whystop').textContent).toContain('重新检索');
    await render('guard');
    press('.top .but');
    expect(state.values.corrected).toBeUndefined();
    press('.guardfooter .primary');
    await render('guard');
    expect(find('.caption .pill').textContent).toContain('核验通过');
    state.values.runState = 'done';
    state.values.planBudget = '6 次';
    await render('report');
    expect(find('.caption').textContent).toContain('部分报告');
    await render('audit');
    expect(find('.measure b', 1).textContent).toBe('6');
    state.values.planProbe = 'off';
    await render('audit');
    expect(find('.measure b', 1).textContent).toBe('5');
    await render('probe');
    expect(find('.crumb b').textContent).toContain('完整示例');
    expect(newSession().tracking).toBe(false);
    expect(newSession().values).toEqual({});
  } finally {
    controls.dispose();
    await act(async () => react.unmount());
    root.remove();
    restore();
  }
});
