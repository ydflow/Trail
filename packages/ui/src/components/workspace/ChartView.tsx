import { type ReactNode, useEffect, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import { isMainlandStockSymbol, type ApiError } from '@finagent/core';
import { activeSymbolAtom, workspaceRefreshAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { Button } from '../primitives/Button';
import { DataFreshness } from '../primitives/DataFreshness';
import { FinancialKLineChart } from '../chart/FinancialKLineChart';
import { normalizeKlines, type FinancialBar } from '../chart/klineAdapter';
import { beijingDate, TushareClose, TushareError } from './TushareData';

const PERIODS = ['1m', '5m', '15m', '1h', '1d', '1w'] as const;
const TUSHARE_PERIODS = ['1d', '1w'] as const;
type Period = typeof PERIODS[number];
const periodButton = 'h-7 rounded-md px-2.5 text-xs font-medium text-text-muted hover:bg-surface-hover disabled:opacity-45 aria-pressed:bg-accent aria-pressed:text-accent-foreground';

export function ChartView() {
  const { t } = useTranslation();
  const symbol = useAtomValue(activeSymbolAtom);
  if (!symbol) return <div className="flex h-full items-center justify-center text-xs text-text-muted">
    {t('security.chart.selectSymbol')}
  </div>;
  // Never carry an intraday selection into a market with daily data only.
  return <MarketChart key={isMainlandStockSymbol(symbol) ? symbol : 'other'} symbol={symbol} />;
}

function MarketChart({ symbol }: { symbol: string }) {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const revision = useAtomValue(workspaceRefreshAtom);
  const [period, setPeriod] = useState<Period>('1d');
  const [history, setHistory] = useState(false);
  const [tushare, setTushare] = useState(false);
  const [bars, setBars] = useState<FinancialBar[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [retry, setRetry] = useState(0);
  const channel = isMainlandStockSymbol(symbol) ? client.tushare : undefined;

  useEffect(() => {
    let cancelled = false;
    setBars(null);
    setError(null);
    async function load() {
      const result = await client.market.getKline({ symbol, period, limit: 300 });
      if (cancelled) return;
      const source = result.ok && result.data.length
        ? result.data[0]?.source === 'tushare'
        : await channel?.status().then(status => status.ok && status.data.enabled).catch(() => false);
      if (cancelled) return;
      setTushare(!!source);
      if (!source) setHistory(false);
      if (!result.ok) return setError(result.error);
      if (source && period !== '1d' && period !== '1w') {
        return setError({ code: 'UNSUPPORTED_CAPABILITY', message: '' });
      }
      setBars(normalizeKlines(result.data));
    }
    void load().catch((err: unknown) => {
      if (!cancelled) setError({ code: 'NETWORK_ERROR', message: !channel && err instanceof Error ? err.message : '' });
    });
    return () => { cancelled = true; };
  }, [symbol, period, retry, client, channel, revision]);

  let body: ReactNode;
  if (error) {
    body = <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
      {tushare
        ? <TushareError code={error.code} />
        : <span className="text-xs text-negative">{error.message || t('security.chart.loadFailed')}</span>}
      <Button variant="outline" size="sm" onClick={() => setRetry(value => value + 1)}>
        {t('common.retry')}
      </Button>
    </div>;
  } else if (!bars?.length) {
    body = <div className="flex h-full items-center justify-center text-xs text-text-muted">
      {t(bars ? 'security.chart.noData' : 'security.chart.loading')}
    </div>;
  } else if (tushare && history && period === '1d') {
    body = <DailyHistory bars={bars} />;
  } else {
    body = <FinancialKLineChart bars={bars} symbol={symbol} period={period} showMA showEMA />;
  }

  const latest = bars?.at(-1);
  const providerName = latest?.provider?.providerId === 'demo' ? t('demo.badge') : latest?.provider?.providerName;
  return <div className="flex h-full min-h-[300px] flex-col gap-3 bg-background p-4">
    <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-surface px-2 py-1.5 shadow-sm">
      {(tushare ? TUSHARE_PERIODS : PERIODS).map(value => <button
        key={value} type="button" className={periodButton}
        data-testid={tushare && value === '1d' ? 'tushare-chart' : undefined}
        disabled={!!channel && !bars && !error && value !== '1d' && value !== '1w'}
        onClick={() => { setHistory(false); setPeriod(value); }}
        aria-pressed={period === value && !history}>
        {tushare ? t(value === '1d' ? 'security.tushare.daily' : 'security.tushare.weekly') : value}
      </button>)}
      {tushare && <button type="button" data-testid="tushare-history" className={periodButton}
        onClick={() => { setHistory(true); setPeriod('1d'); }} aria-pressed={history}>
        {t('security.tushare.history')}
      </button>}
      {latest && <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 text-[11px] text-text-muted">
        {tushare ? <>
          <span>{t('security.tushare.prices')}</span>
          <TushareClose timestamp={latest.timestamp} />
        </> : <DataFreshness providerName={providerName} updatedAtMs={latest.timestamp * 1000} />}
      </div>}
    </div>
    <div className="min-h-0 flex-1 overflow-hidden rounded-[14px] border border-border bg-surface shadow-sm">{body}</div>
  </div>;
}

function DailyHistory({ bars }: { bars: FinancialBar[] }) {
  const { t, i18n } = useTranslation();
  const cell = 'border-b border-border px-3 py-2';
  return <div className="h-full overflow-auto">
    <table data-testid="tushare-history-table" aria-label={t('security.tushare.history')}
      className="w-full whitespace-nowrap text-right text-xs tabular-nums">
      <thead className="sticky top-0 z-10 bg-surface-muted"><tr>
        <th scope="col" className={cell + ' sticky left-0 text-left'}>{t('security.tushare.tradeDate')}</th>
        <th scope="col" className={cell}>{t('security.tushare.openPrice')}</th>
        <th scope="col" className={cell}>{t('security.header.high')}</th>
        <th scope="col" className={cell}>{t('security.header.low')}</th>
        <th scope="col" className={cell}>{t('security.tushare.closePrice')}</th>
        <th scope="col" className={cell}>{t('security.tushare.shares')}</th>
      </tr></thead>
      <tbody>{bars.slice().reverse().map(bar => <tr key={bar.timestamp}>
        <th scope="row" className={cell + ' sticky left-0 text-left'}>{beijingDate(bar.timestamp)}</th>
        <td className={cell}>{bar.open.toFixed(2)}</td>
        <td className={cell}>{bar.high.toFixed(2)}</td>
        <td className={cell}>{bar.low.toFixed(2)}</td>
        <td className={cell}>{bar.close.toFixed(2)}</td>
        <td className={cell}>{bar.volume?.toLocaleString(i18n.language) ?? '—'}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
