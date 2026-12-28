import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { KlineRequest, WorkspaceView } from '@finagent/core';
import { getI18n, setI18n } from 'react-i18next';
import { i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n';
import { installHappyDom } from '../../test/setupHappyDom';
import { initI18nForSettingsTests } from '../../test/i18nSettings';
import { FinagentClientProvider, fallbackClient } from '../../client';
import { I18nProvider } from '../../i18n/I18nProvider';
import { activeSymbolAtom, activeViewAtom } from '../../atoms';

let restore: () => void;
let FinanceWorkspace: typeof import('./FinanceWorkspace')['FinanceWorkspace'];
let previousI18n = getI18n();
let previousLocale = i18nCurrentLocale();
beforeAll(async () => {
  initI18nForSettingsTests();
  previousI18n = getI18n();
  previousLocale = i18nCurrentLocale();
  restore = installHappyDom().restore;
  ({ FinanceWorkspace } = await import('./FinanceWorkspace'));
});
afterAll(() => {
  restore();
  setI18n(previousI18n);
  i18nSetCurrentLocale(previousLocale);
});

async function renderWorkspace(view: WorkspaceView, client = fallbackClient) {
  const store = createStore();
  store.set(activeSymbolAtom, 'AAPL.US');
  store.set(activeViewAtom, view);
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <Provider store={store}>
        <FinagentClientProvider client={client}>
          <I18nProvider>
            <FinanceWorkspace />
          </I18nProvider>
        </FinagentClientProvider>
      </Provider>
    );
  });
  return {
    container,
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

describe('FinanceWorkspace tabs', () => {
  it('retries a failed chart request once with the same symbol, period and limit', async () => {
    const calls: KlineRequest[] = [];
    const { container, cleanup } = await renderWorkspace('chart', {
      ...fallbackClient,
      market: {
        ...fallbackClient.market,
        getKline: async request => {
          calls.push(request);
          return calls.length === 1
            ? { ok: false, error: { code: 'NETWORK_ERROR', message: 'offline-test' } }
            : { ok: true, data: [] };
        },
      },
    });
    try {
      const request: KlineRequest = { symbol: 'AAPL.US', period: '1d', limit: 300 };
      expect(calls).toEqual([request]);
      expect(container.textContent).toContain('offline-test');
      const retry = Array.from(container.querySelectorAll('button')).find(
        button => button.textContent === getI18n().t('common.retry')
      );
      expect(retry).toBeDefined();
      await act(async () => retry!.click());
      expect(calls).toEqual([request, request]);
      expect(container.textContent).not.toContain('offline-test');
      expect(container.textContent).toContain(getI18n().t('security.chart.noData'));
    } finally {
      await cleanup();
    }
  });

  it('labels the panel with the selected workspace tab', async () => {
    const { container, cleanup } = await renderWorkspace('chart');
    try {
      const panels = container.querySelectorAll('[role="tabpanel"]');
      expect(panels).toHaveLength(1);
      const labelledBy = panels[0].getAttribute('aria-labelledby')!;
      expect(document.getElementById(labelledBy)?.getAttribute('aria-selected')).toBe('true');
    } finally {
      await cleanup();
    }
  });

  it('keeps a plain container when the view has no workspace tab', async () => {
    const { container, cleanup } = await renderWorkspace('portfolio');
    try {
      expect(container.querySelectorAll('[role="tabpanel"]')).toHaveLength(0);
      for (const el of Array.from(container.querySelectorAll('[aria-labelledby]'))) {
        expect(document.getElementById(el.getAttribute('aria-labelledby')!)).not.toBeNull();
      }
      expect(document.getElementById('workspace-tabpanel')).not.toBeNull();
    } finally {
      await cleanup();
    }
  });
});
