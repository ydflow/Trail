import React, { useEffect, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { FileText, Mic, MicOff, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isMainlandStockSymbol, type TushareStock } from '@finagent/core';
import { mainlandDirectoryRevisionAtom } from '../../../atoms/quoteAtoms';
import { useFinagentClient } from '../../../client';
import { addStockCommands, matchingFullName, normalizeListing } from '../../command/stockCommands';
import { Dialog } from '../../primitives/Dialog';
import { TushareError } from '../../workspace/TushareData';

export { normalizeListing };

export function searchListings(query: string, watchlist: string[], names: Record<string, string>, stocks: TushareStock[], mainlandOnly = false): TushareStock[] {
  // Other markets are left out first, so they cannot use up the 20 places of the result.
  const allowed = (symbol: string) => !mainlandOnly || isMainlandStockSymbol(symbol);
  const directory = new Map<string, TushareStock>(watchlist.filter(allowed).map(symbol => [symbol, { symbol, name: names[symbol] || symbol }]));
  for (const stock of stocks) if (allowed(stock.symbol)) directory.set(stock.symbol, stock);
  const needle = normalizeListing(query);
  if (!needle) return [...directory.values()].slice(0, 20);
  const exact = directory.get(needle);
  if (exact) return [exact];
  if (/^(?:\d{6}\.(?:SH|SZ)|[A-Z0-9]{1,6}\.(?:US|HK|SG|HAS))$/.test(needle)) {
    return allowed(needle) ? [{ symbol: needle, name: needle }] : [];
  }
  return addStockCommands([], directory, needle, '').flatMap(item => item.stock ? [item.stock] : []);
}

export function ListingPicker({ names, watchlist, onPick, close, mainlandOnly, initialQuery = '' }: {
  mainlandOnly?: boolean;
  initialQuery?: string;
  names: Record<string, string>; watchlist: string[]; onPick: (stock: TushareStock) => void; close: () => void;
}) {
  const { t } = useTranslation();
  const { tushare } = useFinagentClient();
  const refreshNames = useSetAtom(mainlandDirectoryRevisionAtom);
  const [query, setQuery] = useState(initialQuery);
  const [request, load] = useState({ refresh: false });
  const [directory, setDirectory] = useState({
    stocks: [] as TushareStock[], enabled: false, busy: !!tushare, error: '',
  });
  const { stocks, enabled, busy, error } = directory;
  useEffect(() => {
    if (!tushare) return;
    let disposed = false;
    // Only the explicit update button requests a download. Search terms stay local.
    setDirectory(prev => ({ ...prev, busy: true, error: '' }));
    void Promise.all([tushare.status().catch(() => null), tushare.stocks(request.refresh).catch(() => null)])
      .then(([status, result]) => {
        if (disposed) return;
        setDirectory(prev => ({
          stocks: result?.ok ? result.data.items : prev.stocks,
          enabled: !!(status?.ok && status.data.enabled),
          busy: false,
          error: !status?.ok ? 'TUSHARE_STORAGE' : result?.ok ? '' : result?.error.code || 'NETWORK_ERROR',
        }));
        if (request.refresh && result?.ok) refreshNames(value => value + 1);
      });
    return () => { disposed = true; };
  }, [tushare, request, refreshNames]);
  const matches = searchListings(query, watchlist, names, stocks, mainlandOnly);
  const list = useRef<HTMLDivElement>(null);
  function move(index: number) {
    const items = list.current?.querySelectorAll('button');
    if (items?.length) items[(index + items.length) % items.length].focus();
  }
  return <Dialog open onClose={close} title={t('entry.pickTitle')}>
    <label className="td-entry-search">
      <Search size={17} />
      <input type="search" data-testid="entry-search" autoComplete="off"
        placeholder={t('entry.search')} aria-label={t('entry.search')} value={query}
        onChange={event => setQuery(event.target.value)} onKeyDown={event => {
          // Enter that confirms a candidate word of an input method: some browsers only give keyCode 229.
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            move(event.key === 'ArrowDown' ? 0 : -1);
          }
          // A partial result may still have namesakes in the local directory.
          if (event.key === 'Enter' && matches.length === 1 && !busy) onPick(matches[0]);
        }} />
    </label>
    <p className="td-entry-help" role="status">
      {t(busy ? (request.refresh ? 'settings.tushare.refreshing' : 'navigation.pending') : query && !matches.length ? 'entry.notFound'
        : query && matches.length > 1 ? 'entry.chooseCode' : stocks.length ? 'entry.localScope' : 'entry.watchScope')}
    </p>
    {(enabled || error || stocks.length > 0) && <div className="td-row td-entry-help" data-testid="entry-directory">
      <span>Tushare Pro · {t('settings.tushare.catalogInfo', { count: stocks.length })}</span>
      {(enabled || error) && <button type="button" className="td-link" data-testid="entry-directory-refresh"
        disabled={busy} onClick={() => load({ refresh: enabled })}>
        {t(error && (!enabled || request.refresh) ? 'common.retry' : 'settings.tushare.refresh')}
      </button>}
    </div>}
    {error && <TushareError code={error} testId="entry-directory-error" />}
    <div ref={list} className="td-entry-matches">
      {matches.map((stock, index) => <button key={stock.symbol} type="button"
        data-testid={'entry-pick-' + stock.symbol} onClick={() => onPick(stock)} onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            move(index + (event.key === 'ArrowDown' ? 1 : -1));
          }
        }}>
        <div title={stock.fullName}>
          <b>{stock.name === stock.symbol ? t('entry.byCode') : stock.name}</b>
          <small className="block text-text-muted empty:hidden">{matchingFullName(stock, query)}</small>
        </div>
        <span>{stock.symbol}</span>
      </button>)}
    </div>
  </Dialog>;
}

