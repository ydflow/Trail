import React, { useEffect } from 'react';
import { quotePriceUnit } from '../workspace/quoteCurrency';
import { CirclePlus, X } from 'lucide-react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  watchlistAtom,
  quoteCacheAtomFamily,
  watchlistLatestTimestampAtom,
  watchlistQuotesAreDemoAtom,
  fetchQuoteAtom,
  addToWatchlistAtom,
  removeFromWatchlistAtom,
  activeSymbolAtom,
  activeViewAtom,
} from '../../atoms';
import { useFinagentClient } from '../../client';
import { useWatchlistInfo } from './useWatchlistNames';
import { isValidWatchlistSymbol, normalizeWatchlistSymbol } from './watchlistSymbol';
import { beijingDate, mainlandChangeColor } from '../workspace/TushareData';
import { formatFixed } from '../../lib/quoteFormat';
import { Input } from '../primitives/Input';
import { Button } from '../primitives/Button';
import { DataFreshness } from '../primitives/DataFreshness';
import { DemoBadge } from '../primitives/DemoBadge';

const DASH = '\u2014';

const formatPercent = (value: number): string =>
  formatFixed(value, { signed: true, percent: true });

export const Watchlist: React.FC<{ showHeader?: boolean }> = ({ showHeader = true }) => {
  const { t } = useTranslation();
  const watchlist = useAtomValue(watchlistAtom);
  const { names, currencies } = useWatchlistInfo(watchlist);
  const addSymbol = useSetAtom(addToWatchlistAtom);
  const removeSymbol = useSetAtom(removeFromWatchlistAtom);
  const setActiveSymbol = useSetAtom(activeSymbolAtom);
  const setActiveView = useSetAtom(activeViewAtom);
  const activeSymbol = useAtomValue(activeSymbolAtom);
  const latestTimestamp = useAtomValue(watchlistLatestTimestampAtom);
  const quotesAreDemo = useAtomValue(watchlistQuotesAreDemoAtom);

  const [newSymbol, setNewSymbol] = React.useState('');
  const [error, setError] = React.useState('');

  const handleAddSymbol = () => {
    const symbol = normalizeWatchlistSymbol(newSymbol);
    if (!symbol) return;

    if (!isValidWatchlistSymbol(symbol)) {
      setError(t('navigation.invalidSymbol'));
      return;
    }

    if (watchlist.includes(symbol)) {
      setError(t('navigation.watchlistDuplicate'));
      return;
    }

    addSymbol(symbol);
    setNewSymbol('');
    setError('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      handleAddSymbol();
    }
  };

  return (
    <div className="trail-watchlist flex h-full flex-col">
      <div className="trail-watchlist-header border-b mac-section-divider px-3 py-3">
        {showHeader && (
          <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-0.5">
            <span className="text-[11px] font-semibold uppercase text-foreground/42">
              {t('navigation.watchlist')}
            </span>
            <span className="flex min-w-0 items-center gap-2">
              {quotesAreDemo && <DemoBadge />}
              <DataFreshness
                updatedAtMs={
                  latestTimestamp ? latestTimestamp * 1000 : undefined
                }
                className="min-w-0 text-right leading-tight"
              />
            </span>
          </div>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-1.5">
          <Input
            value={newSymbol}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              setNewSymbol(e.target.value.toUpperCase());
              setError('');
            }}
            onKeyDown={handleKeyDown}
            placeholder="600519.SH"
            error={error}
            className="h-8 w-full min-w-0 text-[12px]"
          />
          <Button size="icon" onClick={handleAddSymbol} aria-label={t('navigation.watchlistAddSymbol')}>
            <CirclePlus className="h-4 w-4" strokeWidth={1.8} />
          </Button>
        </div>
      </div>

      <div className="trail-watchlist-list flex-1 overflow-y-auto p-1.5">
        {watchlist.map((symbol) => (
          <WatchlistRow
            key={symbol}
            symbol={symbol}
            name={names[symbol] || symbol}
            currency={currencies[symbol]}
            active={symbol === activeSymbol}
            onSelect={() => {
              setActiveSymbol(symbol);
              setActiveView('overview');
            }}
            onRemove={() => removeSymbol(symbol)}
          />
        ))}
        {watchlist.length === 0 && (
          <div className="py-8 text-center text-[13px] text-foreground/44">
            <p>{t('navigation.watchlistEmpty')}</p>
            <p className="mt-1">{t('navigation.watchlistAddSymbols')}</p>
          </div>
        )}
      </div>
    </div>
  );
};

