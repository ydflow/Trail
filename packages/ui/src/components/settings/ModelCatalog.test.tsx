import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { ModelCatalog } from './ModelCatalog';

let restoreDom: () => void;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => restoreDom());

const catalog = Array.from({ length: 2200 }, (_, i) => ({ id: 'vendor-' + i, name: 'Model ' + i }));

function List() {
  const [ids, choose] = useState(new Set(['vendor-0', 'vendor-2199']));
  return <>
    <output>{ids.size}</output>
    <ModelCatalog catalog={catalog} choose={choose} ids={ids} defaultId="vendor-0"
      unlisted={new Set(['vendor-2199'])}
      tests={[{ ok: false, message: 'no', modelId: 'vendor-2199', provider: 'local', api: 'openai-completions' }]}
      status={() => 'HTTP 404'}/>
  </>;
}

async function mount() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<List/>, 'zh-CN')));
  return {
    container,
    click: (name: string) => act(async () => {
      const button = Array.from(container.querySelectorAll('button')).find(item => item.textContent === name);
      expect(button).toBeDefined();
      button!.click();
    }),
    close: async () => { await act(async () => root.unmount()); container.remove(); },
  };
}

describe('ModelCatalog', () => {
  it('bounds the rendered list while bulk selection reaches the entire catalog', async () => {
    const view = await mount();
    try {
      const rows = () => view.container.querySelectorAll('.ms-grid button[aria-pressed]');
      expect(rows().length).toBeLessThan(catalog.length);
      await view.click('全选结果');
      expect(view.container.querySelector('output')?.textContent).toBe('2200');
      await view.click('清空已选');
      expect(view.container.querySelector('output')?.textContent).toBe('0');
    } finally { await view.close(); }
  });

  it('adds and clears only matching results, preserving both unlisted and unrelated selections', async () => {
    const view = await mount();
    const count = () => view.container.querySelector('output')?.textContent;
    try {
      const input = view.container.querySelector<HTMLInputElement>('input[type="search"]')!;
      await act(async () => { input.value = 'vendor-2198'; Simulate.change(input); });
      await view.click('全选结果');
      expect(count()).toBe('3');
      await view.click('取消选择结果');
      expect(count()).toBe('2');
      await act(async () => { input.value = ''; Simulate.change(input); });
      await view.click('只看已选');
      const selected = view.container.querySelectorAll('.ms-grid button[aria-pressed=true]');
      expect(Array.from(selected, el => el.textContent).join(' ')).toContain('vendor-2199');
      expect(Array.from(selected, el => el.textContent).join(' ')).toContain('vendor-0');
    } finally { await view.close(); }
  });

  it('keeps the search across status changes and clears it only on reset', async () => {
    const view = await mount();
    try {
      const input = view.container.querySelector<HTMLInputElement>('input[type="search"]')!;
      const rows = () => view.container.querySelectorAll('.ms-grid button[aria-pressed]');
      const search = (value: string) => act(async () => {
        input.value = value;
        Simulate.change(input);
      });
      await search('2199');
      await view.click('只看已选');
      expect(input.value).toBe('2199');
      expect(rows()).toHaveLength(1);
      expect(rows()[0].textContent).toContain('vendor-2199');

      await search('0');
      await view.click('只看失败');
      expect(input.value).toBe('0');
      expect(rows()).toHaveLength(0);
      await view.click('只看失败');
      expect(input.value).toBe('0');
      expect(rows()[0].textContent).toContain('vendor-0');

      await view.click('只看失败');
      await view.click('重置筛选');
      expect(input.value).toBe('');
      expect(rows().length).toBeGreaterThan(2);
      expect(view.container.querySelector('output')?.textContent).toBe('2');
    } finally { await view.close(); }
  });

  it('can isolate a failed model outside the first batch without losing other choices', async () => {
    const view = await mount();
    try {
      await view.click('只看失败');
      const grid = view.container.querySelector('.ms-grid')!;
      expect(grid.textContent).toContain('vendor-2199');
      expect(grid.textContent).toContain('目录外');
      expect(grid.textContent).not.toContain('vendor-0');
      await view.click('取消选择结果');
      expect(view.container.querySelector('output')?.textContent).toBe('1');
      await view.click('只看已选');
      expect(grid.textContent).toContain('vendor-0');
      expect(grid.textContent).not.toContain('vendor-2199');
    } finally { await view.close(); }
  });
});
