import { expect, it } from 'bun:test';
import React, { act } from 'react';
import { createStore, Provider } from 'jotai';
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
