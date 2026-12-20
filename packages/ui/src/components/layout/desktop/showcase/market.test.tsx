import { expect, it } from 'bun:test';
import React, { act } from 'react';
import { installHappyDom } from '../../../../test/setupHappyDom';
import type { Controls, Choice } from './controls';
import { interactions } from './interactions';
import { newSession, type Slide } from './session';
import { views } from './views';
import { market } from './market';
import { companies, financials, marketAnswer } from './marketData';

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
  let dialogBody = '';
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
    const controls: Controls = {
      root, page, state, go, ...handlers, toast() {}, back() {}, refresh() {}, evidence() {},
      route: (selector, target) => handlers.bind(selector, () => go(target)),
      edit: (_, __, setter) => { save = setter; },
      dialog: (_, text, choices) => { dialogBody = text; actions = choices ?? []; },
      choose: (_, options, pick) => {
        actions = options.map((label, i) => ({ label, run: () => pick(label, i) }));
      },
    };
    market(controls);
    return controls;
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
    press('.screenmode .top .but');
    press('.scrchat .pick');
    await render();
    press('.screenmode .top .but');
    press('.screenmode .top .sym');
    expect(actions).toHaveLength(2);
    expect(actions[1].label).toContain('经营现金流');
    press('.frow .checkbox', 3);
    await render();
    expect(read('.resultbox .scrhead')).toContain('已选 3 家');
    press('.resultbox .primary');
    await render();
    expect(read('.ctr3')).toContain('23 个百分点');
    expect(read('.ctr4')!.match(/未确认/g)).toHaveLength(3);
    press('.ctr4');
    expect(dialogBody).toContain('未披露付款条款');
    press('.comparemode .top .sym');
    actions[2].run();
    actions.find(choice => choice.label === '中芯国际')!.run();
    await render();
    const ends = root.querySelectorAll('.multiplot')[1].querySelectorAll('text[x="325"]');
    expect(ends[0].textContent).toBe('11%');
    expect(ends[1].textContent).toBe('11%');
    expect(ends[0].getAttribute('y')).not.toBe(ends[1].getAttribute('y'));
    press('.comparemode .top .sym');
    actions[2].run();
    actions.find(choice => choice.label === '伊利股份')!.run();
    await render();
    press('.selectname .ico', 1);
    await render();
    expect(read('.ctr0')).not.toContain('海天味业');
    press('.comparemode .top .but');
    actions[0].run();
    await render();
    expect(read('.archtable')).toContain('贵州茅台 / 伊利股份');
    press('.archtable button');
    await render();
    press('.comparelist .sym');
    actions[1].run();
    await render();
    press('.comparemode .tab', 2);
    const compare = await render();
    expect(marketAnswer(compare, '深研')!.body).toContain('市盈率');
    expect(marketAnswer(compare, '深研')!.body).toContain('半年报');
    expect(marketAnswer(compare, '快查')!.body).not.toContain('市净率');
    press('.ctr1');
    expect(dialogBody).toContain('市盈率');
    expect(dialogBody).not.toContain('合同负债');
    press('.comparemode .top .but');
    actions[0].run();
    await render();
    press('.archtable button');
    expect(actions).toHaveLength(2);
    actions[1].run();
    await render();
    expect(read('.comparelist .sym')).toContain('三季报');
    expect(read('.tabon')).toContain('合同负债');
    press('.comparelist .but');
    actions.find(choice => choice.label === '双汇发展')!.run();
    await render();
    press('.comparechat .pick', 1);
    actions[0].run();
    await render();
    expect(read('.archtable')).toContain('双汇发展');
    press('.archiveview .widehead .sym');
    save('宁德时代');
    const archive = await render();
    expect(marketAnswer(archive, '深研')!.body).toContain('宁德时代');
    expect(marketAnswer(archive, '深研')!.body).not.toContain('茅台');
    expect(read('.archtable')).toContain('宁德时代');
    expect(root.textContent).not.toContain('茅台');
    press('.rtitle .ico', 1);
    await render();
    expect(root.querySelector('.arhead')).toBeNull();
    press('.rtitle .ico');
    await render();
    expect(root.querySelector('.arhead')).not.toBeNull();
    press('.archiveview .widehead .but');
    save('电池公司');
    await render();
    press('.archfilters .rounded', 0);
    await render();
    press('.archiveview .widehead .but');
    save('全部公司');
    await render();
    expect(read('.archfilters')).toContain('电池公司');
    expect(read('.archfilters')).toContain('全部公司');
    page = 'holding';
    const portfolio = await render();
    expect(read('.scnend')).toContain('−2.60%');
    const slider = root.querySelector('input')!;
    slider.value = '-5';
    slider.dispatchEvent(new Event('input'));
    expect(read('.scnend')).toContain('−1.30%');
    expect(marketAnswer(portfolio, '深研')!.body).toContain('−1.30%');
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
    const hidden = await render();
    expect(marketAnswer(hidden, '深研')!.body).not.toContain('%');
    expect(read('.scnend')).toContain('•••');
    press('.posdetail');
    await render();
    expect(read('.securityname')).toContain('宁德时代');
    press('.chartctrl .sym', 1);
    actions[2].run();
    await render();
    expect(root.querySelector<HTMLElement>('.evRow')!.style.display).toBe('none');
    expect(read('.evBody')).toContain('10.30');
    press('.chartctrl span', 2);
    await render();
    expect(read('.chartctrl .cpick')).toBe('周 K');
    page = 'holding';
    await render();
    press('.holdingmode .widehead .sym', 1);
    await render();
    for (const [index, ratio, impact] of [[1,'85%','−1.70%'],[2,'50%','−1.20%'],[0,'92%','−2.60%']] as const) {
      press('.pickaccount');
      actions[index].run();
      await render();
      expect(read('.allocbody')).toContain(ratio);
      expect(read('.scnend')).toContain(impact);
      expect(root.textContent).not.toMatch(/NaN|undefined/);
    }
    expect(newSession().market).toEqual({ folders: [], filters: [], comparisons: [] });
  } finally {
    cleanup();
    await act(async () => react.unmount());
    root.remove();
    restore();
  }
});
