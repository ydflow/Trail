import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import { I18nextProvider } from 'react-i18next';
import { createSyncI18n, i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n';
import type { WorkspaceView } from '@finagent/core';
import { activeSymbolAtom, activeViewAtom, navSectionAtom } from '../../atoms';
import { installHappyDom } from '../../test/setupHappyDom';
import { ContextChip } from './ContextChip';

let restore: () => void;
const initialLocale = i18nCurrentLocale();
beforeAll(() => {
  restore = installHappyDom().restore;
});
afterAll(() => {
  restore();
  i18nSetCurrentLocale(initialLocale); // createSyncI18n switches the formatter locale
});

async function chipText(locale: 'zh-CN' | 'en-US', view: WorkspaceView): Promise<string> {
  const store = createStore();
  store.set(navSectionAtom, 'watchlist');
  store.set(activeViewAtom, view);
  store.set(activeSymbolAtom, null);
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <I18nextProvider i18n={createSyncI18n({ locale })}>
        <Provider store={store}>
          <ContextChip />
        </Provider>
      </I18nextProvider>
    );
  });
  const text = container.querySelector('[data-testid="context-chip"]')?.textContent ?? '';
  await act(async () => root.unmount());
  return text;
}

describe('ContextChip workspace view', () => {
  it.each(['overview', 'chart', 'financials', 'news', 'portfolio'] as const)(
    'never shows the raw %s enum',
    async (view) => {
      for (const locale of ['zh-CN', 'en-US'] as const) {
        expect(await chipText(locale, view)).not.toContain(view);
      }
    }
  );

  it('keeps the section, separator and view name', async () => {
    expect(await chipText('zh-CN', 'chart')).toBe('工作台·K 线');
    expect(await chipText('en-US', 'chart')).toBe('Workspace·K-Lines');
  });
});
