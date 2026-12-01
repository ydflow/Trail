import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { HoldingRow } from './HoldingRow';

let restoreDom: (() => void) | undefined;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => { restoreDom?.(); });

function renderHolding(quantity: number | undefined): string {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(withI18n(
      <HoldingRow holding={{
        id: 'h1', symbol: 'AAPL.US', name: 'Apple', quantity: quantity as number,
        costPrice: 180.5, currentPrice: 190, marketValue: 47.5, unrealizedPnL: 2.38,
        unrealizedPnLPercent: 5.26, weight: 100, currency: 'USD',
      }} />,
    ));
  });
  const text = container.textContent ?? '';
  act(() => { root.unmount(); });
  container.remove();
  return text;
}

describe('HoldingRow', () => {
  it('preserves fractional share quantities and handles whole/missing quantities', () => {
    expect(renderHolding(0.25)).toContain('0.25 @');
    expect(renderHolding(10)).toContain('10 @');
    expect(renderHolding(undefined)).toContain('— @');
  });
});
