import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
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
    const block: any = {
      id: 'b-sort', type: 'data_table', title: 'Scores',
      columns: [{ key: 'val', label: 'Value', unit: 'number' }],
      rows: [{ val: 20 }, { val: 10 }],
    };
    act(() => { root.render(withI18n(<DataTableBlockView block={block} />)); });
    const th = container.querySelector('thead th')!;
    const btn = th.querySelector('button')!;
    expect(th.getAttribute('aria-sort')).toBe('none');
    act(() => { btn.click(); });
    expect(th.getAttribute('aria-sort')).toBe('ascending');
    expect(container.querySelectorAll('tbody td')[0]!.textContent).toContain('10');
    act(() => { btn.click(); });
    expect(th.getAttribute('aria-sort')).toBe('descending');
    expect(container.querySelectorAll('tbody td')[0]!.textContent).toContain('20');
    act(() => { root.unmount(); });
    container.remove();
  });
});
