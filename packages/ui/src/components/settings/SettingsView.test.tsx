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
                  <SettingsView />
                </ThemeProvider>
              </I18nProvider>
            </FinagentClientProvider>
          </Provider>
        );
      });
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
