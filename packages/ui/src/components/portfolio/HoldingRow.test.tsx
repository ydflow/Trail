import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Holding } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { HoldingRow } from './HoldingRow';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

function holding(overrides: Partial<Holding> = {}): Holding {
  return {
    symbol: 'AAPL.US',
    name: 'Apple',
    currency: 'USD',
    quantity: 0.25,
    costPrice: 180.5,
    marketPrice: 195.5,
    marketValue: 48.88,
    unrealizedPnL: 3.75,
    unrealizedPnLPercent: 8.31,
    ...overrides,
  };
}

async function render(value: Holding) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(withI18n(<HoldingRow holding={value} />));
  });
  return {
    container,
    quantityText: () => container.textContent ?? '',
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

describe('HoldingRow quantity', () => {
  it('shows a fractional position instead of rounding it to zero', async () => {
    const test = await render(holding({ quantity: 0.25 }));
    try {
      expect(test.quantityText()).toContain('0.25 @');
    } finally {
      await test.cleanup();
    }
  });

  it('keeps a whole position free of decimals', async () => {
    const test = await render(holding({ quantity: 100 }));
    try {
      expect(test.quantityText()).toContain('100 @');
      expect(test.quantityText()).not.toContain('100.00');
    } finally {
      await test.cleanup();
    }
  });

  it('falls back to an em dash when the quantity is missing', async () => {
    const test = await render(holding({ quantity: undefined }));
    try {
      expect(test.quantityText()).toContain('— @');
    } finally {
      await test.cleanup();
    }
  });
});
