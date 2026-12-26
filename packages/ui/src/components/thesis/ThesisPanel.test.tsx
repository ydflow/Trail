import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider, createStore } from 'jotai';
import type { ResearchReport } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { activeSymbolAtom, navSectionAtom, selectedReportAtom } from '../../atoms/workspaceAtoms';

let restore: () => void;
let ThesisPanel: typeof import('./ThesisPanel')['ThesisPanel'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ ThesisPanel } = await import('./ThesisPanel'));
});
afterAll(() => restore());

const NO_REPORT = 'No research report yet';

async function renderPanel(
  report: ResearchReport | null | Promise<ResearchReport>,
  selectedId?: string,
  existing: string[] = []
) {
  const saved: { symbol: string; reportId: string }[] = [];
  const updates: unknown[] = [];
  const symbol = 'NVDA.US';
  const thesis = (source: typeof saved[number]) => ({
    id: 'saved-' + source.reportId, symbol, sourceReportId: source.reportId, stance: 'neutral',
    summary: 'Thesis ' + source.reportId, updatedAt: 100,
    bullCase: [], bearCase: [], catalysts: [], risks: [], lastReviewedAt: 1,
  });
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    thesis: {
      update: async (draft: unknown) => {
        updates.push(draft);
        return { ok: true, data: draft };
      },
      list: async () => ({ ok: true, data: [
        ...saved.map(thesis), ...existing.map((reportId, i) => ({ ...thesis({ symbol, reportId }), updatedAt: 10 - i })),
      ] }),
      reEvaluate: async () => ({ ok: true, data: {
        id: 'other-impact', thesisId: 'saved-D', kind: 'unchanged', symbol,
        thesis: thesis({ symbol, reportId: 'D' }), evaluatedAt: 100,
      } }),
      getReport: async () => ({ ok: true, data: await report }),
      saveFromReport: async (source: typeof saved[number]) => {
        saved.push(source);
        return { ok: true, data: thesis(source) };
      },
    },
    research: { getReport: async ({ reportId }: { reportId: string }) => ({
      ok: true, data: reportId === 'B' ? { id: 'B', symbol, generatedAt: 1 } : await report,
    }) },
  };
  const store = createStore();
  store.set(activeSymbolAtom, symbol);
  store.set(navSectionAtom, 'thesis');
  if (selectedId) store.set(selectedReportAtom, { symbol, reportId: selectedId });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<TestI18n><Provider store={store}><ThesisPanel /></Provider></TestI18n>);
  });
  return { container, saved, store, updates, cleanup: async () => {
    await act(async () => root.unmount());
    container.remove();
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  } };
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

it('does not offer a save when the returned report belongs to another security', async () => {
  const { container, cleanup } = await renderPanel({ id: 'r1', symbol: 'TSLA.US' } as ResearchReport);
  try {
    expect(container.textContent).not.toContain('Save as Thesis');
  } finally { await cleanup(); }
});

it('saves the selected version, rejects a replacement and links the thesis back to its source', async () => {
  const symbol = 'NVDA.US';
  const { container, saved, store, cleanup } = await renderPanel({ id: 'C', symbol } as ResearchReport, 'B');
  try {
    await act(async () => container.querySelector<HTMLButtonElement>('.trail-thesis-header button')!.click());
    expect(saved).toEqual([{ symbol, reportId: 'B' }]);
    await act(async () => store.set(selectedReportAtom, { symbol, reportId: 'missing' }));
    expect(container.textContent).not.toContain('Save as Thesis');
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Selected report unavailable');
    await act(async () => container.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
    expect(container.textContent).not.toContain('Save as Thesis');
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="thesis-open-report"]')!.click());
    expect(store.get(navSectionAtom)).toBe('research');
    expect(store.get(selectedReportAtom)).toEqual({ symbol, reportId: 'B' });
  } finally { await cleanup(); }
});

it('discards a late latest-report response after selecting an older version', async () => {
  const symbol = 'NVDA.US';
  let finish!: (report: ResearchReport) => void;
  const { container, saved, store, cleanup } = await renderPanel(new Promise(resolve => { finish = resolve; }));
  try {
    await act(async () => store.set(selectedReportAtom, { symbol, reportId: 'B' }));
    await act(async () => finish({ id: 'C', symbol } as ResearchReport));
    await act(async () => container.querySelector<HTMLButtonElement>('.trail-thesis-header button')!.click());
    expect(saved).toEqual([{ symbol, reportId: 'B' }]);
  } finally { await cleanup(); }
});

it('opens only the selected thesis and closes it without a write on cancel', async () => {
  const { container, updates, cleanup } = await renderPanel(null, 'B', ['C', 'B']);
  try {
    const cards = () => container.querySelectorAll('[data-testid="thesis-card"]');
    const button = (root: Element, name: string) =>
      Array.from(root.querySelectorAll('button')).find(b => b.textContent === name)!;
    await act(async () => button(cards()[1], 'Edit').click());
    expect(cards()).toHaveLength(1);
    expect(cards()[0].textContent).toContain('Thesis C');
    expect(container.querySelector('textarea')?.value).toBe('Thesis B');
    await act(async () => button(container, 'Cancel').click());
    expect(cards()).toHaveLength(2);
    expect(container.querySelector('textarea')).toBeNull();
    expect(updates).toEqual([]);
  } finally { await cleanup(); }
});

it('only offers symbol-based re-evaluation on the latest thesis and rejects an unrelated response', async () => {
  const { container, cleanup } = await renderPanel(null, 'B', ['C', 'B']);
  try {
    const [latest, previous] = Array.from(container.querySelectorAll('[data-testid="thesis-card"]'));
    const reEvaluate = (card: Element) => Array.from(card.querySelectorAll('button')).find(b => b.textContent === 'Re-evaluate');
    expect(reEvaluate(previous)?.textContent).toBeUndefined();
    await act(async () => reEvaluate(latest)!.click());
    expect(container.textContent).toContain('Thesis C');
    expect(container.textContent).toContain('Thesis B');
    expect(container.textContent).not.toContain('Thesis D');
    expect(container.textContent).not.toContain('Re-evaluation complete');
  } finally { await cleanup(); }
});
