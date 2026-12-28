import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import { getI18n, setI18n } from 'react-i18next';
import { i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n';
import { installHappyDom } from '../../test/setupHappyDom';
import { initI18nForSettingsTests } from '../../test/i18nSettings';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ThemeProvider } from '../layout/ThemeProvider';
import { withI18n } from '../../test/i18n';

let restore: () => void;
let SettingsView: typeof import('./SettingsView')['SettingsView'];
let previousI18n = getI18n();
let previousLocale = i18nCurrentLocale();
beforeAll(async () => {
  initI18nForSettingsTests();
  previousI18n = getI18n();
  previousLocale = i18nCurrentLocale();
  restore = installHappyDom().restore;
  ({ SettingsView } = await import('./SettingsView'));
});
afterAll(() => {
  restore();
  // I18nProvider registers its own i18next instance as react-i18next's global default.
  setI18n(previousI18n);
  i18nSetCurrentLocale(previousLocale);
});

describe('SettingsView tabs', () => {
  it('takes an unavailable built-in model straight to its empty key field without saving', async () => {
    const { ModelsTab } = await import('./ModelsTab');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const client = {
      ...fallbackClient,
      llm: {
        ...fallbackClient.llm,
        getState: async () => ({ ok: true as const, data: {
          runtimeProvider: 'pi-runtime', thinkingLevel: 'off', isStreaming: false, availableThinkingLevels: [],
          unavailableModel: { provider: 'deepseek', id: 'deepseek-v4-flash' },
        } }),
        getProviders: async () => ({ ok: true as const, data: [
          { provider: 'deepseek', displayName: 'DeepSeek', status: 'missing_credential' as const },
        ] }),
        listCredentials: async () => ({ ok: true as const, data: [] }),
        listModels: async () => ({ ok: true as const, data: [] }),
      },
    };
    try {
      await act(async () => root.render(withI18n(
        <Provider store={createStore()}><FinagentClientProvider client={client}>
          <ModelsTab />
        </FinagentClientProvider></Provider>, 'zh-CN'
      )));
      const link = container.querySelector<HTMLButtonElement>('.ms-default button');
      expect(link?.textContent).toContain('补充密钥');
      await act(async () => link!.click());
      const field = container.querySelector<HTMLInputElement>('input[type="password"]');
      expect(field?.value).toBe('');
      expect(document.activeElement).toBe(field!);
      expect(field?.getAttribute('aria-label')).toContain('DeepSeek');
      expect(container.querySelector('.ms-account')).toBeNull();
      const save = container.querySelector<HTMLButtonElement>('.ms-native .ms-primary');
      expect(save?.textContent).toBe('保存密钥');
      expect(save?.disabled).toBe(true);
      await act(async () => container.querySelector<HTMLButtonElement>('.ms-key button')!.click());
      expect(field?.type).toBe('text');
      expect(save?.disabled).toBe(true);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  for (const [locale, repair, unsupported] of [
    ['zh-CN', '重启 Pi', '当前环境不支持重启 Pi。'],
    ['en-US', 'Restart Pi', 'Restarting Pi is not supported in this environment.'],
  ] as const) {
    it(`does not blame the model settings when the runtime cannot be restarted (${locale})`, async () => {
      const { ModelsTab } = await import('./ModelsTab');
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      const unavailable = async () => ({ ok: false as const, error: { code: 'LLM_UNAVAILABLE', message: 'Pi only' } });
      const client = {
        ...fallbackClient,
        llm: {
          ...fallbackClient.llm,
          getState: unavailable, getProviders: unavailable, listCredentials: unavailable, listModels: unavailable,
        },
        diagnostics: {
          collect: unavailable,
          export: unavailable,
          restartRuntime: async () => ({
            ok: false as const,
            error: { code: 'RUNTIME_RESTART_UNSUPPORTED', message: 'Only the Pi runtime can be restarted.' },
          }),
        },
      };
      try {
        await act(async () => root.render(withI18n(
          <Provider store={createStore()}><FinagentClientProvider client={client}>
            <ModelsTab compact />
          </FinagentClientProvider></Provider>, locale
        )));
        const button = container.querySelector<HTMLButtonElement>('.ms-ask button');
        expect(button?.textContent).toBe(repair);
        await act(async () => button!.click());
        expect(container.querySelector('[role="alert"]')?.textContent).toBe(unsupported);
        expect(button?.disabled).toBe(false);
      } finally {
        await act(async () => root.unmount());
        container.remove();
      }
    });
  }

  it('points every tab at a real tabpanel that names the active tab', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(
          <Provider store={createStore()}>
            <FinagentClientProvider client={fallbackClient}>
              <I18nProvider>
                <ThemeProvider>
                  <SettingsView tools={<button>Theme</button>} />
                </ThemeProvider>
              </I18nProvider>
            </FinagentClientProvider>
          </Provider>
        );
      });
      expect(container.querySelectorAll('h1')).toHaveLength(1);
      expect(container.querySelector('main')).toBeNull();
      const tabs = Array.from(container.querySelectorAll<HTMLElement>('[role="tab"]'));
      expect(tabs).toHaveLength(7);
      for (const tab of tabs) {
        const controls = tab.getAttribute('aria-controls');
        expect(controls).toBeTruthy();
        expect(document.getElementById(controls!)).not.toBeNull();
      }

      const panels = container.querySelectorAll('[role="tabpanel"]');
      expect(panels).toHaveLength(1);
      const active = tabs.find((tab) => tab.getAttribute('aria-selected') === 'true')!;
      expect(panels[0].getAttribute('aria-labelledby')).toBe(active.id);
      expect(document.getElementById(panels[0].getAttribute('aria-labelledby')!)).toBe(active);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
});
