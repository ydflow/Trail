import { expect, it } from 'bun:test';
import React, { act } from 'react';
import { installHappyDom } from '../../../../test/setupHappyDom';
import { interactions } from './interactions';
import type { Choice, Controls } from './controls';
import { newSession, type Slide } from './session';
import { views } from './views';
import { lab } from './lab';

it('keeps demo drafts and budget trials separate from the frozen evaluation and simulates rollback', async () => {
  const { restore } = installHappyDom();
  const { createRoot } = await import('react-dom/client');
  const state = newSession();
  let page: Slide = 'learning';
  let choices: Choice[] = [];
  const deferred: (() => void)[] = [];
  let refreshes = 0;
  let editor = '';
  let message = '';
  let save: (input: string) => void = () => { throw new Error('no editor open'); };
  let cleanup = () => {};
  const root = document.createElement('div');
  document.body.appendChild(root);
  const react = createRoot(root);
  const go: Controls['go'] = next => { if (next !== 'desk') page = next; };
  let revision = 0;
  async function render() {
    cleanup();
    const View = views[page];
    await act(async () => react.render(<View key={++revision}/>));
    const handlers = interactions(root);
    cleanup = handlers.dispose;
    lab({
      root, page, state, go, ...handlers,
      refresh() { refreshes++; }, toast() {}, back() {}, evidence() {},
      later: (_, run) => { deferred.push(run); },
      route: (query, destination) => handlers.bind(query, () => go(destination)),
      edit: (_, value, fn) => { editor = value; save = fn; },
      dialog: (_, body, actions) => { message = body; choices = actions || []; },
      choose: (_, options, select) => {
        choices = options.map((label, i) => ({ label, run: () => select(label, i) }));
      },
    });
  }
  const read = (selector: string) => root.querySelector(selector)!.textContent;
  const press = (selector: string) => root.querySelector(selector)!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  try {
    await render();
    press('.rule');
    save('测试草稿');
    await render();
    expect(read('.ruletxt')).toBe('测试草稿');
    expect(state.savedMethod).toBe(true);
    press('.top .but');
    save('名称'.repeat(14));
    expect(editor).toBe('名称'.repeat(14));
    press('.qlaunch .sym');
    choices[1].run();
    await render();
    press('.cardlisted');
    choices[0].run();
    await render();
    expect(read('.methodtitle b')).toBe('合并同源转载');
    press('.methodtitle .pill');
    expect(choices[0].label).toContain('测试草稿');
    choices[0].run();
    await render();
    expect(read('.qlaunch .sym')).toContain('仅当前公司');
    expect(read('.ruletxt')).toBe('测试草稿');
    press('.qlaunch .primary');
    choices.find(action => action.label === '查看实验示例')!.run();
    await render();
    press('.goCard');
    await render();
    expect(read('.chainBox .labhead b')).toBe('C07');
    press('.labtabs .version');
    choices[1].run();
    await render();
    expect(read('.labtabs .version')).toContain('v2.3');
    press('.cbplot text[fill="#d28943"]');
    await render();
    expect(read('.chainBox .labhead b')).toBe('C12');
    expect(read('.chainBox .tag')).toBe('超预算');
    press('.labtitle .sym');
    choices[2].run();
    await render();
    expect(read('.chainBox .labhead b')).toBe('C12');
    expect(read('.chainBox .tag')).toBe('入围');
    expect(read('.cbplot text[fill="#7941cb"]')).toBe('C12');
    press('.labtitle .but');
    await render();
    press('.labtitle .but');
    await render();
    expect(read('.chainBox .labhead b')).toBe('C07');
    press('.labtitle .but');
    await render();
    press('.cxbox rect[width="90"][x="320"]');
    await render();
    expect(read('.cxbox:nth-child(2) text[x="8"]')).toContain('首轮预算');
    press('.labtitle .but:last-child');
    choices[1].run();
    await render();
    expect(read('.cxfoot .tag')).toBe('0.02');
    expect(read('.cxbox .mt')).toContain('第 2 代');
    press('.cxbox rect[x="320"][y="91"]');
    await render();
    press('.labtitle .but:last-child');
    choices[0].run();
    await render();
    expect(read('.cxfoot .tag')).toBe('−0.004');
    expect(read('.cxbox:nth-child(2) text[y="269"]')).toBe('0.20');
    press('.labtitle .but:last-child');
    choices[7].run();
    await render();
    press('.cxbox rect');
    await render();
    expect(read('.cxfoot .tag')).toBe('0.80');
    press('.labtop .primary');
    await render();
    expect(read('.meta')).toContain('C07');
    press('.tabs .tab:nth-child(3)');
    await render();
    expect(read('.evtr.e3 span:nth-child(2)')).toBe('18 / 20');
    expect(read('.caseCount')).toContain('40 道题');
    press('.failureDemo');
    expect(message).toContain('经销商调整备货');
    choices[0].run();
    expect(message).toContain('出口单价');
    press('.top .but:not(.lablaunch)');
    press('.actionbottom .primary');
    const modal = document.createElement('section');
    modal.setAttribute('role', 'dialog');
    document.body.appendChild(modal);
    const before = refreshes;
    deferred.forEach(run => run());
    modal.remove();
    expect(refreshes).toBe(before);
    expect(read('.evalhead .mt')).toContain('模拟复跑 1 次');
    expect(read('.top .but:not(.lablaunch)')).toBe('复跑回归集');
    choices.find(action => action.label.includes('灰度'))!.run();
    await render();
    expect(read('.caption .pill')).toBe('灰度 10%');
    press('.vhcontent .but');
    choices[0].run();
    await render();
    expect(read('.caption .pill')).toBe('已回滚');
    expect(read('.versionrow:first-child .but')).toBe('恢复 v2.4');
    press('.vhcontent .but');
    choices[0].run();
    await render();
    expect(read('.caption .pill')).toBe('灰度 10%');
    expect(newSession().values).toEqual({});
  } finally {
    cleanup();
    await act(async () => react.unmount());
    root.remove();
    restore();
  }
});
