import { afterAll, beforeAll, expect, it } from 'bun:test';
import React, { act } from 'react';
import { Provider, createStore } from 'jotai';
import { FinagentClientProvider, fallbackClient } from '../../../client';
import { withI18n } from '../../../test/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

for (const collapsed of [false, true]) {
  it(`marks only the current page in the ${collapsed ? 'collapsed' : 'expanded'} rail`, async () => {
    const { createRoot } = await import('react-dom/client');
    const { DesktopRail } = await import('./DesktopRail');
    const { desktopEnabledAtom, desktopPageAtom } = await import('../../../atoms');
    const store = createStore();
    store.set(desktopEnabledAtom, true);
    store.set(desktopPageAtom, 'evaluation');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(withI18n(<Provider store={store}>
        <FinagentClientProvider client={fallbackClient}>
          <DesktopRail collapsed={collapsed} onToggle={() => {}} watchlist={[]} names={{}} series={{}}
            index={{ reports: [], runs: [], versions: [], reviews: 0, loading: false, incomplete: false }} />
        </FinagentClientProvider>
      </Provider>, 'zh-CN')));
      const nav = container.querySelector('nav')!;
      const lab = nav.querySelector<HTMLButtonElement>('button[data-testid="desktop-nav-lab"]')!;
      const evaluation = nav.querySelector<HTMLButtonElement>('button[data-testid="desktop-nav-evaluation"]')!;
      const expectCurrent = (id: string) => {
        const current = nav.querySelectorAll('[aria-current="page"]');
        expect(current).toHaveLength(1);
        expect(current[0]?.getAttribute('data-testid')).toBe(id);
      };

      expectCurrent('desktop-nav-evaluation');
      expect(evaluation.hasAttribute('data-group-active')).toBe(false);
      lab.focus();
      expect(document.activeElement).toBe(lab);
      await act(async () => lab.click());
      expect(store.get(desktopPageAtom)).toBe('lab');
      expectCurrent('desktop-nav-lab');
      expect(evaluation.getAttribute('data-group-active')).toBe('true');

      evaluation.focus();
      expect(document.activeElement).toBe(evaluation);
      await act(async () => evaluation.click());
      expect(store.get(desktopPageAtom)).toBe('evaluation');
      expectCurrent('desktop-nav-evaluation');
      expect(evaluation.hasAttribute('data-group-active')).toBe(false);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
}
