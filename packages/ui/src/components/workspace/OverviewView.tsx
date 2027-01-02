import { quotePriceUnit } from './quoteCurrency';
import React, { useEffect, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  isMainlandStockSymbol,
  type Holding,
  type PortfolioSnapshot,
} from '@finagent/core';
import { activeSymbolAtom, quoteCacheAtomFamily, workspaceRefreshAtom } from '../../atoms';
import { formatMoney, formatPercent, formatQuantity, formatSignedMoney } from '../../lib/money';
import { formatFixed } from '../../lib/quoteFormat';
import { useFinagentClient } from '../../client';
import { mainlandChangeColor, profileRows, TushareClose, TushareError, ValuationDate, valuationRows } from './TushareData';
import { useSecurityFundamentals } from './useSecurityFundamentals';

const DASH = '\u2014';

const fmtNumber = (value: number): string => value.toLocaleString();
const fmtPercent = (value: number): string => formatFixed(value, { percent: true });
const fmtSigned = (value: number): string => formatFixed(value, { signed: true });

const signColor = (value: number): string =>
  value >= 0 ? 'var(--positive)' : 'var(--negative)';

interface BlockProps {
  title: string;
  children: React.ReactNode;
}

const Block: React.FC<BlockProps> = ({ title, children }) => (
  <section className="min-w-0 rounded-[14px] border border-border bg-surface p-4 shadow-sm">
    <h3 className="mb-3 text-[10px] font-semibold uppercase tracking-[0.11em] text-foreground/48">
      {title}
    </h3>
    {children}
  </section>
);

interface MetricProps {
  label: string;
  value: string;
  color?: string;
  mono?: boolean;
}

const Metric: React.FC<MetricProps> = ({ label, value, color, mono = true }) => (
  <div className="flex min-h-8 items-center justify-between gap-3 border-b border-[var(--mac-border)]/70 py-1 last:border-b-0">
    <span className="text-[12px] text-foreground/54">{label}</span>
    <span
      className={`text-right text-[13px] font-medium text-foreground ${mono ? 'tabular-nums' : ''}`}
      style={color ? { color } : undefined}
    >
      {value}
    </span>
  </div>
);

