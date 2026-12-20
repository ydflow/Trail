import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight, BellRing, BookOpenText, CalendarClock, FileSearch, FileText, GitCompareArrows,
  History, RefreshCw, Search, Settings2,
} from 'lucide-react';
import { isMainlandStockSymbol, type AnnouncementStatus } from '@finagent/core';
import { AnnouncementSetup, Connections } from './AnnouncementSetup';
import { useAnnouncements } from './useAnnouncements';

interface Props {
  symbol: string;
  names: Record<string, string>;
  choose: (symbol: string) => void;
  open: (documentId: string) => void;
  compact?: boolean;
}

const codeFor = (code?: string) => code && /^[A-Z_]{2,48}$/.test(code) ? code : 'UNKNOWN';
const messageFor = (code?: string) => code?.startsWith('FILING_') ? 'filings.' + codeFor(code)
  : 'announcements.error.' + codeFor(code);

function Originals({ status, open }: Pick<Props, 'open'> & { status: AnnouncementStatus }) {
  const { t } = useTranslation();
  const available = new Set(status.items.flatMap(item => item.state === 'ready' && item.documentId ? [item.documentId] : []));
  return <div className="ta-originals td-card">
    <div className="td-row">
      <h3>{t('announcements.results')} <small>{t('announcements.count', { count: status.items.length })}</small></h3>
      <span>{t('announcements.zone')}</span>
    </div>
    {status.items.map(item => {
      const original = item.state === 'ready' ? item.documentId : undefined;
      const prior = item.previousId;
      const gap = item.state === 'unsupported' ? 'unsupportedItem' : item.state === 'ready' ? 'failed' : item.state;
      return <article key={JSON.stringify([item.source, item.id, item.documentId, item.published])}
        data-testid="announcement-item" data-id={item.id} data-source={item.source}
        data-document-id={item.documentId} data-previous-id={prior} data-state={item.state}>
        <FileText size={18} />
        <div>
          <h4>{item.title}</h4>
          <p>{t('announcements.' + item.source)} · <time dateTime={item.published}>
            {t('announcements.published', { date: item.published.replace('T', ' ') })}
          </time></p>
          {prior && (available.has(prior)
            ? <button className="td-link" data-testid="announcement-previous" onClick={() => open(prior)}>
              <History size={14} />{t('announcements.previous')}
            </button> : <p>{t('announcements.missingPrevious')}</p>)}
          {!original && item.error && <p className="ta-error">{t(messageFor(item.error), t('announcements.error.UNKNOWN'))}</p>}
        </div>
        {original ? <button className="td-link" data-testid="announcement-open" onClick={() => open(original)}>
          {t('announcements.ready')}<ArrowRight size={14} />
        </button> : <span className="td-badge">{t('announcements.' + gap)}</span>}
      </article>;
    })}
    {!status.items.length && <p className="ta-empty">{t('announcements.empty')}</p>}
  </div>;
}

function Path({ status }: { status: AnnouncementStatus }) {
  const { t, i18n } = useTranslation();
  const count = status.items.filter(item => item.state === 'ready' && item.documentId).length;
  const skipped = status.items.filter(item => item.state === 'link_only').length;
  const missing = status.items.length - count - skipped;
  const hosted = status.enabled && status.allowHostedPdf;
  const time = (value: number) => new Date(value).toLocaleString(i18n.language);
  return <div className="ta-path">
    <div className="td-row">
      <h3>{t(hosted ? 'announcements.path' : 'announcements.summary')}</h3>
      <span><CalendarClock size={15} />{status.lastSuccess
        ? t('announcements.last', { time: time(status.lastSuccess) }) : t('announcements.cadence')}</span>
    </div>
    <div className="ta-nodes">
      <div className="td-card"><h4><FileSearch size={17} />{t('announcements.discover')}</h4>
        <p>{status.enabled && status.nextRun ? t('announcements.next', { time: time(status.nextRun) })
          : t('announcements.discoverHint')}</p></div>
      <ArrowRight size={17} />
      <div className="td-card"><h4><GitCompareArrows size={17} />{t('announcements.compare')}</h4>
        <p>{status.lastSuccess || status.added || status.duplicates ? <>
          {hosted ? t('announcements.added', { count: status.added }) : t('announcements.count', { count: status.items.length })}
          {' · '}{t('announcements.duplicates', { count: status.duplicates })}
        </> : t('announcements.compareHint')}</p></div>
      <ArrowRight size={17} />
      <div className="td-card"><h4><BookOpenText size={17} />{t(hosted ? 'announcements.review' : 'announcements.catalog')}</h4>
        <p>{hosted || count > 0 ? t('announcements.available', { count }) :
          t(status.enabled ? 'announcements.authorizeHint' : 'announcements.optionalHint')}
          {skipped > 0 && <span>{t('announcements.skipped', { count: skipped })}</span>}
          {missing > 0 && <span>{t('announcements.gap', { count: missing })}</span>}
        </p></div>
    </div>
  </div>;
}

