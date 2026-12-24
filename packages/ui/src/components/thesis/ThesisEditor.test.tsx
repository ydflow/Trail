import { afterAll, beforeAll, expect, it, mock } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import type { InvestmentThesis } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { ThesisEditor } from './ThesisEditor';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

it('keeps the edited draft after a null result or a rejected write and accepts a successful retry', async () => {
  const thesis: InvestmentThesis = {
    id: 'thesis', symbol: 'AAPL.US', summary: 'Original', stance: 'neutral',
    bullCase: [], bearCase: [], catalysts: [], risks: [], evidenceRefs: [],
    createdAt: 1, updatedAt: 1, lastReviewedAt: 1,
  };
  let attempt = 0;
  const bridge = window as unknown as { electronAPI?: unknown };
  bridge.electronAPI = { thesis: { update: async (edited: InvestmentThesis) => {
    attempt += 1;
    if (attempt === 1) return { ok: true, data: null };
    if (attempt === 2) throw new Error('Storage temporarily unavailable');
    return { ok: true, data: { ...edited, updatedAt: 2 } };
  } } };
  const container = document.createElement('div');
  const root = createRoot(container);
  const onSaved = mock();
  try {
    await act(async () => root.render(
      <TestI18n><ThesisEditor thesis={thesis} onCancel={() => {}} onSaved={onSaved} /></TestI18n>
    ));
    const summary = container.querySelector('textarea')!;
    await act(async () => { summary.value = 'Revised'; Simulate.change(summary); });
    const save = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Save')!;
    for (let failed = 0; failed < 2; failed++) {
      await act(async () => { save.click(); });
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('Your draft is still here');
      expect(save.textContent).toBe('Retry save');
      expect(summary.value).toBe('Revised');
      expect(onSaved).not.toHaveBeenCalled();
    }
    await act(async () => { save.click(); });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledWith({ ...thesis, summary: 'Revised', updatedAt: 2 });
    expect(container.querySelector('[role="alert"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    delete bridge.electronAPI;
  }
});