export const OverviewView: React.FC = () => {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const symbol = useAtomValue(activeSymbolAtom);
  const refreshRevision = useAtomValue(workspaceRefreshAtom);

  // The header already requests this quote and refreshes the same atom.
  const cache = useAtomValue(quoteCacheAtomFamily(symbol ?? ''));
  const quote = cache.isDemo ? null : cache.data;
  const tushare = quote?.source === 'tushare';
  const { calcIndex, staticInfo, valuationError, profileError } = useSecurityFundamentals(symbol);
  const priceUnit = quotePriceUnit(symbol, tushare ? 'CNY' : staticInfo?.currency);
  const fmtPrice = (value: number) => priceUnit + value.toFixed(2);
  const [portfolio, setPortfolio] = useState<PortfolioSnapshot | null>(null);
  const [range, setRange] = useState<{ low: number; high: number; symbol: string } | null>(null);
  const [rangeLoading, setRangeLoading] = useState(false);

  useEffect(() => {
    setPortfolio(null);
    setRange(null);
    if (!symbol) return;

    let cancelled = false;

    client.market.getPortfolio().then((res) => {
      if (!cancelled) setPortfolio(res.ok ? res.data : null);
    }).catch(() => undefined);

    setRangeLoading(true);
    client.market
      .getKline({ symbol, period: '1d', limit: isMainlandStockSymbol(symbol) ? 300 : 260 })
      .then((res) => {
        if (cancelled || !res.ok || !res.data.length) return;
        if (res.data[0]?.source === 'tushare') {
          // Share the chart's daily query, then bound the range to 52 calendar weeks.
          const end = Math.max(...res.data.map(bar => bar.timestamp));
          const recent = res.data.filter(bar => bar.timestamp > end - 52 * 7 * 86_400);
          setRange({
            low: Math.min(...recent.map(bar => bar.low)),
            high: Math.max(...recent.map(bar => bar.high)),
            symbol,
          });
          return;
        }
        const closes = res.data.slice(-260).map(bar => bar.close);
        setRange({ low: Math.min(...closes), high: Math.max(...closes), symbol });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setRangeLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [client, symbol, refreshRevision]);

  if (!symbol) return null;

  const holding: Holding | undefined = portfolio?.holdings.find(
    (h) => h.symbol === symbol
  );
  const holdingValue = holding ? (holding.marketValueBase ?? holding.marketValue ?? 0) : 0;
  const totalAssets = portfolio?.totalAssets ?? 0;
  const portfolioWeight =
    holding && totalAssets > 0
      ? (holdingValue / totalAssets) * 100
      : null;

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,264px),1fr))] items-start gap-3 p-4">
      {/* Quote */}
      <Block title={t('security.overview.quote')}>
        {quote ? (
          <>
            <Metric
              label={t(tushare ? 'security.tushare.closePrice' : 'security.overview.last')}
              value={fmtPrice(quote.lastPrice)}
              color={tushare ? mainlandChangeColor(quote.change) : signColor(quote.change)}
            />
            <Metric
              label={t('security.overview.change')}
              value={`${fmtSigned(quote.change)} (${quote.change >= 0 ? '+' : ''}${fmtPercent(quote.changePercent)})`}
              color={tushare ? mainlandChangeColor(quote.change) : signColor(quote.change)}
            />
            <Metric label={t(tushare ? 'security.tushare.shares' : 'security.header.volume')} value={fmtNumber(quote.volume)} />
            {tushare && <TushareClose timestamp={quote.timestamp} />}
          </>
        ) : (
          <Metric label={t('security.overview.quote')} value={DASH} />
        )}
      </Block>

      {/* Performance */}
      <Block title={t('security.overview.performance')}>
        {quote ? (
          <>
            <Metric label={t('security.overview.dayRange')} value={`${fmtPrice(quote.low)} – ${fmtPrice(quote.high)}`} />
            <Metric label={t(tushare ? 'security.tushare.openPrice' : 'security.header.open')} value={fmtPrice(quote.open)} />
            <Metric label={t('security.header.prevClose')} value={fmtPrice(quote.prevClose)} />
          </>
        ) : (
          <Metric label={t('security.overview.dayRange')} value={DASH} />
        )}
        {rangeLoading ? (
          <Metric label={t('security.overview.week52Range')} value={t('common.loading')} />
        ) : range?.symbol === symbol ? (
          <Metric label={t('security.overview.week52Range')}
            value={`${fmtPrice(range.low)} – ${fmtPrice(range.high)}`} />
        ) : (
          <Metric label={t('security.overview.week52Range')} value={DASH} />
        )}
      </Block>

      {/* Valuation */}
      <Block title={t('security.overview.valuation')}>
        {calcIndex?.source === 'tushare' ? <>
          <ValuationDate timestamp={calcIndex.timestamp} />
          {valuationRows(calcIndex, t).map(row => <Metric key={row.label} {...row} />)}
        </> : tushare && valuationError ? <TushareError code={valuationError} testId="tushare-metric-error" />
        : calcIndex ? (
          <>
            <Metric label={t('security.overview.pe')} value={calcIndex.pe != null ? calcIndex.pe.toFixed(2) : DASH} />
            <Metric label={t('security.overview.pb')} value={calcIndex.pb != null ? calcIndex.pb.toFixed(2) : DASH} />
            <Metric
              label={t('security.overview.dpsRate')}
              value={calcIndex.dpsRate != null ? fmtPercent(calcIndex.dpsRate) : DASH}
            />
            <Metric
              label={t('security.overview.turnoverRate')}
              value={calcIndex.turnoverRate != null ? fmtPercent(calcIndex.turnoverRate) : DASH}
            />
            <Metric
              label={t('security.overview.totalMarketValue')}
              value={
                calcIndex.totalMarketValue != null
                  ? fmtNumber(calcIndex.totalMarketValue)
                  : DASH
              }
            />
          </>
        ) : (
          <Metric label={t('security.overview.valuation')} value={DASH} />
        )}
      </Block>

      {/* Basic Fundamentals */}
      <Block title={t('security.overview.basicFundamentals')}>
        {staticInfo?.source === 'tushare'
          ? profileRows(staticInfo, t).map(row => <Metric key={row.label} {...row} mono={false} />)
          : tushare && profileError ? <TushareError code={profileError} testId="tushare-metric-error" />
          : staticInfo ? (
          <>
            <Metric label={t('security.overview.eps')} value={staticInfo.eps != null ? staticInfo.eps.toFixed(2) : DASH} />
            <Metric
              label={t('security.overview.epsTtm')}
              value={staticInfo.epsTtm != null ? staticInfo.epsTtm.toFixed(2) : DASH}
            />
            <Metric
              label={t('security.overview.dividend')}
              value={staticInfo.dividend != null ? staticInfo.dividend.toFixed(4) : DASH}
            />
            <Metric
              label={t('security.overview.totalShares')}
              value={
                staticInfo.totalShares != null ? fmtNumber(staticInfo.totalShares) : DASH
              }
            />
          </>
        ) : (
          <Metric label={t('security.overview.basicFundamentals')} value={DASH} />
        )}
      </Block>

      {/* Position */}
      <Block title={t('security.overview.position')}>
        {holding ? (
          <>
            <Metric label={t('security.overview.quantity')} value={formatQuantity(holding.quantity)} />
            <Metric label={t('security.overview.avgCost')} value={formatMoney(holding.costPrice, holding.currency)} />
            <Metric label={t('security.overview.marketValue')} value={formatMoney(holding.marketValue, holding.currency)} />
            <Metric
              label={t('security.overview.unrealizedPnL')}
              value={`${formatSignedMoney(holding.unrealizedPnL, holding.currency)} (${formatPercent(holding.unrealizedPnLPercent)})`}
              color={signColor(holding.unrealizedPnL ?? 0)}
            />
            <Metric
              label={t('security.overview.portfolioWeight')}
              value={portfolioWeight != null ? fmtPercent(portfolioWeight) : DASH}
            />
          </>
        ) : (
          <Metric label={t('security.overview.noPosition')} value={DASH} />
        )}
      </Block>
    </div>
  );
};