export function Announcements(props: Props) {
  // A draft grant, in-flight responses and prior company records never cross symbols.
  return <CompanyAnnouncements key={props.symbol} {...props} />;
}

function CompanyAnnouncements({ symbol, names, choose, open, compact }: Props) {
  const { t } = useTranslation();
  const [draft, edit] = useState(symbol);
  const [settings, configure] = useState(false);
  const { status, supported, error, send, pending, reload } = useAnnouncements(symbol);
  const ticker = draft.trim().toUpperCase();
  const valid = isMainlandStockSymbol(ticker);
  const changed = ticker !== symbol;
  const active = status?.enabled;
  useEffect(() => { if (active) configure(false); }, [active]);
  const running = status?.state === 'syncing';
  const issue = error || status?.error;
  const setup = !active && settings;
  const others = status?.enabledSymbols?.filter(item => item !== symbol && isMainlandStockSymbol(item));
  const disabled = status?.connections.tushare !== 'ready';

  return <section data-testid="announcements" className="ta-board" data-compact={!!compact}>
    <div className="td-row">
      <h2>{t(compact ? 'announcements.title' : 'announcements.sync')}</h2>
      <form className="ta-choose" onSubmit={event => {
        event.preventDefault();
        if (!valid) return;
        if (changed) choose(ticker);
        else { edit(ticker); void reload(); }
      }}>
        <input type="text" value={draft} data-testid="announcement-symbol" aria-label={t('announcements.symbol')}
          placeholder="600519.SH" spellCheck={false} maxLength={15}
          onChange={event => { configure(false); edit(event.target.value); }} />
        <button type="submit" className="td-outline" disabled={!valid} data-testid="announcement-select">
          <Search size={15} />{t('announcements.select')}
        </button>
      </form>
    </div>
    {!!others?.length && <div className="td-actions ta-tracked">
      {t('announcements.tracked')}{others.map(item => <button key={item} className="td-link" onClick={() => choose(item)}>
        {names[item]} {item}
      </button>)}
    </div>}
    {!supported ? <p role="status">{t('announcements.unavailable')}</p>
      : !valid || !isMainlandStockSymbol(symbol) ? <p role="status">{t('announcements.unsupported')}</p>
      : !status && !error && <p role="status">{t('navigation.pending')}</p>}
    {status && <div data-testid="announcement-status" data-symbol={symbol} data-state={status.state}
      data-enabled={active} data-allow-hosted-pdf={!!(active && status.allowHostedPdf)} className="ta-status">
      <div className="ta-banner">
        <BellRing size={20} />
        <div>
          <h3>{names[symbol]} {symbol}<span className="td-badge">{t('announcements.state.' + status.state)}</span>
            {!active && status.state === 'error' && <span className="td-badge">{t('announcements.state.off')}</span>}
          </h3>
          {active && status.source ? <>
            <p>{t(status.allowHostedPdf ? 'announcements.hosted' : 'announcements.metadata')} · {status.from} — {status.through || t('announcements.rolling')}</p>
            <p>{t('announcements.cadence')} {t('announcements.retention')}</p>
            {disabled && <p className="ta-error">{t('announcements.provider')}</p>}
          </> : <p>{t(status.items.length ? 'announcements.retained' : 'announcements.offHint')}</p>}
        </div>
        <div className="td-actions">
          {active ? <>
            <button className="td-primary" data-testid="announcement-refresh" disabled={!!pending || running || disabled || changed}
              onClick={() => void send({ action: 'refresh', symbol })}>
              <RefreshCw size={15} className={running ? 'motion-safe:animate-spin' : ''} />
              {t(issue ? 'announcements.retry' : 'announcements.refresh')}
            </button>
            <button className="td-outline" data-testid="announcement-revoke" disabled={pending === 'revoke' || changed}
              onClick={() => { configure(false); void send({ action: 'revoke', symbol }); }}>
              {t('announcements.revoke')}
            </button>
          </> : !setup && <button className="td-outline" data-testid="announcement-configure" disabled={!!pending || changed}
            onClick={() => configure(true)}><Settings2 size={15} />{t('announcements.configure')}</button>}
        </div>
      </div>
      <Connections status={status} />
      {setup && <AnnouncementSetup status={status} send={send} busy={!!pending} cancel={() => configure(false)} />}
      {pending === 'enable' && !active && <p role="status">{t('announcements.waiting')}</p>}
    </div>}
    {issue && <div role="alert" className="ta-error" data-testid="announcement-error" data-code={codeFor(issue)}>
      {t(messageFor(issue), t('announcements.error.UNKNOWN'))}
      {!status && <button className="td-link" onClick={() => void reload()}>{t('common.retry')}</button>}
    </div>}
    {status && !compact && !setup && <Path status={status} />}
    {status && (!!status.items.length || active) && <Originals open={open} status={status} />}
  </section>;
}
