import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import { toast } from 'sonner';
import { installHappyDom } from '../../test/setupHappyDom';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../layout/ThemeProvider';

let restore: () => void;
let GeneralTab: typeof import('./GeneralTab')['GeneralTab'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ GeneralTab } = await import('./GeneralTab'));
});
afterAll(() => restore());

describe('GeneralTab language toast', () => {
  it('does not describe a chosen language as "System Default"', async () => {
    const success = spyOn(toast, 'success').mockImplementation((() => 'id') as never);
    const prefs = {
      get: async () => ({ ok: true as const, data: { preference: 'system' as const, systemLocale: 'en-US', effectiveLocale: 'en-US' as const } }),
      update: async (preference: 'zh-CN') => ({ ok: true as const, data: { preference, systemLocale: 'en-US', effectiveLocale: preference } }),
    };
    const client = { ...fallbackClient, prefs } as typeof fallbackClient;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(
          <Provider store={createStore()}>
            <FinagentClientProvider client={client}>
              <I18nProvider>
                <ThemeProvider><GeneralTab /></ThemeProvider>
              </I18nProvider>
            </FinagentClientProvider>
          </Provider>
        );
      });
      const trigger = container.querySelector<HTMLElement>('[role="combobox"]');
      expect(trigger).not.toBeNull();
      await act(async () => {
        trigger!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find((o) => o.textContent?.includes('简体中文'));
      expect(option).toBeDefined();
      await act(async () => {
        option!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        option!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(success).toHaveBeenCalledTimes(1);
      const options = success.mock.calls[0][1] as { description?: string } | undefined;
      expect(options?.description ?? '').not.toContain('System Default');
      expect(options?.description ?? '').not.toContain('系统默认');
    } finally {
      success.mockRestore();
      await act(async () => root.unmount());
      container.remove();
    }
  });
});