interface WatchlistRowProps {
  symbol: string;
  name: string;
  currency?: string;
  active: boolean;
  onSelect: () => void;
  onRemove: () => void;
}

const WatchlistRow: React.FC<WatchlistRowProps> = ({
  symbol,
  name,
  currency,
  active,
  onSelect,
  onRemove,
}) => {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const cache = useAtomValue(quoteCacheAtomFamily(symbol));
  const fetchQuote = useSetAtom(fetchQuoteAtom);

  useEffect(() => {
    fetchQuote({ client, symbol });
    const interval = setInterval(() => fetchQuote({ client, symbol }), 30000);
    return () => clearInterval(interval);
  }, [client, symbol, fetchQuote]);

  const quote = cache.data;
  const closeHint = quote?.source === 'tushare'
    ? 'Tushare Pro · ' + t('security.tushare.close', { date: beijingDate(quote.timestamp) })
    : undefined;
  const status = !quote ? null : cache.isDemo ? t('demo.badge') : cache.error ? t('common.refreshFailed') : null;
  const statusHint = cache.isDemo ? t('demo.hint') : t('common.previousQuote');
  const statusId = React.useId();
  const loading = !quote && !cache.error;
  const changeColor = quote?.source === 'tushare' ? mainlandChangeColor(quote.change) : quote
    ? quote.change >= 0
      ? 'var(--positive)'
      : 'var(--negative)'
    : undefined;

  return (
    <div
      className={`trail-watchlist-row group relative flex cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 transition-colors ${
        active
          ? 'trail-watchlist-row--active bg-[var(--mac-blue-soft)]'
          : 'hover:bg-[var(--mac-sidebar-hover)]'
      }`}
    >
      <button type="button" aria-label={symbol} aria-describedby={status ? statusId : undefined}
        data-testid={`watchlist-row-${symbol}`} onClick={onSelect}
        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${closeHint ? 'flex-wrap' : ''}`}>
        <span className={closeHint ? 'min-w-0 flex-[1_0_4.5rem]' : 'min-w-0 flex-1'}>
          <span className="block truncate text-[12px] font-bold uppercase tracking-tight text-foreground">
            {symbol}
          </span>
          <span className="flex items-baseline gap-1">
            {status && (
              <span id={statusId} title={statusHint} className="shrink-0 text-[10px] leading-tight text-foreground/70">{status}</span>
            )}
            {name !== symbol && <span className="truncate text-[11px] text-foreground/48">{name}</span>}
          </span>
        </span>

        <span className="shrink-0 text-right tabular-nums">
          {loading ? (
            <span className="block h-3.5 w-14 animate-pulse rounded bg-foreground/10" />
          ) : quote ? (
            <>
              <span className="block text-[12px] font-semibold text-foreground" title={closeHint}>
                {closeHint && <small className="mr-1 font-normal text-text-muted">{t('security.tushare.closePrice')}</small>}
                {quotePriceUnit(symbol, cache.isDemo ? undefined : currency) + quote.lastPrice.toFixed(2)}
              </span>
              <span className="block text-[11px]" style={{ color: changeColor }}>{formatPercent(quote.changePercent)}</span>
            </>
          ) : (
            <span className="text-[12px] text-foreground/40">{DASH}</span>
          )}
        </span>
      </button>

      <button
        type="button" onClick={onRemove}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-foreground/38 opacity-0 transition-smooth hover:bg-foreground/8 hover:text-[var(--negative)] group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
        aria-label={t('navigation.watchlistRemoveSymbol', { symbol })}
      >
        <X className="h-3 w-3" strokeWidth={1.8} />
      </button>
    </div>
  );
};
