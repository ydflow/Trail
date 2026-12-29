import React from 'react';
import { useTranslation } from 'react-i18next';
import type { Quote } from '@finagent/core';
import { formatCompactNumber, formatNumber } from '@finagent/i18n';
import { formatFixed } from '../../../lib/quoteFormat';
import { MetricGrid } from './MetricGrid';

const fmtNum = (n: number | null | undefined, digits = 2): string =>
  formatNumber(n ?? undefined, undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });

const fmtCompact = (n: number | null | undefined): string => formatCompactNumber(n ?? undefined);

function fmtTime(ts: number | null | undefined): string {
  if (ts == null || !Number.isFinite(ts) || ts <= 0) return '—';
  const ms = ts < 10_000_000_000 ? ts * 1000 : ts;
  if (ms > 8_640_000_000_000_000) return '—';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const signed = (n: number): string => formatFixed(n, { signed: true });

interface QuoteCardProps {
  quote: Quote;
}

/** Renders a defensive, Quote-shaped object produced by a get_quote tool call. */
export const QuoteCard: React.FC<QuoteCardProps> = ({ quote }) => {
  const { t } = useTranslation();
  const symbol = quote.symbol || '—';
  const change = quote.change ?? 0;
  const changePercent = quote.changePercent ?? 0;
  const isPositive = change >= 0;
  const tone = isPositive ? 'text-[var(--mac-green)]' : 'text-[var(--mac-red)]';

  return (
    <div className="mac-stock-tile rounded-[12px] p-3.5">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-foreground/40">{t('agent.quote.title')}</div>
          <div className="mt-0.5 truncate text-[15px] font-semibold text-foreground">{symbol}</div>
        </div>
        <div className="text-right">
          <div className="text-[20px] font-semibold tracking-tight text-foreground">
            {fmtNum(quote.lastPrice)}
          </div>
          <div className={`text-[12px] font-semibold ${tone}`}>
            {signed(change)} ({signed(changePercent)}%)
          </div>
        </div>
      </div>
      <div className="mt-3">
        <MetricGrid
          columns={3}
          items={[
            { label: t('agent.quote.open'), value: fmtNum(quote.open) },
            { label: t('agent.quote.high'), value: fmtNum(quote.high) },
            { label: t('agent.quote.low'), value: fmtNum(quote.low) },
            { label: t('agent.quote.prevClose'), value: fmtNum(quote.prevClose) },
            { label: t('agent.quote.volume'), value: fmtCompact(quote.volume) },
            { label: t('agent.quote.updated'), value: fmtTime(quote.timestampUnverified ? undefined : quote.timestamp) },
          ]}
        />
      </div>
    </div>
  );
};
