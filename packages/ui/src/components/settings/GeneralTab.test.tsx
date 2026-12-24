import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import { toast } from 'sonner';
import { installHappyDom } from '../../test/setupHappyDom';
import { getI18n, setI18n } from 'react-i18next';
import { i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n';
import { initI18nForSettingsTests } from '../../test/i18nSettings';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../layout/ThemeProvider';

let restore: () => void;
let previousI18n = getI18n();
let previousLocale = i18nCurrentLocale();
let GeneralTab: typeof import('./GeneralTab')['GeneralTab'];
beforeAll(async () => {
  initI18nForSettingsTests();
  previousI18n = getI18n();
  previousLocale = i18nCurrentLocale();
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
      // Radix only mounts the option list through a portal whose layout effect is
      // decided at import time, which depends on test file order. Call the
      // Select's own onValueChange instead of clicking an option.
      const fiberKey = Object.keys(trigger!).find((key) => key.startsWith('__reactFiber$'))!;
      let fiber = (trigger as unknown as Record<string, { memoizedProps: Record<string, unknown>; return: unknown }>)[fiberKey] as
        | { memoizedProps: Record<string, unknown>; return: unknown }
        | null;
      while (fiber && typeof fiber.memoizedProps?.onValueChange !== 'function') {
        fiber = fiber.return as typeof fiber;
      }
      expect(fiber).not.toBeNull();
      await act(async () => {
        (fiber!.memoizedProps.onValueChange as (value: string) => void)('zh-CN');
      });
      expect(success).toHaveBeenCalledTimes(1);
      const options = success.mock.calls[0][1] as { description?: string } | undefined;
      expect(options?.description ?? '').not.toContain('System Default');
      expect(options?.description ?? '').not.toContain('系统默认');
    } finally {
      success.mockRestore();
      // I18nProvider registers its own i18next instance as react-i18next's global default.
      setI18n(previousI18n);
      i18nSetCurrentLocale(previousLocale);
      await act(async () => root.unmount());
      container.remove();
    }
  });
});
