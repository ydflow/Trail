import { expect, it } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
import { buildAlertRule } from '../../atoms';
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';

it('keeps a news alert draft after read and write failures and retries once', async () => {
  const dom = installHappyDom();
  const { createRoot } = await import('react-dom/client');
  const { AlertList } = await import('./AlertList');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const store = createStore();
  const offline = { ok: false as const, error: { code: 'OFFLINE', message: 'read denied' } };
  let read = 0;
  let writes = 0;
  const client: FinagentClient = { ...fallbackClient, alerts: {
    loadRules: async () => ++read === 2 ? offline : { ok: true, data: [] },
    listEvents: async () => offline,
    saveRules: async rules => {
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({ type: 'new_news', symbol: '600519.SH' });
      return ++writes === 1 ? offline : { ok: true, data: undefined };
    },
    onTriggered: () => () => {},
  } };
  const button = (label: string) => Array.from(document.querySelectorAll('button')).find(el => el.textContent?.trim() === label)!;
  const submit = () => act(async () => {
    const form = document.querySelector('form')!;
    for (let i = 0; i < 2; i++) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  try {
    await act(async () => root.render(withI18n(<Provider store={store}>
      <FinagentClientProvider client={client}><AlertList initialSymbol="600519.SH" /></FinagentClientProvider>
    </Provider>)));
    await act(async () => button('+ New').click());
    await act(async () => button('News').click());
    const input = document.querySelector<HTMLInputElement>('form input[placeholder="600519.SH"]')!;
    expect(input.value).toBe('600519.SH');
    for (let i = 0; i < 2; i++) {
      await submit();
      expect(writes).toBe(i);
      expect(document.querySelector('form input')).toBe(input);
      expect(input.value).toBe('600519.SH');
      expect(button('News').getAttribute('aria-pressed')).toBe('true');
      expect(document.querySelector('[role="dialog"] [role="alert"]')?.textContent).toBeTruthy();
    }
    await submit();
    expect(writes).toBe(2);
    expect(document.querySelector('form')).toBeNull();
    expect(container.textContent).toContain('600519.SH');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    // Radix returns focus in the next macrotask, before the test DOM is removed.
    await new Promise(resolve => setTimeout(resolve, 0));
    dom.restore();
  }
});

it.each([
  { locale: 'zh-CN', name: '提醒状态', options: ['全部', '生效中', '已暂停'], counts: ['提醒（3）', '提醒（2）'], remove: '移除提醒：NVDA.US（新的头条）', toggle: '停用提醒：600519.SH（新的头条）', enable: '启用提醒：300750.SZ（新的头条）' },
  { locale: 'en-US', name: 'Alert status', options: ['All', 'Active', 'Paused'], counts: ['Alerts (3)', 'Alerts (2)'], remove: 'Remove alert for NVDA.US (New headlines)', toggle: 'Disable alert for 600519.SH (New headlines)', enable: 'Enable alert for 300750.SZ (New headlines)' },
] as const)('names the status filter and filters rules in $locale', async ({ locale, name, options, counts, remove, toggle, enable }) => {
  const dom = installHappyDom();
  const { createRoot } = await import('react-dom/client');
  const { AlertList } = await import('./AlertList');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const symbols = ['600519.SH', '300750.SZ', 'NVDA.US'];
  const rules = symbols.map(symbol => ({
    ...buildAlertRule({ type: 'new_news', symbol }, symbol, 0),
    enabled: symbol !== '300750.SZ',
  }));
  const client: FinagentClient = { ...fallbackClient, alerts: {
    loadRules: async () => ({ ok: true, data: rules }),
    listEvents: async () => ({ ok: true, data: [] }),
    saveRules: async () => ({ ok: true, data: undefined }),
    onTriggered: () => () => {},
  } };
  const visible = () => symbols.filter(symbol => container.textContent?.includes(symbol));
  try {
    await act(async () => root.render(withI18n(<Provider store={createStore()}>
      <FinagentClientProvider client={client}><AlertList /></FinagentClientProvider>
    </Provider>, locale)));
    const select = container.querySelector('select')!;
    const choose = (value: string) => act(async () => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(select.getAttribute('aria-label')).toBe(name);
    expect(Array.from(select.options, option => option.textContent)).toEqual([...options]);
    expect(container.textContent).toContain(counts[0]);
    expect(visible()).toEqual(symbols);
    // Every button name identifies its rule: action, symbol and condition.
    const labels = Array.from(container.querySelectorAll('button[aria-label]'), b => b.getAttribute('aria-label'));
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toContain(toggle);
    expect(labels).toContain(enable);
    await choose('active');
    expect(visible()).toEqual(['600519.SH', 'NVDA.US']);
    await choose('paused');
    expect(visible()).toEqual(['300750.SZ']);
    await choose('active');
    // Remove a non-first rule by its full name; the others stay.
    await act(async () => container.querySelector<HTMLButtonElement>(`button[aria-label="${remove}"]`)!.click());
    expect(visible()).toEqual(['600519.SH']);
    await choose('all');
    expect(visible()).toEqual(['600519.SH', '300750.SZ']);
    expect(container.textContent).toContain(counts[1]);
    expect(select.getAttribute('aria-label')).toBe(name);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    dom.restore();
  }
});
