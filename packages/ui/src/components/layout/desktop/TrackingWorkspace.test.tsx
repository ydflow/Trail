import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import type { TrackingCommand, TrackingTrial } from '@finagent/core';
import { FinagentClientProvider, fallbackClient } from '../../../client';
import { withI18n } from '../../../test/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';
import type { DesktopIndex } from './useDesktopData';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

type Reply = { ok: true; data: object } | { ok: false; error: { code: string; message: string } };
const samples = (from: number): Reply => ({ ok: true, data: { rules: [], events: [],
  trial: [{ result: 'hit', from, to: 20 }, { result: 'duplicate' }, { result: 'unrelated' }] satisfies TrackingTrial[] } });
const refused: Reply = { ok: false, error: { code: 'TRACKING_UNAVAILABLE', message: 'Check the rule, original evidence and access.' } };
const isolated = '以上 3 条为测试材料';
const pair = { current: { reportId: 'report-1', symbol: '600519.SH', generatedAt: 1_700_000_000_000, blocked: false,
  rows: [{ key: 'demand', topic: 'demand', state: 'open', title: '', text: '', links: [] }] } };

async function mount(reply: (threshold: number) => Promise<Reply>) {
  const { createRoot } = await import('react-dom/client');
  const { TrackingWorkspace } = await import('./TrackingWorkspace');
  const tried: number[] = [];
  const client = { ...fallbackClient, research: {
    ...fallbackClient.research!,
    review: async () => ({ ok: true, data: { pair } }),
    tracking: async (input: TrackingCommand) => {
      if (input.action !== 'trial') return refused;
      tried.push(input.spec.threshold);
      return reply(input.spec.threshold);
    },
  } } as unknown as typeof fallbackClient;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<Provider store={createStore()}>
    <FinagentClientProvider client={client}>
      <TrackingWorkspace route={{ symbol: '600519.SH', reportId: 'report-1' }} aside={null}
        index={{ tracking: { rules: [], events: [] } } as unknown as DesktopIndex}/>
    </FinagentClientProvider>
  </Provider>, 'zh-CN')));
  const find = <T extends HTMLElement>(id: string) => container.querySelector<T>('[data-testid="' + id + '"]')!;
  const click = (id: string) => act(async () => find(id).click());
  await click('track-edit');
  const input = () => find<HTMLInputElement>('track-threshold');
  return {
    tried, click, input,
    type: (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input()), 'value')!.set!.call(input(), value);
      input().dispatchEvent(new Event('input', { bubbles: true }));
    }),
    alerts: () => Array.from(container.querySelectorAll('[role="alert"]')).map(node => node.textContent),
    hint: () => container.querySelector('#' + input().getAttribute('aria-describedby'))?.textContent,
    state: () => ({ samples: container.querySelectorAll('[data-testid="track-sample"]').length,
      isolated: container.textContent!.includes(isolated),
      ready: !find<HTMLButtonElement>('track-activate').disabled }),
    first: () => find('track-sample').textContent,
    async close() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

const none = { samples: 0, isolated: false, ready: false };
const all = { samples: 3, isolated: true, ready: true };
const hint = '最小变动须在 0 到 10000 之间，最多两位小数。';
const retry = '测试未完成，请点击「重新测试」再试。';

it('explains a threshold the service refuses, keeps the input and recovers from 0.125 to 0.12', async () => {
  const view = await mount(async threshold => threshold === 0.125 ? refused : samples(30));
  try {
    expect(view.state()).toEqual(all);
    await view.type('0.125');
    expect(view.state()).toEqual(none);
    expect(view.alerts()).toEqual([hint]);
    expect(view.hint()).toBe(hint);
    expect(view.input().getAttribute('aria-invalid')).toBe('true');
    expect(view.input().value).toBe('0.125');
    await view.type('0.12');
    expect(view.state()).toEqual(all);
    expect(view.alerts()).toEqual([]);
    expect(view.input().hasAttribute('aria-invalid')).toBe(false);
    expect(view.input().value).toBe('0.12');
    expect(view.tried).toEqual([0, 0.12]);
  } finally { await view.close(); }
});

it('accepts the limits and explains values outside them or an empty input', async () => {
  const view = await mount(async () => samples(30));
  try {
    for (const value of ['10000.01', '-0.01', '0.001', '']) {
      await view.type(value);
      expect([value, view.state(), view.alerts(), view.input().value]).toEqual([value, none, [hint], value]);
      await view.click('track-edit');
      expect([value, view.alerts()]).toEqual([value, [hint]]);
      await view.click('track-edit');
      expect(view.input().value).toBe(value);
    }
    for (const value of ['10000', '0', '0.29', '1.15']) {
      await view.type(value);
      expect([value, view.state(), view.alerts()]).toEqual([value, all, []]);
    }
    expect(view.tried).toEqual([0, 10000, 0, 0.29, 1.15]);
  } finally { await view.close(); }
});

it('shows a failed trial and clears it after a successful retry', async () => {
  for (const failure of [async () => refused, async () => { throw Error('offline'); }]) {
    let broken = true;
    const view = await mount(async () => broken ? failure() : samples(30));
    try {
      expect(view.state()).toEqual(none);
      expect(view.alerts()).toEqual([retry]);
      await view.click('track-trial');
      expect(view.alerts()).toEqual([retry]);
      broken = false;
      await view.click('track-trial');
      expect(view.state()).toEqual(all);
      expect(view.alerts()).toEqual([]);
      expect(view.tried).toEqual([0, 0, 0]);
    } finally { await view.close(); }
  }
});

it('ignores a late trial of an earlier threshold', async () => {
  const waiting = new Map<number, (value: Reply) => void>();
  const view = await mount(threshold => new Promise(resolve => { waiting.set(threshold, resolve); }));
  const answer = (threshold: number, value: Reply) => act(async () => waiting.get(threshold)!(value));
  try {
    await view.type('0.125');
    await answer(0, samples(31));
    expect(view.state()).toEqual(none);
    expect(view.alerts()).toEqual([hint]);
    await view.type('5');
    await view.type('6');
    await view.type('0.12');
    expect(view.state()).toEqual(none);
    expect(view.alerts()).toEqual([]);
    await answer(0.12, samples(30));
    await answer(5, refused);
    await answer(6, samples(31));
    expect(view.state()).toEqual(all);
    expect(view.first()).toContain('30亿元');
    expect(view.alerts()).toEqual([]);
  } finally { await view.close(); }
});
