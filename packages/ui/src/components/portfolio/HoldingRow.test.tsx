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
        symbol: 'AAPL.US', name: 'Apple', quantity, costPrice: 180.5, currency: 'USD',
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
    expect(renderHolding(0.001)).toContain('0.001 @');
    expect(renderHolding(0.00001)).toContain('0.00001 @');
    expect(renderHolding(0)).toContain('0 @');
    expect(renderHolding(10)).toContain('10 @');
    expect(renderHolding(undefined)).toContain('— @');
  });
});
