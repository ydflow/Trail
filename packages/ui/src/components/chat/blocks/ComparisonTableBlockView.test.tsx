import { expect, it } from 'bun:test';
import type { ComparisonTableBlock } from '@finagent/core';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { makeAnswerBlockTestI18n } from '../../../test/answerBlockI18nTest';
import { installHappyDom } from '../../../test/setupHappyDom';
import { ComparisonTableBlockView } from './ComparisonTableBlockView';

it('associates comparison values with native column and row headers', () => {
  const block: ComparisonTableBlock = {
    id: 'sample-comparison',
    type: 'comparison_table',
    columns: [
      { id: 'a', label: 'Sample A' },
      { id: 'b', label: 'Sample B' },
    ],
    rows: [{ label: 'Count', values: [27, 32] }],
  };

  const { window, restore } = installHappyDom();
  try {
    const container = window.document.createElement('div');
    container.innerHTML = renderToStaticMarkup(
      <I18nextProvider i18n={makeAnswerBlockTestI18n('en-US')}>
        <ComparisonTableBlockView block={block} />
      </I18nextProvider>,
    );

    const columns = container.querySelectorAll('thead th[scope="col"]');
    expect(Array.from(columns, (cell) => cell.textContent)).toEqual(['Sample A', 'Sample B']);
    const row = container.querySelector('tbody tr');
    expect(row?.querySelector('th[scope="row"]')?.textContent).toBe('Count');
    expect(Array.from(row?.querySelectorAll('td') ?? [], (cell) => cell.textContent)).toEqual([
      '27',
      '32',
    ]);
  } finally {
    restore();
  }
});
