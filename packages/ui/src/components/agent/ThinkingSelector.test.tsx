import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createStore, Provider } from 'jotai';
import { I18nextProvider } from 'react-i18next';
import { createSyncI18n } from '@finagent/i18n';
import { llmStateAtom } from '../../atoms/llmAtoms';
import { fallbackClient, FinagentClientProvider } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { ThinkingSelector } from './ThinkingSelector';

let store: ReturnType<typeof createStore>;
let container: HTMLDivElement;
let root: Root;
let restoreDom: () => void;

beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => restoreDom());

beforeEach(() => {
  store = createStore();
  container = document.createElement('div');
  root = createRoot(container);

  store.set(llmStateAtom, state => ({
    ...state,
    thinkingLevel: 'low',
    availableThinkingLevels: ['low', 'high'],
  }));
});

afterEach(() => act(() => root.unmount()));

const locales = [
  {
    locale: 'en-US',
    low: 'Reasoning: Low',
    high: 'Reasoning: High',
    unavailable: 'Reasoning',
  },
  {
    locale: 'zh-CN',
    low: '思考：低',
    high: '思考：高',
    unavailable: '思考级别',
  },
] as const;

for (const { locale, low, high, unavailable } of locales) {
  it(`updates the reasoning button accessible name in ${locale}`, async () => {
    const i18n = createSyncI18n({ locale });

    await act(async () => root.render(
      <Provider store={store}>
        <I18nextProvider i18n={i18n}>
          <FinagentClientProvider client={fallbackClient}>
            <ThinkingSelector />
          </FinagentClientProvider>
        </I18nextProvider>
      </Provider>
    ));

    const button = container.querySelector<HTMLButtonElement>('button')!;

    expect(button.getAttribute('aria-label')).toBe(low);
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('false');

    await act(async () => store.set(llmStateAtom, state => ({
      ...state,
      thinkingLevel: 'high',
    })));

    expect(button.getAttribute('aria-label')).toBe(high);
    expect(button.getAttribute('aria-expanded')).toBe('false');

    await act(async () => store.set(llmStateAtom, state => ({
      ...state,
      availableThinkingLevels: [],
    })));

    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-label')).toBe(unavailable);
  });
}
