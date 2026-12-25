import React from 'react';
import { useTranslation } from 'react-i18next';
import type { PortfolioView } from '../../atoms/portfolioAtoms';
import { formatCurrency } from '@finagent/i18n';

interface AssetPieChartProps {
  view: PortfolioView;
}

const COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
  'var(--chart-7)',
  'var(--chart-8)',
];

interface Slice {
  name: string;
  value: number;
  currency?: string;
  color: string;
}

export const AssetPieChart: React.FC<AssetPieChartProps> = ({ view }) => {
  const { t } = useTranslation();
  const holdingsValue = view.holdings
    .map((h) => h.marketValueBase || h.marketValue || 0)
    .reduce((sum, v) => sum + (v > 0 ? v : 0), 0);
  const cash = view.cash ?? 0;
  const total = view.totalAssets ?? (holdingsValue + Math.max(cash, 0));

  const holdings = view.holdings
    .map((h) => {
      const value = h.marketValueBase || h.marketValue || 0;
      if (!value && h.snapshotMarketValueBase) {
        return { name: h.symbol, value: h.snapshotMarketValueBase, currency: view.snapshot.baseCurrency, comparable: false };
      }
      return {
        name: h.symbol,
        value,
        currency: h.marketValueBase ? view.baseCurrency : h.currency,
        comparable: !!h.marketValueBase || (h.currency != null && h.currency === view.baseCurrency),
      };
    })
    .filter((h) => h.value > 0);
  const incomplete = view.totalAssets === undefined && view.holdings.some((h) =>
    h.quantity && h.marketValue === undefined && !h.marketValueBase && !h.snapshotMarketValueBase);
  const comparable = !incomplete && holdings.every((h) => h.comparable);
  if (comparable) {
    holdings.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  }

  const items: Slice[] = [
    { name: t('portfolio.cash'), value: cash, currency: view.baseCurrency, color: 'var(--foreground-subtle)' },
    ...holdings.map((h, i) => ({ ...h, color: COLORS[i % COLORS.length] })),
  ].filter((item) => item.value > 0);

  const maxItems = comparable ? 8 : items.length;
  const displayItems = items.slice(0, maxItems);
  const otherValue = items.slice(maxItems).reduce((sum, item) => sum + item.value, 0);

  if ((comparable && total <= 0) || items.length === 0) {
    return (
      <div className="p-4 bg-[oklch(var(--bg-secondary))] rounded-lg text-center text-[oklch(var(--text-secondary))]">
        {t('portfolio.noHoldingsToDisplay')}
      </div>
    );
  }

  return (
    <div className="p-4 bg-[oklch(var(--bg-secondary))] rounded-lg">
      <h3 className="font-semibold text-[oklch(var(--text-primary))] mb-4">
        {t('portfolio.assetAllocation')}
      </h3>

      {comparable && (
        <div className="flex h-4 rounded-full overflow-hidden mb-4">
          {displayItems.map((item, i) => (
            <div
              key={i}
              className="transition-all"
              style={{ width: `${(item.value / total) * 100}%`, backgroundColor: item.color }}
              title={`${item.name}: ${formatCurrency(item.value, item.currency)} (${((item.value / total) * 100).toFixed(1)}%)`}
            />
          ))}
          {otherValue > 0 && (
            <div
              className="bg-gray-500"
              style={{ width: `${(otherValue / total) * 100}%` }}
              title={`${t('portfolio.other')}: ${formatCurrency(otherValue, view.baseCurrency)}`}
            />
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {displayItems.map((item, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <div className="w-3 h-3 shrink-0 rounded-sm" style={{ backgroundColor: item.color }} />
            <span className="text-[oklch(var(--text-secondary))] truncate">
              {item.name}:
            </span>
            <span className="text-[oklch(var(--text-primary))] font-medium">
              {comparable ? `${((item.value / total) * 100).toFixed(1)}%` : formatCurrency(item.value, item.currency)}
            </span>
          </div>
        ))}
        {otherValue > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <div className="w-3 h-3 rounded-sm bg-gray-500" />
            <span className="text-[oklch(var(--text-secondary))]">{t('portfolio.other')}:</span>
            <span className="text-[oklch(var(--text-primary))] font-medium">
              {((otherValue / total) * 100).toFixed(1)}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
