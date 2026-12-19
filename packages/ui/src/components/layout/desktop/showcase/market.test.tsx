import { expect, it } from 'bun:test';
import React, { act } from 'react';
import { installHappyDom } from '../../../../test/setupHappyDom';
import type { Controls, Choice } from './controls';
import { interactions } from './interactions';
import { newSession, type Slide } from './session';
import { views } from './views';
import { market } from './market';
import { companies, financials } from './marketData';

it('keeps missing disclosures out of comparisons and links the case to the original amounts', () => {
  expect(financials(companies[0])).toContain('230.00 → 156.40 亿元');
  expect(financials(companies[0])).toContain('520.00 → 551.20 亿元');
  expect(financials(companies[10])).toContain('无法比较');
});

it('carries the selection from screening to charts and archive, then recomputes portfolio shocks from the simulated weights', async () => {
  const { restore } = installHappyDom();
  const { createRoot } = await import('react-dom/client');
  const root = document.createElement('div');
  document.body.appendChild(root);
  const react = createRoot(root);
  let page: Slide = 'discover';
  let actions: Choice[] = [];
  let save: (text: string) => void = () => { throw new Error('editor not open'); };
  let revision = 0;
  let cleanup = () => {};
  const state = newSession();
  async function render() {
    cleanup();
    const View = views[page];
    await act(async () => react.render(<View key={++revision}/>));
    const handlers = interactions(root);
    cleanup = handlers.dispose;
    const go: Controls['go'] = target => { if (target !== 'desk') page = target; };
    market({
      root, page, state, go, ...handlers, toast() {}, back() {}, refresh() {}, evidence() {},
      route: (selector, target) => handlers.bind(selector, () => go(target)),
      edit: (_, __, setter) => { save = setter; },
      dialog: (_, __, choices) => { actions = choices ?? []; },
      choose: (_, options, pick) => {
        actions = options.map((label, i) => ({ label, run: () => pick(label, i) }));
      },
    });
  }
  const read = (selector: string) => root.querySelector(selector)!.textContent;
  const press = (selector: string, i = 0) => root.querySelectorAll(selector)[i].dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  try {
    await render();
    expect(read('.resultbox .scrhead')).toContain('已选 2 家');
    press('.scrchat .pick');
    await render();
    expect(root.querySelectorAll('.frow:not(.ishead)')).toHaveLength(2);
    press('.scrchat .pick');
    await render();
    press('.frow .checkbox', 3);
    await render();
    expect(read('.resultbox .scrhead')).toContain('已选 3 家');
    press('.resultbox .primary');
    await render();
    expect(read('.ctr3')).toContain('23 个百分点');
    press('.selectname .ico', 1);
    await render();
    expect(read('.ctr0')).not.toContain('海天味业');
    press('.comparemode .top .but');
    actions[0].run();
    await render();
    expect(read('.archtable')).toContain('贵州茅台 / 伊利股份');
    page = 'holding';
    await render();
    expect(read('.scnend')).toContain('−2.60%');
    const slider = root.querySelector('input')!;
    slider.value = '-5';
    slider.dispatchEvent(new Event('input'));
    expect(read('.scnend')).toContain('−1.30%');
    press('.holdchat .pick');
    await render();
    expect(read('.scnend')).toContain('−3.30%');
    press('.posdetail .pos3');
    save('50');
    expect(state.values.marketWeights).toBeUndefined();
    save('20');
    await render();
    expect(read('.scnend')).toContain('−3.00%');
    expect(read('.conc')).toContain('60%');
    press('.holdingmode .widehead .sym', 1);
    await render();
    expect(read('.scnend')).toContain('•••');
    press('.posdetail');
    await render();
    expect(read('.securityname')).toContain('宁德时代');
    press('.chartctrl span', 2);
    await render();
    expect(read('.chartctrl .cpick')).toBe('周 K');
  } finally {
    cleanup();
    await act(async () => react.unmount());
    root.remove();
    restore();
  }
});
