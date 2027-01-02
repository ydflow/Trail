import { quotePriceUnit } from './quoteCurrency';
import React, { useEffect, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { isMainlandStockSymbol, type StaticInfo, type MarketStatus } from '@finagent/core';
import { activeSymbolAtom, fetchQuoteAtom, navSectionAtom, quoteCacheAtomFamily } from '../../atoms';
import { useFinagentClient } from '../../client';
import { useMainlandNames } from '../stock/useMainlandNames';
import { DataFreshness } from '../primitives/DataFreshness';
import { mainlandChangeColor, TushareClose } from './TushareData';
import { formatFixed } from '../../lib/quoteFormat';
const DASH = '\u2014';

const formatNumber = (value: number): string => value.toLocaleString();
const formatSigned = (value: number): string => formatFixed(value, { signed: true });
const formatPercent = (value: number): string =>
  formatFixed(value, { signed: true, percent: true });

interface StatCellProps {
  label: string;
  value: string;
}

const StatCell: React.FC<StatCellProps> = ({ label, value }) => (
  <div className="min-w-0 border-l border-[var(--mac-border)] pl-3 first:border-l-0 first:pl-0">
    <div className="truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-foreground/42">
      {label}
    </div>
    <div className="mt-1 truncate text-[12px] font-medium tabular-nums text-foreground/80">{value}</div>
  </div>
);

export const SecurityHeader: React.FC = () => {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const symbol = useAtomValue(activeSymbolAtom);
  const { names } = useMainlandNames(isMainlandStockSymbol(symbol));
  const setNavSection = useSetAtom(navSectionAtom);
  const fetchQuote = useSetAtom(fetchQuoteAtom);
  const cache = useAtomValue(quoteCacheAtomFamily(symbol ?? ''));
  const quote = cache.isDemo ? null : cache.data;
  const error = cache.error;
  const [info, setInfo] = useState<StaticInfo | null>(null);
  const [marketStatus, setMarketStatus] = useState<string | null>(null);
  const hasQuote = quote !== null;
  const tushare = quote?.source === 'tushare';

  useEffect(() => {
    if (symbol) void fetchQuote({ client, symbol });
  }, [client, symbol, fetchQuote]);

  useEffect(() => {
    let cancelled = false;
    setInfo(null);
    setMarketStatus(null);
    if (!symbol || !hasQuote) return;
    const marketSuffix = symbol.split('.').pop()?.toUpperCase();
    void client.market.getStaticInfo(symbol).then(res => {
      if (!cancelled && res.ok) setInfo(res.data);
    }).catch(() => undefined);
    if (!tushare) void client.market.getMarketStatus().then(res => {
      if (cancelled || !res.ok) return;
      const match = res.data.find((status: MarketStatus) => status.market.toUpperCase() === marketSuffix);
      setMarketStatus(match?.status ?? null);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [client, symbol, hasQuote, tushare]);

  if (!symbol) return null;

  if (error && !quote) {
    return (
      <div className="mx-4 mt-4 rounded-[16px] border border-[var(--mac-border)] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div
          className="text-[13px] font-semibold uppercase tracking-wide text-foreground/72"
          data-testid="security-header-symbol"
        >
          {symbol}
        </div>
        <div className="mt-1 text-[12px] text-foreground/54">
          {t(cache.timedOut ? 'security.header.quoteTimeout' : 'security.header.quoteUnavailable', { error })}
        </div>
      </div>
    );
  }

  if (!quote) {
    return (
      <div className="mx-4 mt-4 rounded-[16px] border border-[var(--mac-border)] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2">
          <div className="h-4 w-24 animate-pulse rounded bg-foreground/10" />
          <div className="h-4 w-12 animate-pulse rounded bg-foreground/8" />
        </div>
        <div className="mt-2 h-8 w-40 animate-pulse rounded bg-foreground/10" />
      </div>
    );
  }

  const isPositive = quote.change >= 0;
  const changeColor = tushare ? mainlandChangeColor(quote.change) : isPositive ? 'var(--td-up, var(--positive))' : 'var(--td-down, var(--negative))';
  const name = names[symbol] ?? (info?.symbol === symbol && info.name !== quote.symbol ? info.name : undefined);
  const priceUnit = quotePriceUnit(symbol, tushare ? 'CNY' : info?.symbol === symbol ? info.currency : undefined);
  const formatPrice = (value: number) => priceUnit + value.toFixed(2);
  const { providerName, delayed, stale } = quote.provenance ?? {};

  const stats: StatCellProps[] = [
    { label: t(tushare ? 'security.tushare.openPrice' : 'security.header.open'), value: formatPrice(quote.open) },
    { label: t('security.header.high'), value: formatPrice(quote.high) },
    { label: t('security.header.low'), value: formatPrice(quote.low) },
    { label: t('security.header.prevClose'), value: formatPrice(quote.prevClose) },
    { label: t(tushare ? 'security.tushare.shares' : 'security.header.volume'), value: formatNumber(quote.volume) },
  ];
  if (!tushare) stats.push(
    { label: t('security.header.turnover'), value: DASH },
    { label: t('security.header.marketStatus'), value: marketStatus ?? DASH },
  );

  return (
    <div className="mx-4 mt-4 rounded-[16px] border border-[var(--mac-border)] bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {name && <div className="truncate text-[15px] font-semibold text-foreground">{name}</div>}
            <span
              className={name
                ? 'rounded-full bg-[var(--mac-blue-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--mac-blue)]'
                : 'text-[15px] font-semibold text-foreground'}
              data-testid="security-header-symbol"
            >
              {quote.symbol}
            </span>
          </div>
          <div className="mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-foreground/42">
            {tushare ? <TushareClose timestamp={quote.timestamp} /> : marketStatus ?? t('security.header.marketStatus')}
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col items-start lg:items-end">
          <div
            className="text-[36px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-foreground"
          >
            {formatPrice(quote.lastPrice)}
          </div>
          <div
            className="mt-1 text-[13px] tabular-nums"
            style={{ color: changeColor }}
          >
            {formatSigned(quote.change)} ({formatPercent(quote.changePercent)})
          </div>
          {!tushare && (quote.timestamp ? <DataFreshness
            providerName={providerName}
            updatedAtMs={quote.timestamp * 1000}
            delayed={delayed}
            className="mt-1.5"
          /> : providerName && <span className="mt-1.5 text-[10.5px] text-foreground/42">
            {providerName}{delayed ? ' · ' + t('common.delayed') : ''}
          </span>)}
          {(error || stale) && <span className="mt-1 text-[11px] text-foreground/65">{t('navigation.quoteStale')}</span>}
          </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setNavSection('research')}
            className="rounded-[9px] bg-accent px-3.5 py-2 text-[12px] font-semibold text-accent-foreground transition-colors hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-[0.98]"
            data-testid="deep-research-button"
          >
            {t('security.header.deepResearch')}
          </button>
        </div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(100px,1fr))] gap-x-4 gap-y-3 border-t border-[var(--mac-border)] pt-3">
        {stats.map((stat) => (
          <StatCell key={stat.label} label={stat.label} value={stat.value} />
        ))}
      </div>
    </div>
  );
};
