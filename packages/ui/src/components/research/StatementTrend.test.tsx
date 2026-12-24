import { expect, test } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { CheckedClaim } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { StatementTrend } from './StatementTrend';

test('keeps missing quarters open, supports keyboard selection and closes a comparison when the range changes', async () => {
  const dom = installHappyDom();
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  const periods = ['2024-12-31', '2025-03-31', '2025-06-30', '2025-09-30',
    '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'];
  const field = 'ContractLiabilities';
  const points: CheckedClaim[] = periods.filter(p => p !== '2025-12-31').map(period => ({
    id: 'yoy-' + period, field, status: 'supported', semantic: 'supported', expected: '0.00', cited: true,
    sources: [period, (Number(period.slice(0, 4)) - 1) + period.slice(4)].map(date =>
      ({ field, basis: 'balance', symbol: '600519.SH', period: date, version: 'snapshot' })),
  }));
  let selected = '';
  const select = (id: string) => { selected = id; };
  const buttons = () => Array.from(node.querySelectorAll<HTMLButtonElement>('[data-testid="trend-point"]'));
  const lines = () => node.querySelectorAll('path[stroke]').length;
  try {
    await act(async () => root.render(<TestI18n><StatementTrend trend={{ periods, points }} selected={points[2].id}
      select={select} close={() => select('closed')} /></TestI18n>));
    expect(buttons()).toHaveLength(5);
    expect(lines()).toBe(3);
    expect(node.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(buttons()[0].getAttribute('aria-label')).toContain('2025-06-30');
    buttons()[1].focus();
    buttons()[1].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(buttons()[2]);
    buttons()[2].click();
    expect(selected).toBe('yoy-2026-03-31');
    const range = node.querySelector('select')!;
    await act(async () => {
      range.value = '4';
      range.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    expect(selected).toBe('closed');
    expect(buttons()).toHaveLength(3);
    expect(lines()).toBe(2);
  } finally {
    await act(async () => root.unmount());
    dom.restore();
  }
});
