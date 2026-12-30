import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, CalendarDays, RefreshCw, Sparkles } from 'lucide-react';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import type { ApiResult, CalendarEvent } from '@finagent/core';
import { toSupportedLocale } from '@finagent/i18n';
import { activeSymbolAtom, navSectionAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { mapUpcomingEvents, type UpcomingEventItem } from '../../atoms/todayAtoms';
import { demoCalendarEvents } from '../../demo/demoData';
import { Button } from '../primitives/Button';
import { DemoBadge } from '../primitives/DemoBadge';
import { SectionState } from '../today/TodaySection';

interface CalendarCapableMarket {
  getCalendarEvents?: (input: { eventType?: string; symbols?: string[] }) => Promise<ApiResult<CalendarEvent[]>>;
}

const MAX_TIMESTAMP_SECONDS = 8.64e12;
function isRepresentableEventDate(date: number): boolean {
  return Number.isFinite(date) && date > 0 && date <= MAX_TIMESTAMP_SECONDS;
}

/** The provider's own calendar day, when it sent one. Whitespace is not a date. */
function sourceDate(event: UpcomingEventItem): string | undefined {
  const localDate = event.localDate?.trim();
  return localDate ? localDate : undefined;
}

/**
 * A source date wins so the provider's calendar day is never shifted by the
 * reader's timezone. Otherwise the timestamp is shown in the interface
 * language — never in the host system language.
 */
function formatEventDate(event: UpcomingEventItem, locale: string): string {
  const source = sourceDate(event);
  if (source) return source;
  if (!isRepresentableEventDate(event.date)) return '';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(event.date * 1000);
}

function eventTypeKey(type: string): string {
  if (type === 'report' || type === 'financial') return 'events.earnings';
  if (type === 'macrodata') return 'events.macroData';
  return 'events.event';
}

/** Stitch Events & Catalysts surface, backed only by the optional calendar channel. */
export const EventsView: React.FC = () => {
  const { t, i18n } = useTranslation();
  const locale = toSupportedLocale(i18n.resolvedLanguage ?? i18n.language);
  const client = useFinagentClient();
  const setActiveSymbol = useSetAtom(activeSymbolAtom);
  const setNavSection = useSetAtom(navSectionAtom);
  const [events, setEvents] = useState<UpcomingEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const calendar = client.market as unknown as CalendarCapableMarket;
    if (typeof calendar.getCalendarEvents !== 'function') {
      // Channel not wired: badged sample events instead of a blank page.
      setIsDemo(true);
      setEvents(mapUpcomingEvents(demoCalendarEvents(t)));
      setLoading(false);
      return;
    }
    try {
      const result = await calendar.getCalendarEvents({ eventType: 'financial' });
      if (!result.ok) {
        // Provider error: badged sample events.
        setIsDemo(true);
        setEvents(mapUpcomingEvents(demoCalendarEvents(t)));
      } else {
        setIsDemo(false);
        setEvents(mapUpcomingEvents(result.data).filter((event) =>
          Boolean(sourceDate(event)) || isRepresentableEventDate(event.date),
        ));
      }
    } catch {
      setIsDemo(true);
      setEvents(mapUpcomingEvents(demoCalendarEvents(t)));
    } finally {
      setLoading(false);
    }
  }, [client, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const openResearch = (symbol: string) => {
    if (!symbol) return;
    setActiveSymbol(symbol);
    setNavSection('research');
  };

  const state = loading ? 'loading' : error ? 'error' : events.length === 0 ? 'empty' : null;

  return (
    <main className="trail-page trail-events-view flex h-full min-h-0 flex-col overflow-y-auto bg-background" data-testid="events-view">
      <header className="trail-page-header flex shrink-0 items-start justify-between gap-4 border-b border-border bg-surface px-6 py-5">
        <div>
          <div className="trail-eyebrow"><CalendarDays className="h-3.5 w-3.5" />{t('events.eyebrow')}</div>
          <h1 className="trail-page-title">{t('events.title')}</h1>
          <p className="trail-page-subtitle">{t('events.subtitle')}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t('common.refresh')}
        </Button>
      </header>

      <div className="grid min-h-0 flex-1 gap-5 p-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <section className="trail-page-section min-w-0">
          <div className="trail-section-heading">
            <div>
              <div className="trail-eyebrow">{t('events.upcomingEyebrow')}</div>
              <h2>{t('events.upcomingTitle')}</h2>
            </div>
            <span className="flex items-center gap-2">
              {isDemo && <DemoBadge />}
              <span className="trail-count-badge">{events.length || '—'}</span>
            </span>
          </div>

          {state === 'loading' && <SectionState kind="loading" message={t('events.loading')} />}
          {state === 'error' && <SectionState kind="error" message={error ?? t('events.loadError')} />}
          {state === 'empty' && <SectionState kind="empty" message={t('events.empty')} />}

          {events.length > 0 && (
            <div className="trail-events-list" data-testid="events-list">
              {events.map((event) => (
                <article key={event.id} className="trail-event-row">
                  <div className="trail-event-date tnum">{formatEventDate(event, locale)}</div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="trail-event-type">{t(eventTypeKey(event.type))}</span>
                      {event.symbol && <span className="trail-event-symbol">{event.symbol}</span>}
                    </div>
                    <h3>{event.name || event.symbol || t('events.marketEvent')}</h3>
                    <p>{event.content || t('events.noDescription')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {event.symbol && (
                      <button type="button" className="trail-icon-action" aria-label={t('events.openResearch', { symbol: event.symbol })} onClick={() => openResearch(event.symbol)}>
                        <ArrowUpRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <aside className="trail-events-rail trail-page-section h-fit">
          <div className="trail-eyebrow"><Sparkles className="h-3.5 w-3.5" />{t('events.catalystEyebrow')}</div>
          <h2 className="mt-2">{t('events.catalystTitle')}</h2>
          <p className="mt-2 text-[12px] leading-relaxed text-foreground/58">{t('events.catalystEmpty')}</p>
          <div className="mt-5 border-t border-border pt-4 text-[11px] leading-relaxed text-foreground/42">
            {t('events.catalystHint')}
          </div>
        </aside>
      </div>
    </main>
  );
};
