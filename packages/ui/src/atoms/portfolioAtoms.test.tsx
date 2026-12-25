import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import type { PortfolioSnapshot } from '@finagent/core';
import { formatCurrency } from '@finagent/i18n';
import { createStore } from 'jotai';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { AssetPieChart } from '../components/portfolio/AssetPieChart';
import { withI18n } from '../test/i18n';
import { installHappyDom } from '../test/setupHappyDom';
import { portfolioCacheAtom, portfolioViewAtom, selectedAccountIdAtom } from './portfolioAtoms';

let restore: () => void;
beforeAll(() => { restore = installHappyDom().restore; });
afterAll(() => restore());

const snapshot: PortfolioSnapshot = {
  baseCurrency: 'USD',
  totalAssets: 7000,
  accounts: [
    { id: 'HK', name: 'HK', market: 'HK', currency: 'HKD', marketValue: 39000 },
    { id: 'US', name: 'US', market: 'US', currency: 'USD', marketValue: 2000 },
  ],
  holdings: [
    { symbol: '0700.HK', name: 'Tencent', currency: 'HKD', marketValue: 31200, marketValueBase: 4000 },
    { symbol: '9988.HK', name: 'Alibaba', currency: 'HKD', marketValue: 7800, marketValueBase: 1000 },
    { symbol: 'AAPL.US', name: 'Apple', currency: 'USD', marketValue: 2000, marketValueBase: 2000 },
  ],
  fetchedAt: 1000,
};

async function renderChart(accountId: string | null, data = snapshot) {
  const store = createStore();
  store.set(portfolioCacheAtom, { data, failure: null, isDemo: false, timestamp: 1000, loading: false, error: null });
  store.set(selectedAccountIdAtom, accountId);
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(withI18n(<AssetPieChart view={store.get(portfolioViewAtom)!} />)));
  const titles = Array.from(container.querySelectorAll<HTMLElement>('[title]')).map((bar) => bar.title);
  const legend = Array.from(container.querySelectorAll('.grid > div')).map((row) => row.textContent);
  await act(async () => root.unmount());
  return { titles, legend };
}

async function chartTitles(accountId: string | null, data = snapshot) {
  return (await renderChart(accountId, data)).titles;
}

