import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { ResearchReport } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { activeSymbolAtom } from '../../atoms/workspaceAtoms';

let restore: () => void;
let ThesisPanel: typeof import('./ThesisPanel')['ThesisPanel'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ ThesisPanel } = await import('./ThesisPanel'));
});
afterAll(() => restore());

const NO_REPORT = 'No research report yet';

async function renderPanel(report: ResearchReport | null) {
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    thesis: { getReport: async () => ({ ok: true, data: report }) },
  };
  const store = createStore();
  store.set(activeSymbolAtom, 'NVDA.US');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<TestI18n><Provider store={store}><ThesisPanel /></Provider></TestI18n>);
  });
  return { container, cleanup: async () => { await act(async () => root.unmount()); container.remove(); delete (window as unknown as { electronAPI?: unknown }).electronAPI; } };
}

const occurrences = (text: string) => text.split(NO_REPORT).length - 1;

describe('ThesisPanel no-report hint', () => {
  it('shows the hint once when there is no report', async () => {
    const { container, cleanup } = await renderPanel(null);
    try {
      expect(occurrences(container.textContent ?? '')).toBe(1);
    } finally { await cleanup(); }
  });

  it('does not show the hint when a report exists', async () => {
    const { container, cleanup } = await renderPanel({ id: 'r1', symbol: 'NVDA.US' } as ResearchReport);
    try {
      expect(occurrences(container.textContent ?? '')).toBe(0);
      expect(container.textContent).toContain('Save as Thesis');
    } finally { await cleanup(); }
  });
});
