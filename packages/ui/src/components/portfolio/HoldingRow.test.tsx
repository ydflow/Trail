import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Holding } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { I18nextProvider, makeTestI18n } from '../../test/i18nTest';
import { HoldingRow } from './HoldingRow';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

const holding = {
  symbol: 'AAPL.US',
  name: 'Apple',
  quantity: 10,
  costPrice: 100,
  marketPrice: 110,
  marketValue: 1100,
  unrealizedPnL: 100,
  unrealizedPnLPercent: 0.1,
  currency: 'USD',
} as unknown as Holding;

async function render(onClick: () => void, onResearch: () => void) {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <I18nextProvider i18n={makeTestI18n('en-US')}>
        <HoldingRow holding={holding} onClick={onClick} onResearch={onResearch} />
      </I18nextProvider>
    );
  });
  return container;
}

describe('HoldingRow keyboard access', () => {
  it('opens the security detail from a focusable symbol control and keeps research separate', async () => {
    let opened = 0;
    let researched = 0;
    const container = await render(
      () => {
        opened += 1;
      },
      () => {
        researched += 1;
      }
    );

    const symbolControl = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('AAPL.US')
    );
    if (!symbolControl) throw new Error('no focusable symbol control for AAPL.US');
    expect(symbolControl.getAttribute('type')).toBe('button');

    await act(async () => {
      symbolControl.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    expect(opened).toBe(1);
    expect(researched).toBe(0);

    const researchButton = container.querySelector(
      '[data-testid="holding-research-AAPL.US"]'
    ) as HTMLButtonElement;
    await act(async () => {
      researchButton.click();
    });
    expect(researched).toBe(1);
    expect(opened).toBe(1);
  });
});
