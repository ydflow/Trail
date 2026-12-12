import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installHappyDom } from '../../../test/setupHappyDom';
import { withI18n } from '../../../test/i18n';
import { DataTableBlockView } from './DataTableBlockView';

let restoreDom: (() => void) | undefined;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => { restoreDom?.(); });

const sampleBlock: any = {
  id: 'b1', type: 'data_table', title: 'Sample',
  columns: [{ key: 'name', label: 'Name' }],
  rows: [{ name: 'AAPL' }],
};

describe('DataTableBlockView sorting', () => {
  const mixedBlock: any = {
    id: 'b2',
    type: 'data_table',
    title: 'Scores',
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'score', label: 'Score' },
    ],
    rows: [
      { name: 'missing', score: null },
      { name: 'twenty', score: 20 },
      { name: 'ten', score: 10 },
    ],
  };

  it('keeps missing values last in both directions', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(withI18n(<DataTableBlockView block={mixedBlock} />));
    });
    const order = () =>
      Array.from(container.querySelectorAll('tbody tr')).map(
        (row) => row.querySelector('td')?.textContent ?? ''
      );
    const scoreButton = Array.from(container.querySelectorAll<HTMLButtonElement>('thead th button')).find((button) =>
      button.textContent?.startsWith('Score')
    );
    expect(scoreButton).not.toBeUndefined();

    await act(async () => {
      scoreButton!.click();
    });
    expect(order()).toEqual(['ten', 'twenty', 'missing']);

    await act(async () => {
      scoreButton!.click();
    });
    expect(order()).toEqual(['twenty', 'ten', 'missing']);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});

describe('DataTableBlockView copy state', () => {
  it('only shows copied after clipboard write resolves and stays retryable on reject', async () => {
    let resolveWrite!: () => void;
    let rejectWrite!: (e: Error) => void;
    let mode: 'resolve' | 'reject' = 'resolve';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => new Promise<void>((res, rej) => {
          resolveWrite = res;
          rejectWrite = rej;
          if (mode === 'reject') void 0;
        }),
      },
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => { root.render(withI18n(<DataTableBlockView block={sampleBlock} />)); });
    const btn = container.querySelector('button')!;
    const initialLabel = btn.getAttribute('aria-label');
    act(() => { btn.click(); });
    expect(btn.getAttribute('aria-label')).toBe(initialLabel);
    await act(async () => { resolveWrite(); });
    expect(btn.getAttribute('aria-label')).not.toBe(initialLabel);
    mode = 'reject';
    act(() => { btn.click(); });
    await act(async () => { rejectWrite(new Error('denied')); });
    expect(btn.getAttribute('aria-label')).toBe(initialLabel);
    act(() => { root.unmount(); });
    container.remove();
  });
});
