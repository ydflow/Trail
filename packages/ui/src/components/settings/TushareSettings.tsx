import React, { useEffect, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { Database, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ApiResult, Quote, TushareStatus, TushareStocks } from '@finagent/core';
import { openStockSearchAtom } from '../../atoms/commandPaletteAtoms';
import { mainlandDirectoryRevisionAtom, resetMainlandQuotesAtom } from '../../atoms/quoteAtoms';
import { useFinagentClient, type FinagentClient } from '../../client';
import { Button } from '../primitives/Button';
import { Input } from '../primitives/Input';
import { Switch } from '../ui/switch';

type Channel = NonNullable<FinagentClient['tushare']>;
type Action = 'load' | 'settings' | 'test' | 'activate' | 'refresh';
type Notice = 'saved' | 'removed' | 'updated' | Quote;

export function TushareSettings({ channel }: { channel: Channel }) {
  const { t, i18n } = useTranslation();
  const client = useFinagentClient();
  const resetQuotes = useSetAtom(resetMainlandQuotesAtom);
  const refreshNames = useSetAtom(mainlandDirectoryRevisionAtom);
  const openPalette = useSetAtom(openStockSearchAtom);
  const token = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<TushareStatus | null>(null);
  const [catalog, setCatalog] = useState<TushareStocks | null>(null);
  const [revision, reload] = useState(0);
  const [busy, setBusy] = useState<Action | null>('load');
  const [error, setError] = useState('');
  const [editingToken, setEditingToken] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setBusy('load');
    setError('');
    setNotice(null);
    void Promise.all([channel.status().catch(() => null), channel.stocks(false).catch(() => null)])
      .then(([state, stocks]) => {
        if (cancelled) return;
        setStatus(state?.ok ? state.data : null);
        setCatalog(stocks?.ok ? stocks.data : null);
        if (!state?.ok) setError('TUSHARE_STORAGE');
        setBusy(null);
      });
    return () => { cancelled = true; };
  }, [channel, revision]);

  function applyStatus(next: TushareStatus | null) {
    if (next?.enabled !== status?.enabled) resetQuotes(next ? client : null);
    setStatus(next);
  }

  async function run<T>(action: Action, request: () => Promise<ApiResult<T>>, apply: (data: T) => void) {
    if (busy || (action === 'activate' ? !status?.configured || status.enabled
      : action !== 'settings' && !status?.enabled)) return;
    setBusy(action);
    setNotice(null);
    setError('');
    setConfirmRemove(false);
    const result = await request().catch(() => null);
    if (result?.ok) {
      apply(result.data);
    } else {
      // A failed token write may already have revoked consent. Only trust the persisted status.
      const state = await channel.status().catch(() => null);
      applyStatus(state?.ok ? state.data : null);
      const code = result?.error.code || (action === 'settings' ? 'TUSHARE_STORAGE' : 'NETWORK_ERROR');
      setError(action === 'settings' && code === 'INVALID_INPUT' ? 'invalidToken'
        : /^[A-Z][A-Z0-9_]{1,48}$/.test(code) ? code : 'failed');
    }
    setBusy(null);
  }

  function saveToken(remove: boolean) {
    const value = remove ? null : token.current?.value.trim() || '';
    if (token.current) token.current.value = '';
    setEditingToken(false);
    if (value === '') {
      setNotice(null);
      setError('required');
      token.current?.focus();
      return;
    }
    void run('settings', () => channel.setToken(value), state => {
      applyStatus(state);
      setNotice(remove ? 'removed' : 'saved');
    });
  }

  function testConnection() {
    if (editingToken || !status?.configured) return;
    if (status.enabled) {
      void run('test', () => channel.test(), setNotice);
    } else {
      void run('activate', () => channel.testAndEnable(), ({ status, quote }) => {
        applyStatus(status);
        setNotice(quote);
      });
    }
  }

  const locked = !!busy || confirmRemove;
  const canActivate = status?.configured && !status.enabled;
  const canQuery = !locked && status?.configured && status.enabled;
  const errorKey = error || (!catalog && !busy ? 'catalogError' : '');
  const shortcut = /Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl+K';

  return <section className="space-y-3 rounded-xl border border-border bg-surface p-5 text-[13px] shadow-sm"
    tabIndex={-1} data-connection-provider="tushare" data-testid="tushare-settings" aria-busy={!!busy}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="inline-flex items-center gap-2 text-[15px] font-semibold text-foreground">
        <Database className="text-accent" size={18} aria-hidden="true" />
        {t('settings.tushare.title')}
      </h2>
      <div className="flex items-center gap-2 text-xs text-text-muted">
        {status && t(status.enabled ? 'common.enabled' : 'common.disabled')}
        <Switch data-testid="tushare-settings-toggle" aria-label={t('settings.tushare.title')}
          disabled={locked || !status?.configured || (editingToken && !status.enabled)} checked={status?.enabled ?? false}
          onCheckedChange={enabled => void run('settings', () => channel.setEnabled(enabled), applyStatus)} />
      </div>
    </div>
    <p className="leading-relaxed text-text-muted">{t('settings.tushare.scope')}</p>
    {status && <>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-[1_1_15rem]">
          <Input label={t('settings.tushare.token')} type="password" ref={token} autoComplete="off"
            spellCheck={false} data-testid="tushare-token" disabled={locked}
            placeholder={status.configured ? t('settings.tushare.configured') : undefined}
            onChange={event => { setEditingToken(!!event.currentTarget.value); setNotice(null); setError(''); }}
            onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) saveToken(false); }} />
        </div>
        <Button data-testid="tushare-save" disabled={locked} onClick={() => saveToken(false)}>
          {t(status.configured ? 'settings.tushare.replace' : 'common.save')}
        </Button>
        {status.configured && <Button variant="outline" disabled={locked} data-testid="tushare-remove"
          onClick={() => setConfirmRemove(true)}>{t('settings.tushare.remove')}</Button>}
      </div>
      {confirmRemove ? <div className="flex flex-wrap items-center gap-2">
        <span>{t('settings.tushare.removeConfirm')}</span>
        <Button size="sm" variant="outline" onClick={() => setConfirmRemove(false)}>{t('common.cancel')}</Button>
        <Button size="sm" variant="destructive" data-testid="tushare-remove-confirm"
          onClick={() => saveToken(true)}>{t('settings.tushare.remove')}</Button>
      </div> : notice === 'saved'
        ? <p role="status" className="text-xs text-accent">{t('settings.tushare.saved')}</p>
        : <p className="text-xs text-text-muted">{t('settings.tushare.tokenHint')}</p>}
      {status.configured && <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={canActivate ? 'default' : 'outline'} data-testid="tushare-test"
          disabled={locked || editingToken} onClick={testConnection}>
          {t(busy === 'test' || busy === 'activate' ? 'settings.tushare.testing'
            : canActivate ? 'settings.tushare.testAndEnable' : 'settings.tushare.test')}
        </Button>
        <span className="text-xs text-text-muted">{t(editingToken ? 'settings.tushare.saveFirst'
          : canActivate ? 'settings.tushare.activationHint' : 'settings.tushare.testHint')}</span>
      </div>}
    </>}
    <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3" data-testid="tushare-catalog">
      <div className="flex-1 basis-48 space-y-1">
        <h3 className="font-medium">{t('settings.tushare.catalog')}</h3>
        {catalog && <p className="text-xs text-text-muted">
          {catalog.items.length ? t('settings.tushare.catalogInfo', { count: catalog.items.length }) : t('settings.tushare.empty')}
          {catalog.updatedAt != null && <> · {t('settings.tushare.lastUpdated', {
            time: new Date(catalog.updatedAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' }),
          })}</>}
        </p>}
      </div>
      {!!catalog?.items.length && <Button size="sm" variant="link" data-testid="tushare-search"
        onClick={() => openPalette()}>
        <Search size={14} aria-hidden="true" />{t('settings.tushare.search')}<kbd>{shortcut}</kbd>
      </Button>}
      <Button size="sm" variant="outline" data-testid="tushare-catalog-refresh" disabled={!canQuery}
        onClick={() => void run('refresh', () => channel.stocks(true), stocks => {
          setCatalog(stocks);
          refreshNames(value => value + 1);
          setNotice('updated');
        })}>
        {t(busy === 'refresh' ? 'settings.tushare.refreshing' : 'settings.tushare.refresh')}
      </Button>
    </div>
    {notice && notice !== 'saved' && <p role="status" className="text-xs text-accent">
      {typeof notice === 'string' ? t('settings.tushare.' + notice) : t('settings.tushare.tested', {
        symbol: notice.symbol,
        price: notice.lastPrice.toFixed(2),
        date: new Date(notice.timestamp * 1000).toLocaleDateString(i18n.language, { timeZone: 'Asia/Shanghai' }),
      })}
    </p>}
    {errorKey && <div data-testid="tushare-settings-error" role="alert" className="text-xs text-destructive">
      {['required', 'invalidToken', 'catalogError'].includes(errorKey) ? t('settings.tushare.' + errorKey)
        : t('security.tushare.' + errorKey, { defaultValue: t('security.tushare.failed') })}
      {(!status || !catalog) && <Button size="sm" variant="link" disabled={locked}
        onClick={() => reload(value => value + 1)}>{t('common.retry')}</Button>}
    </div>}
  </section>;
}
