import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test';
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

describe('DataTableBlockView clipboard text', () => {
  it.each([
    {
      label: '说明',
      value: '一\t二\r\n三',
      expected: '名称\t说明\n甲\t一 二 三',
    },
    {
      label: '说\t明\r及\n备\r\n注',
      value: '一\t二\r三\n四\r\n五',
      expected: '名称\t说 明 及 备 注\n甲\t一 二 三 四 五',
    },
    {
      label: '列  编号',
      value: 'Bond  A',
      expected: '名称\t列  编号\n甲\tBond  A',
    },
  ])('preserves TSV separators and flattens embedded tabs and line breaks %#', async ({ label, value, expected }) => {
    const block = {
      ...sampleBlock,
      columns: [{ key: 'name', label: '名称' }, { key: 'v', label }],
      rows: [{ name: '甲', v: value }],
    };
    const writeText = spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      act(() => { root.render(withI18n(<DataTableBlockView block={block} />)); });
      await act(async () => { container.querySelector('button')!.click(); });
      expect(writeText.mock.calls).toEqual([[expected]]);
    } finally {
      writeText.mockRestore();
      act(() => { root.unmount(); });
    }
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
