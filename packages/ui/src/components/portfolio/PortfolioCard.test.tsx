import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { PortfolioView } from '../../atoms/portfolioAtoms';
import { installHappyDom } from '../../test/setupHappyDom';
import { I18nextProvider, makeTestI18n } from '../../test/i18nTest';
import { PortfolioCard } from './PortfolioCard';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

function view(totalPnL: number, todayPnL: number): PortfolioView {
  return {
    snapshot: {} as PortfolioView['snapshot'],
    accounts: [],
    account: null,
    holdings: [],
    baseCurrency: 'USD',
    totalAssets: 101_000,
    cash: 1_000,
    totalPnL,
    todayPnL,
  };
}

async function render(v: PortfolioView) {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <I18nextProvider i18n={makeTestI18n('en-US')}>
        <PortfolioCard view={v} />
      </I18nextProvider>
    );
  });
  const spans = Array.from(container.querySelectorAll('span'));
  // The value span sits right after its label span.
  const valueAfter = (label: string) =>
    spans.find((s) => s.textContent?.startsWith(label))?.nextElementSibling as HTMLElement;
  return { today: valueAfter('Today'), pill: container.querySelector('.rounded-full') as HTMLElement };
}

describe('PortfolioCard P&L colours', () => {
  it('colours today by its own sign, not the total', async () => {
    const { today, pill } = await render(view(1_000, -50));
    expect(pill.className).toContain('--mac-green');
    expect(today.textContent).toContain('50');
    expect(today.className).toContain('--mac-red');
    expect(today.className).not.toContain('--mac-green');
  });

  it('colours a winning day green while the total is down', async () => {
    const { today, pill } = await render(view(-1_000, 50));
    expect(pill.className).toContain('--mac-red');
    expect(today.className).toContain('--mac-green');
  });
});
