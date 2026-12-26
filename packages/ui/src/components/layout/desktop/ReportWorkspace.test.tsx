import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { ResearchReport } from '@finagent/core';
import { withI18n } from '../../../test/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';
import { ReportWorkspace } from './ReportWorkspace';
import type { DesktopIndex } from './useDesktopData';

let restore: () => void;
const observer = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
beforeAll(() => {
  restore = installHappyDom().restore;
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true, value: class { observe() {} unobserve() {} disconnect() {} },
  });
});
afterAll(() => {
  if (observer) Object.defineProperty(globalThis, 'ResizeObserver', observer);
  else Reflect.deleteProperty(globalThis, 'ResizeObserver');
  restore();
});

const index: DesktopIndex = {
  reports: [], runs: [], versions: [], reviews: 0, loading: false, incomplete: false,
};
const report = {
  id: 'synthetic', symbol: '600519.SH', generatedAt: 1, summary: '', strategyId: 'test',
  sections: [
    { key: 'company', title: '公司资料', summary: '公司资料的合成摘要', evidence: [] },
    { key: 'quote', title: '行情', summary: '行情的合成摘要', evidence: [] },
  ],
} as unknown as ResearchReport;

it.each([
  ['zh-CN', '全屏显示', '完整内容'],
  ['en-US', 'Full screen', 'Details'],
] as const)('names the full-screen toggle apart from the node details in %s', async (locale, name, details) => {
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  const labelled = (text: string) => Array.from(node.querySelectorAll('button'))
    .filter(b => (b.getAttribute('aria-label') ?? b.textContent) === text);
  const stage = () => node.querySelector('.jg-stage')!.classList.contains('jg-full');
  const answer = () => node.querySelector('[data-testid=graph-answer]')?.textContent ?? '';
  const click = (button: HTMLButtonElement) => act(async () => button.click());
  try {
    await act(async () => root.render(withI18n(<Provider store={createStore()}>
      <ReportWorkspace report={report} index={index}/>
    </Provider>, locale)));
    expect(labelled(name)).toHaveLength(1);
    const toggle = labelled(name)[0]!;
    const pressed = () => toggle.getAttribute('aria-pressed');
    expect([pressed(), stage()]).toEqual(['false', false]);

    expect(labelled(details)).toHaveLength(2);
    for (const [i, section] of report.sections.entries()) {
      await click(labelled(details)[i]!);
      expect(answer()).toContain(section.summary);
      expect([pressed(), stage()]).toEqual(['false', false]);
    }

    await click(toggle);
    expect([pressed(), stage()]).toEqual(['true', true]);
    await click(toggle);
    expect([pressed(), stage()]).toEqual(['false', false]);

    await click(toggle);
    await act(async () => { toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect([pressed(), stage()]).toEqual(['false', false]);
  } finally {
    await act(async () => root.unmount());
    node.remove();
  }
});
