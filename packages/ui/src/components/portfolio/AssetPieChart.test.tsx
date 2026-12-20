import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { formatCurrency } from '@finagent/i18n';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { PortfolioView } from '../../atoms/portfolioAtoms';
import { withI18n } from '../../test/i18n';
import { installHappyDom } from '../../test/setupHappyDom';
import { AssetPieChart } from './AssetPieChart';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

const view: PortfolioView = {
  snapshot: {} as PortfolioView['snapshot'],
  accounts: [],
  account: null,
  baseCurrency: 'USD',
  totalAssets: 400,
  cash: 0,
  holdings: [
    { symbol: '0700.HK', name: 'Tencent', currency: 'HKD', marketValue: 780, marketValueBase: 100 },
    { symbol: 'AAPL.US', name: 'Apple', currency: 'USD', marketValue: 300 },
  ],
};

async function titleFor(symbol: string) {
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(withI18n(<AssetPieChart view={view} />));
  });
  const title = container.querySelector<HTMLElement>(`[title^="${symbol}:"]`)?.title;
  await act(async () => root.unmount());
  return title;
}

describe('AssetPieChart tooltips', () => {
  it('labels converted market values in the portfolio base currency', async () => {
    const title = await titleFor('0700.HK');
    expect(title).toBe(`0700.HK: ${formatCurrency(100, 'USD')} (25.0%)`);
    expect(title).not.toContain(formatCurrency(100, 'HKD'));
  });

  it('shows the original market value when no converted value is available', async () => {
    expect(await titleFor('AAPL.US')).toBe(`AAPL.US: ${formatCurrency(300, 'USD')} (75.0%)`);
  });
});
