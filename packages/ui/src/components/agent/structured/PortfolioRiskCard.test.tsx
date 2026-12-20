import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { createSyncI18n, i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n';
import type { Holding, PortfolioSnapshot } from '@finagent/core';
import { installHappyDom } from '../../../test/setupHappyDom';
import { PortfolioRiskCard } from './PortfolioRiskCard';

let restore: () => void;
const initialLocale = i18nCurrentLocale();
beforeAll(() => {
  restore = installHappyDom().restore;
});
afterAll(() => {
  restore();
  i18nSetCurrentLocale(initialLocale); // createSyncI18n switches the formatter locale
});

// weight of the one holding, as a share of total assets
function portfolio(weightPct: number | null): PortfolioSnapshot {
  const holdings = weightPct === null ? [] : [{ symbol: 'AAPL.US', marketValueBase: weightPct * 1000 } as Holding];
  return { totalAssets: 100_000, cash: 1_000, baseCurrency: 'USD', holdings } as unknown as PortfolioSnapshot;
}

async function levelText(locale: 'zh-CN' | 'en-US', weightPct: number | null): Promise<string> {
  // Own instance, passed through the provider: leaves the shared test i18n and formatter locale alone.
  const i18n = createSyncI18n({ locale });
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <I18nextProvider i18n={i18n}>
        <PortfolioRiskCard portfolio={portfolio(weightPct)} />
      </I18nextProvider>
    );
  });
  const text = container.querySelector('span.font-bold')?.textContent ?? '';
  await act(async () => root.unmount());
  return text;
}

describe('PortfolioRiskCard risk level', () => {
  it('shows a localized label for HIGH / MED / LOW', async () => {
    expect(await levelText('zh-CN', 50)).toBe('高');
    expect(await levelText('zh-CN', 30)).toBe('中');
    expect(await levelText('zh-CN', 10)).toBe('低');
    expect(await levelText('en-US', 50)).toBe('High');
    expect(await levelText('en-US', 30)).toBe('Medium');
    expect(await levelText('en-US', 10)).toBe('Low');
  });

  it('keeps the dash when there is nothing to rate', async () => {
    expect(await levelText('zh-CN', null)).toBe('—');
  });
});
