import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight, Bot, ChartCandlestick, ChevronDown, ChevronRight, CircleAlert, CircleCheck,
  Cpu, Database, Landmark, Layers3, LockKeyhole, Monitor, Puzzle, RefreshCw, ShieldCheck, UserRound,
} from 'lucide-react';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import type { AboutInfo } from '../../client';
import { useFinagentClient } from '../../client';
import { activeSymbolAtom, navSectionAtom, settingsTabAtom } from '../../atoms';
import type { FinancialProviderStatus } from '@finagent/core';
import { loadConnections, loadHealthCheck, type ConnectionEntry, type HealthCheckReport } from '../../client/connections';
import { Button } from '../primitives/Button';

type LoadState = 'loading' | 'ready';

const CONNECTION_STATUS_KEY: Record<FinancialProviderStatus, string> = {
  'not-installed': 'connections.statusNotInstalled',
  'not-connected': 'connections.statusNotConnected',
  connecting: 'connections.statusConnecting',
  connected: 'common.connected',
  'permission-limited': 'connections.statusPermissionLimited',
  expired: 'connections.statusExpired',
  error: 'common.error',
};

const CheckStatus: React.FC<{ ok: boolean | null }> = ({ ok }) => {
  if (ok === true) return <CircleCheck className="h-4 w-4 text-positive" aria-hidden="true" />;
  if (ok === false) return <CircleAlert className="h-4 w-4 text-negative" aria-hidden="true" />;
  return <span className="h-2 w-2 rounded-full bg-foreground/25" aria-hidden="true" />;
import type { TushareStatus } from '@finagent/core';
import { useFinagentClient, type AboutInfo } from '../../client';
import { navSectionAtom, settingsProviderAtom, settingsTabAtom, type SettingsTab } from '../../atoms';
import { subscribeConnections, type ConnectionEntry, type HealthCheckReport } from '../../client/connections';
import './profile.css';

type Snapshot = {
  services?: ConnectionEntry[] | null;
  health?: HealthCheckReport | null;
  about?: AboutInfo | null;
  tushare?: TushareStatus | null;
};

function useWorkspaceStatus() {
  const client = useFinagentClient();
  const [data, setData] = useState<Snapshot>({});
  const [request, setRequest] = useState(0);
  const [loading, setLoading] = useState(true);
  const [updated, setUpdated] = useState<Date>();
  const [failed, setFailed] = useState<Set<keyof Snapshot>>(new Set());

  useEffect(() => {
    let live = true;
    let pushed = false;
    const stop = subscribeConnections(client, services => {
      if (!live) return;
      pushed = true;
      setData(prev => ({ ...prev, services }));
      setFailed(prev => { const next = new Set(prev); next.delete('services'); return next; });
    });
    // A slow provider must not delay the local identity or clear the previous results on refresh.
    async function read<K extends keyof Snapshot>(key: K, load: () => Promise<Snapshot[K]>) {
      const value = await load().catch(() => null);
      if (!live || (key === 'services' && pushed)) return;
      setData(prev => ({ ...prev, [key]: value ?? prev[key] ?? null }));
      setFailed(prev => {
        const next = new Set(prev);
        if (value == null) next.add(key);
        else next.delete(key);
        return next;
      });
    }
    void Promise.all([
      read('services', async () => {
        if (!client.connections?.list) return [];
        const res = await client.connections.list();
        return res.ok ? res.data : null;
      }),
      read('health', async () => {
        const res = await client.health?.check();
        return res?.ok ? res.data : null;
      }),
      read('about', async () => {
        const res = await client.about?.get();
        return res?.ok ? res.data : null;
      }),
      client.tushare && read('tushare', async () => {
        const res = await client.tushare!.status();
        return res.ok ? res.data : null;
      }),
    ]).then(() => { if (live) { setUpdated(new Date()); setLoading(false); } });
    return () => { live = false; stop(); };
  }, [client, request]);

  return { ...data, failed, loading, updated, refresh: () => {
    setLoading(true);
    setRequest(value => value + 1);
  } };
}

const checks = [
  ['ai', 'healthAi', Bot, 'llm'],
  ['marketData', 'healthMarketData', ChartCandlestick, 'connections'],
  ['skills', 'healthSkills', Puzzle, 'skills'],
  ['agentRuntime', 'healthRuntime', Cpu, 'diagnostics'],
] as const;

function WorkspaceArt() {
  return <div className="ps-art" aria-hidden="true">
    <svg viewBox="0 0 420 160" preserveAspectRatio="none" fill="none">
      {Array.from({ length: 18 }, (_, i) =>
        <path key={i} d={`M0 ${149 + i * 1.9} C135 ${155 - i * 1.6}, 136 ${18 + i * 6}, 244 ${73 + i * 3} S374 ${60 - i * 5.5}, 444 ${15 + i * 3.5}`}
          stroke="currentColor" opacity={.27 - i * .009} strokeWidth=".85"/>)}
    </svg>
    <span><ShieldCheck size={49} strokeWidth={1.35}/></span>
  </div>;
}

const clean = (text?: string | null) => text && !/^(null|undefined)$/i.test(text.trim()) ? text.trim() : '';

          <section className="trail-page-section">
            <div className="trail-section-heading">
              <div><div className="trail-eyebrow">{t('profile.connectionsEyebrow')}</div><h2>{t('profile.connectionsTitle')}</h2></div>
              <Button variant="ghost" size="sm" onClick={openConnections}><Settings2 className="mr-1.5 h-3.5 w-3.5" />{t('profile.manage')}</Button>
            </div>
            {loadState === 'loading' ? (
              <div className="trail-skeleton-line" />
            ) : connections.length === 0 ? (
              <div className="trail-empty-state">{t('profile.noConnections')}</div>
            ) : (
              <div className="trail-profile-list">
                {connections.map((entry) => (
                  <div key={entry.providerId} className="trail-profile-list-row">
                    <div className="min-w-0"><strong>{entry.name}</strong><span>{entry.accountLabel ?? t(`connections.kind${entry.kind === 'broker-account' ? 'BrokerAccount' : 'FinancialData'}`)}</span></div>
                    <div className="flex items-center gap-2"><CheckStatus ok={entry.status === 'connected'} /><span>{t(CONNECTION_STATUS_KEY[entry.status])}</span></div>
                  </div>
                ))}
              </div>
            )}
          </section>
export function ProfileSecurityView({ toolbar }: { toolbar?: HTMLDivElement | null }) {
  const { t, i18n } = useTranslation();
  const navigate = useSetAtom(navSectionAtom);
  const tab = useSetAtom(settingsTabAtom);
  const provider = useSetAtom(settingsProviderAtom);
  const { services, about, health, tushare, failed, updated, loading, refresh } = useWorkspaceStatus();
  function settings(id: SettingsTab, target: string | null = null) {
    provider(target);
    tab(id);
    navigate('settings');
  }
  const time = updated?.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const tools = <div className="ps-tools">
    <span role="status">{loading ? t('navigation.refreshing') : failed.size
      ? t('profile.partial') : t('profile.checked', { time })}</span>
    <button className="ps-refresh" type="button" data-testid="profile-refresh" onClick={refresh} disabled={loading}>
      <RefreshCw size={15} />{t('common.refresh')}
    </button>
  </div>;
  const rows = (services ?? []).map(entry => {
    const broker = entry.kind === 'broker-account';
    const disabled = entry.enabled === false;
    const tone = disabled ? 'neutral' : entry.status === 'connected' ? 'good'
      : ['not-connected', 'not-installed'].includes(entry.status) ? 'neutral' : 'warn';
    const kind = t(broker ? 'connections.kindBrokerAccount' : 'connections.kindFinancialData');
    return {
      id: entry.providerId, name: clean(entry.name) || entry.providerId,
      detail: clean(entry.accountLabel) || clean(entry.health?.account) || kind,
      Icon: broker ? Landmark : entry.providerId === 'longbridge' ? ChartCandlestick : Layers3,
      tone, status: disabled ? t('common.disabled') : t('connections.states.' + entry.status),
    };
  });
  if (tushare !== undefined && !rows.some(row => row.id === 'tushare')) rows.unshift({
    id: 'tushare', name: 'Tushare Pro', Icon: Database, detail: t('profile.mainland'),
    tone: tushare?.enabled ? 'good' : 'neutral',
    status: !tushare ? t('profile.unknown') : !tushare.configured ? t('profile.notSet')
      : t(tushare.enabled ? 'common.enabled' : 'common.disabled'),
  });
  const serviceFailed = failed.has('services') || failed.has('tushare');
  return <section className="ps-view" data-testid="profile-view" aria-label={t('profile.title')}>
    {toolbar ? createPortal(tools, toolbar) : toolbar === undefined && <div className="ps-classic-tools">{tools}</div>}
    <div className="ps-wrap">
      <section className="ps-identity">
        <WorkspaceArt/>
        <div className="ps-avatar"><UserRound size={29} strokeWidth={1.65}/></div>
        <div className="ps-details">
          <h2>{t('profile.localWorkspace')}</h2>
          <p>{t('profile.localWorkspaceDescription')}</p>
          <details>
            <summary><Monitor size={14}/>{t('profile.device')}<ChevronDown size={14}/></summary>
            <dl>
              {([['application', 'Trail'], ['version', about?.version], ['channel', about?.channel], ['build', about?.build]] as const)
                .map(([label, value]) => <div key={label}><dt>{t('profile.' + label)}</dt><dd>{clean(value) || '—'}</dd></div>)}
            </dl>
            {failed.has('about') && <small>{t('profile.aboutFailed')}</small>}
          </details>
        </div>
      </section>
      <div className="ps-columns">
        <section className="ps-card">
          <header><h3>{t('profile.connectionsTitle')}</h3>
            <button type="button" className="ps-link" onClick={() => settings('connections')}>
              {t('profile.manage')}<ArrowUpRight size={15}/>
            </button>
          </header>
          {serviceFailed && <p className="ps-warning" role="status">{t('profile.servicesFailed')}</p>}
          {services === undefined && !rows.length && <div className="ps-skeleton" aria-label={t('navigation.pending')}/>}
          {services && !rows.length && <div className="ps-empty">{t('profile.noConnections')}</div>}
          {rows.map(({ id, name, detail, Icon, tone, status }) =>
            <button key={id} type="button" className="ps-line" onClick={() => settings('connections', id)}
              title={t('profile.openConnections')} data-testid={'profile-service-' + id}>
              <span className="ps-logo" data-source={id}><Icon size={18}/></span>
              <span className="ps-copy"><strong>{name}</strong><small>{detail}</small></span>
              <span className="ps-state" data-tone={tone}><i/>{status}</span>
              <ChevronRight className="ps-arrow" size={15}/>
            </button>)}
        </section>
        <section className="ps-card ps-runtime">
          <header><h3>{t('profile.securityTitle')}</h3>
            <button type="button" className="ps-link" onClick={() => settings('diagnostics')}>
              {t('profile.diagnostics')}<ArrowUpRight size={15}/>
            </button>
          </header>
          {failed.has('health') && <p className="ps-warning" role="status">{t('profile.healthFailed')}</p>}
          {health === undefined ? <div className="ps-skeleton" aria-label={t('navigation.pending')}/> :
            checks.map(([id, label, Icon, target]) => {
              const ok = health?.[id]?.ok;
              return <button type="button" key={id} className="ps-line" data-testid={'profile-health-' + id}
                title={t('profile.goTo', { label: t('settings.tabs.' + target) })} onClick={() => settings(target)}>
                <span className="ps-logo"><Icon size={18}/></span>
                <span className="ps-copy"><strong>{t('profile.' + label)}</strong>
                  {ok === false && <small>{t('profile.goTo', { label: t('settings.tabs.' + target) })}</small>}</span>
                <span className="ps-state" data-tone={ok == null ? 'neutral' : ok ? 'good' : 'warn'}>
                  {ok == null ? '—' : ok ? <><CircleCheck size={15}/>{t('profile.ready')}</> :
                    <><CircleAlert size={15}/>{t('profile.needsAttention')}</>}
                </span>
                <ChevronRight className="ps-arrow" size={15}/>
              </button>;
            })}
        </section>
      </div>
      <div className="ps-privacy">
        <LockKeyhole size={16}/><span>{t('profile.securityHint')}</span>
        <button type="button" className="ps-link" onClick={() => settings('llm')}>{t('profile.models')}<ArrowUpRight size={15}/></button>
      </div>
    </div>
  </section>;
}