// The picker grants access to one file. No path, raw bytes or file handle
// leaves this component. The user reviews the decoded text before attaching it.
export async function readQuestionFile(file: File, room: number) {
  if (!/\.(txt|md)$/i.test(file.name)) throw new Error('entry.fileType');
  if (file.size > 4000) throw new Error('entry.fileSize');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).trim();
  } catch {
    throw new Error('entry.fileRead');
  }
  if (!text || /[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/.test(text)) throw new Error('entry.fileRead');
  if (text.length > room) throw new Error('entry.fileSize');
  return text;
}

export function AttachmentPicker({ room, attach, close, filings }: {
  room: number; attach: (text: string) => void; close: () => void; filings?: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  async function read(file?: File) {
    setText('');
    setError('');
    if (!file) return;
    setReading(true);
    try { setText(await readQuestionFile(file, room)); }
    catch (e) { setError(e instanceof Error ? e.message : 'entry.fileRead'); }
    finally { setReading(false); }
  }
  return <Dialog open title={t('entry.attach')} onClose={close}>
    {filings && <button className="tf-launch" data-testid="entry-filings" type="button" onClick={filings}>
      <FileText size={19} /><span><strong>{t('filings.library')}</strong><small>{t('filings.launch')}</small></span>
    </button>}
    <p className="td-entry-help">{t('entry.fileConsent')}</p>
    <input data-testid="entry-file" aria-label={t('entry.attach')} type="file" accept=".txt,.md"
      className="td-question-file" disabled={reading} onChange={e => void read(e.target.files?.[0])} />
    {error && <p className="td-entry-help" role="alert">{t(error)}</p>}
    {text && <div className="td-attached-text">{text}</div>}
    <div className="td-row">
      <button type="button" className="td-outline" onClick={close}>{t('common.cancel')}</button>
      <button type="button" className="td-primary" data-testid="entry-attach-apply"
        disabled={!text || reading} onClick={() => attach(text)}>{t('entry.addText')}</button>
    </div>
  </Dialog>;
}

// Chromium's Web Speech surface is not usable in Electron. The desktop
// bridge has no remote fallback and performs a second, native consent check.
export function VoiceInput({ append, disabled, focus }: {
  append: (text: string) => void; disabled: boolean; focus: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { dictation } = useFinagentClient();
  const [state, setState] = useState('');
  const active = useRef<symbol | null>(null);
  const latestAppend = useRef(append);
  latestAppend.current = append;
  const listening = state === 'listening';

  function cancel() {
    if (!active.current) return;
    active.current = null;
    void dictation?.cancel().catch(() => {});
  }

  useEffect(() => {
    if (disabled) { cancel(); setState(''); }
    return cancel;
  }, [disabled, dictation]);

  function decline() {
    cancel();
    setState('voiceDenied');
    focus();
  }

  async function start() {
    if (!dictation || disabled || active.current) return;
    const lang = i18n.language === 'zh-CN' ? 'zh-CN' : 'en-US';
    const request = Symbol();
    active.current = request;
    setState('listening');
    try {
      const result = await dictation.start(lang);
      if (active.current !== request) return;
      if (result.status === 'ok') {
        setState('');
        latestAppend.current(result.text);
      } else {
        setState(result.status === 'denied' ? 'voiceDenied'
          : result.status === 'empty' ? 'voiceRetry' : 'voiceUnavailable');
        focus();
      }
    } catch {
      if (active.current === request) { setState('voiceUnavailable'); focus(); }
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  const label = t(listening ? 'entry.stop' : 'entry.mic');
  return <>
    <button type="button" className="td-icon" disabled={disabled} data-testid="entry-mic"
      title={label} aria-label={label} onClick={() => {
        if (listening) decline();
        else if (dictation) setState('confirm');
        else { setState('voiceUnavailable'); focus(); }
      }}>
      {listening ? <MicOff size={20} /> : <Mic size={20} />}
    </button>
    {state && state !== 'confirm' && <span className="td-voice-message" data-testid="entry-voice-status" role="status">
      {t('entry.' + state)}
    </span>}
    {state === 'confirm' && <Dialog open title={t('entry.mic')} onClose={decline}>
      <p className="td-entry-help">{t('entry.voiceConsent')}</p>
      <div className="td-row">
        <button type="button" data-testid="entry-mic-cancel" className="td-outline" onClick={decline}>{t('common.cancel')}</button>
        <button type="button" data-testid="entry-mic-check" className="td-primary" onClick={() => void start()}>{t('entry.start')}</button>
      </div>
    </Dialog>}
  </>;
}
