import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { CompareTable } from './CompareTable';

let restoreDom: (() => void) | undefined;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => { restoreDom?.(); });

describe('CompareTable', () => {
  it('uses native scope=col and scope=row headers for symbols and metrics', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(withI18n(
        <CompareTable comparison={{
          symbols: ['AAPL.US', 'MSFT.US'],
          rows: [
            { metric: 'Price', cells: { 'AAPL.US': { display: '$180.00' }, 'MSFT.US': { display: '$420.00' } } },
            { metric: 'PE', cells: { 'AAPL.US': { display: '28.5' }, 'MSFT.US': { display: '34.1' } } },
          ],
        } as any} />,
      ));
    });
    const colHeaders = container.querySelectorAll('thead th[scope="col"]');
    const rowHeaders = container.querySelectorAll('tbody th[scope="row"]');
    expect(colHeaders.length).toBe(3);
    expect(rowHeaders.length).toBe(2);
    expect(container.textContent).toContain('$180.00');
    act(() => { root.unmount(); });
    container.remove();
  });
});