describe('portfolioViewAtom account currency', () => {
  it('shows a market account in its own currency when its total is missing', async () => {
    expect(await chartTitles('HK')).toEqual([
      `0700.HK: ${formatCurrency(31200, 'HKD')} (80.0%)`,
      `9988.HK: ${formatCurrency(7800, 'HKD')} (20.0%)`,
    ]);
  });

  it('converts a holding quoted in another currency before comparing it', async () => {
    const holdings = [
      { symbol: '80700.HK', name: 'Tencent-R', currency: 'CNY', marketValue: 36000, marketValueBase: 5000 },
      ...snapshot.holdings,
    ];
    expect(await chartTitles('HK', { ...snapshot, holdings })).toEqual([
      `80700.HK: ${formatCurrency(39000, 'HKD')} (50.0%)`,
      `0700.HK: ${formatCurrency(31200, 'HKD')} (40.0%)`,
      `9988.HK: ${formatCurrency(7800, 'HKD')} (10.0%)`,
    ]);
  });

  it('shows amounts without shares when the currencies cannot be converted', async () => {
    const holdings = [
      { symbol: '80700.HK', name: 'Tencent-R', currency: 'CNY', marketValue: 36000, marketValueBase: 5000 },
      { symbol: '0700.HK', name: 'Tencent', currency: 'HKD', marketValue: 31200 },
    ];
    expect(await renderChart('HK', { ...snapshot, holdings })).toEqual({
      titles: [],
      legend: [`80700.HK:${formatCurrency(36000, 'CNY')}`, `0700.HK:${formatCurrency(31200, 'HKD')}`],
    });
  });

  it('treats a zero conversion as missing instead of hiding the holding', async () => {
    const accounts = [{ ...snapshot.accounts[0]!, netAssets: 0 }];
    const holdings = [
      { symbol: '80700.HK', name: 'Tencent-R', currency: 'CNY', marketValue: 36000, marketValueBase: 0 },
      snapshot.holdings[0]!,
    ];
    expect(await renderChart('HK', { ...snapshot, accounts, holdings })).toEqual({
      titles: [],
      legend: [`80700.HK:${formatCurrency(36000, 'CNY')}`, `0700.HK:${formatCurrency(31200, 'HKD')}`],
    });
  });

  it('keeps the snapshot amount when a holding has no local value and cannot be converted', async () => {
    for (const currency of ['CNY', 'HKD']) {
      const holdings = [
        { symbol: '80700.HK', name: 'Tencent-R', currency, quantity: 10, marketValueBase: 5000 },
        { symbol: '0700.HK', name: 'Tencent', currency: 'HKD', marketValue: 31200 },
      ];
      expect(await renderChart('HK', { ...snapshot, holdings })).toEqual({
        titles: [],
        legend: [`80700.HK:${formatCurrency(5000, 'USD')}`, `0700.HK:${formatCurrency(31200, 'HKD')}`],
      });
    }
  });

  it('hides shares when a holding has no value and the account total is missing', async () => {
    const holdings = [{ symbol: '80700.HK', name: 'Tencent-R', currency: 'CNY', quantity: 10 }, snapshot.holdings[0]!];
    expect(await renderChart('HK', { ...snapshot, holdings })).toEqual({
      titles: [],
      legend: [`0700.HK:${formatCurrency(31200, 'HKD')}`],
    });
    const accounts = [{ ...snapshot.accounts[0]!, netAssets: 62400 }];
    expect(await chartTitles('HK', { ...snapshot, accounts, holdings })).toEqual([
      `0700.HK: ${formatCurrency(31200, 'HKD')} (50.0%)`,
    ]);
  });

  it.each([
    { quantity: 0 },
    { quantity: 10, marketValue: 0, marketValueBase: 0 },
    { quantity: 10, marketValueBase: 1000 },
    { quantity: -10, marketValueBase: -1000 },
  ])('keeps shares when every holding has a value or no quantity: %p', async (values) => {
    const holdings = [snapshot.holdings[0]!, { symbol: '80700.HK', name: 'Tencent-R', currency: 'CNY', ...values }];
    expect((await chartTitles('HK', { ...snapshot, holdings }))[0]).toMatch(/^0700\.HK: .*%\)$/);
  });

  it('keeps shares when a holding only has a converted value', async () => {
    const base = [snapshot.holdings[2]!, { symbol: 'MSFT.US', name: 'Microsoft', currency: 'USD', quantity: 10, marketValueBase: 2000 }];
    expect(await chartTitles('US', { ...snapshot, holdings: base })).toEqual([
      `AAPL.US: ${formatCurrency(2000, 'USD')} (50.0%)`,
      `MSFT.US: ${formatCurrency(2000, 'USD')} (50.0%)`,
    ]);
    const short = [
      { symbol: '0700.HK', name: 'Tencent', currency: 'HKD', marketValue: 31200 },
      { symbol: '80700.HK', name: 'Tencent-R', currency: 'CNY', quantity: -10, marketValueBase: -1000 },
    ];
    expect(await chartTitles('HK', { ...snapshot, holdings: short })).toEqual([`0700.HK: ${formatCurrency(31200, 'HKD')} (100.0%)`]);
  });

  it('leaves a negative cash balance out of the shares when the account total is missing', async () => {
    const accounts = [{ ...snapshot.accounts[0]!, cash: -39000 }];
    expect(await chartTitles('HK', { ...snapshot, accounts })).toEqual([
      `0700.HK: ${formatCurrency(31200, 'HKD')} (80.0%)`,
      `9988.HK: ${formatCurrency(7800, 'HKD')} (20.0%)`,
    ]);
  });

  it('keeps converted values for all accounts and for an account in the base currency', async () => {
    expect((await chartTitles(null)).sort()).toEqual([
      `0700.HK: ${formatCurrency(4000, 'USD')} (57.1%)`,
      `9988.HK: ${formatCurrency(1000, 'USD')} (14.3%)`,
      `AAPL.US: ${formatCurrency(2000, 'USD')} (28.6%)`,
    ]);
    expect(await chartTitles('US')).toEqual([`AAPL.US: ${formatCurrency(2000, 'USD')} (100.0%)`]);
    expect(snapshot.holdings[0]!.marketValueBase).toBe(4000);
  });
});
