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

describe('AssetPieChart largest holdings', () => {
  const small = ['AA.US', 'BB.US', 'CC.US', 'DD.US', 'EE.US', 'FF.US', 'GG.US', 'HH.US'];
  const holding = (symbol: string, marketValueBase: number) => ({ symbol, name: symbol, currency: 'USD', marketValueBase });
  const nine = [...small.map((symbol) => holding(symbol, 1)), holding('BIG.US', 92)];

  async function chart(holdings: PortfolioView['holdings'], cash = 0) {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(withI18n(<AssetPieChart view={{ ...view, totalAssets: 100, cash, holdings }} />));
    });
    const bars = Array.from(container.querySelectorAll<HTMLElement>('[title]')).map((bar) => ({
      title: bar.title, width: bar.style.width, color: bar.style.backgroundColor,
    }));
    const legend = Array.from(container.querySelectorAll<HTMLElement>('.grid > div')).map((row) => ({
      text: row.textContent, color: row.querySelector<HTMLElement>('div')!.style.backgroundColor,
    }));
    await act(async () => root.unmount());
    if (bars.length > 0) expect(legend.map((row) => row.color)).toEqual(bars.map((bar) => bar.color));
    expect(new Set(bars.map((bar) => bar.color)).size).toBe(bars.length);
    return { bars, legend: legend.map((row) => row.text) };
  }

  it('shows the largest holding and the same chart whatever the input order', async () => {
    const reversed = [...nine].reverse();
    const shown = await chart(nine);
    expect(await chart(reversed)).toEqual(shown);
    expect(shown.legend).toEqual(['BIG.US:92.0%', ...small.slice(0, 7).map((symbol) => `${symbol}:1.0%`), 'Other:1.0%']);
    expect(shown.bars[0]).toMatchObject({ title: `BIG.US: ${formatCurrency(92, 'USD')} (92.0%)`, width: '92%' });
    expect(shown.bars.at(-1)).toMatchObject({ title: `Other: ${formatCurrency(1, 'USD')}`, width: '1%' });
    expect(nine.map((h) => h.symbol)).toEqual([...small, 'BIG.US']);
  });

  it('keeps one of the eight places for positive cash', async () => {
    const { legend } = await chart([...small.map((symbol) => holding(symbol, 1)), holding('BIG.US', 87)], 5);
    expect(legend).toEqual(['Cash:5.0%', 'BIG.US:87.0%', ...small.slice(0, 6).map((symbol) => `${symbol}:1.0%`), 'Other:2.0%']);
  });

  it('shows every holding without Other when there are fewer than eight', async () => {
    const { legend } = await chart([
      holding('AA.US', 10), holding('BIG.US', 70), { ...holding('0700.HK', 20), currency: 'HKD', marketValue: 156 },
    ]);
    expect(legend).toEqual(['BIG.US:70.0%', '0700.HK:20.0%', 'AA.US:10.0%']);
  });

  it('keeps the input order and shows amounts when a holding cannot be compared in the base currency', async () => {
    const { bars, legend } = await chart([
      { symbol: '0700.HK', name: 'Tencent', currency: 'HKD', marketValue: 10 }, ...nine,
    ]);
    expect(bars).toEqual([]);
    expect(legend).toEqual([`0700.HK:${formatCurrency(10, 'HKD')}`, ...nine.map((h) => `${h.symbol}:${formatCurrency(h.marketValueBase, 'USD')}`)]);
  });

  it('compares base-currency holdings that have no separate converted value', async () => {
    const { legend } = await chart([holding('AA.US', 10), { symbol: 'BIG.US', name: 'Big', currency: 'USD', marketValue: 90 }]);
    expect(legend).toEqual(['BIG.US:90.0%', 'AA.US:10.0%']);
  });
});
