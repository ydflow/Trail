import React, { useEffect, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import type { NewsItem } from '@finagent/core';
import { activeSymbolAtom, workspaceRefreshAtom } from '../../atoms';
import { useFinagentClient } from '../../client';

type TFunc = (key: string, vars?: Record<string, unknown>) => string;

/**
 * Largest second-based timestamp a `Date` can represent: `Date` accepts
 * ±8.64e15 milliseconds, so a feed timestamp above 8.64e12 seconds would make
 * `toISOString()` throw a RangeError.
 */
const MAX_TIMESTAMP_SECONDS = 8.64e12;

/** A publication time we can safely format: finite, positive and in Date range. */
const isDisplayableTimestamp = (timestamp: number): boolean =>
  Number.isFinite(timestamp) && timestamp > 0 && timestamp <= MAX_TIMESTAMP_SECONDS;

/**
 * Publication time to show and sort by. An unverified time is the feed's
 * fetch time, not the publication time, so it is treated as unknown.
 */
const shownTimestamp = (item: NewsItem): number =>
  item.timestampUnverified ? Number.NaN : item.timestamp;

/** Sort key that keeps unusable publication times after the real ones. */
const sortKey = (timestamp: number): number =>
  isDisplayableTimestamp(timestamp) ? timestamp : 0;

/** Publication time as a `Date`, or `null` when the feed value is unusable. */
const displayDate = (timestamp: number): Date | null =>
  isDisplayableTimestamp(timestamp) ? new Date(timestamp * 1000) : null;

const relativeTime = (timestamp: number, t: TFunc): string => {
  if (!isDisplayableTimestamp(timestamp)) return t('common.unknown');
  const diff = Date.now() - timestamp * 1000;
  if (diff < 0) return t('security.news.justNow');
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return t('security.news.justNow');
  if (minutes < 60) return t('security.news.minutesAgo', { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('security.news.hoursAgo', { n: hours });
  const days = Math.floor(hours / 24);
  if (days < 30) return t('security.news.daysAgo', { n: days });
  const months = Math.floor(days / 30);
  if (months < 12) return t('security.news.monthsAgo', { n: months });
  const years = Math.floor(months / 12);
  return t('security.news.yearsAgo', { n: years });
};

export const NewsView: React.FC = () => {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const symbol = useAtomValue(activeSymbolAtom);
  const refreshRevision = useAtomValue(workspaceRefreshAtom);

  const [news, setNews] = useState<NewsItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!symbol) {
      setNews(null);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setNews(null);

    client.market.getNews(symbol).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setNews([...res.data].sort((a, b) =>
          sortKey(shownTimestamp(b)) - sortKey(shownTimestamp(a))));
      } else {
        setError(res.error.message);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [client, symbol, refreshRevision]);

  if (!symbol) return null;

  if (loading) {
    return (
      <div className="space-y-2 p-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded-[12px] border border-[var(--mac-border)] bg-white"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="m-4 rounded-[14px] border border-[var(--mac-border)] bg-white p-5 text-[12px] text-foreground/54 shadow-[0_1px_2px_rgba(15,23,42,0.035)]">
        {t('security.news.unavailable', { error })}
      </div>
    );
  }

  if (!news || news.length === 0) {
    return (
      <div className="m-4 flex min-h-32 items-center justify-center rounded-[14px] border border-[var(--mac-border)] bg-white p-4 text-[13px] text-foreground/44 shadow-[0_1px_2px_rgba(15,23,42,0.035)]">
        {t('security.news.none')}
      </div>
    );
  }

  return (
    <ul className="m-4 overflow-hidden rounded-[14px] border border-[var(--mac-border)] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.035)]">
      {news.map((item) => (
        <li key={item.id}>
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-start gap-3 border-b border-[var(--mac-border)]/70 px-4 py-3.5 transition-colors last:border-b-0 hover:bg-[#f7f8fa]"
          >
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium leading-snug text-foreground group-hover:text-[var(--mac-blue)]">
                {item.title}
              </div>
              {item.summary && (
                <div className="mt-1 line-clamp-2 text-[12px] text-foreground/48">
                  {item.summary}
                </div>
              )}
            </div>
            <time
              dateTime={displayDate(shownTimestamp(item))?.toISOString()}
              title={displayDate(shownTimestamp(item))?.toLocaleString() ?? t('common.unknown')}
              className="shrink-0 pt-0.5 text-[11px] tabular-nums text-foreground/42">
              {relativeTime(shownTimestamp(item), t)}
            </time>
          </a>
        </li>
      ))}
    </ul>
  );
};
