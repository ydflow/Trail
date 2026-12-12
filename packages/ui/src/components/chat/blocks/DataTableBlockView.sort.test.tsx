import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { ANSWER_BLOCK_SCHEMA_VERSION, type DataTableBlock } from '@finagent/core';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installHappyDom } from '../../../test/setupHappyDom';
import { withI18n } from '../../../test/i18n';
import { DataTableBlockView } from './DataTableBlockView';

let restoreDom: (() => void) | undefined;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => { restoreDom?.(); });

describe('DataTableBlockView keyboard sorting', () => {
  it('renders focusable header buttons and updates aria-sort on activation', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const block: DataTableBlock = {
      version: ANSWER_BLOCK_SCHEMA_VERSION,
      type: 'data_table',
      title: 'Scores',
      columns: [{ key: 'val', label: 'Value', unit: 'count' }],
      rows: [{ val: 20 }, { val: null }, { val: 10 }],
    };
    act(() => { root.render(withI18n(<DataTableBlockView block={block} />)); });
    const th = container.querySelector('thead th')!;
    const btn = th.querySelector('button')!;
    const values = () => Array.from(container.querySelectorAll('tbody td'), (cell) => cell.textContent);
    btn.focus();
    expect(document.activeElement).toBe(btn);
    expect(th.getAttribute('aria-sort')).toBeNull();
    act(() => { btn.click(); });
    expect(th.getAttribute('aria-sort')).toBe('ascending');
    expect(values()).toEqual(['10', '20', '—']);
    act(() => { btn.click(); });
    expect(th.getAttribute('aria-sort')).toBe('descending');
    expect(values()).toEqual(['20', '10', '—']);
    act(() => { btn.click(); });
    expect(th.getAttribute('aria-sort')).toBeNull();
    expect(values()).toEqual(['20', '—', '10']);
    act(() => { root.unmount(); });
    container.remove();
  });
});
