import React, { useState } from 'react';
import {
  ArrowLeft, Bell, BookOpenText, ChartNoAxesCombined, ChartPie, Ellipsis,
  FileText, FlaskConical, FolderClosed, History, ListChecks, PanelLeft,
  PanelsTopLeft, Plus, ScanSearch, Search, Settings2, UserRound, Waypoints, X,
} from 'lucide-react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  activeSymbolAtom, addToWatchlistAtom, desktopEnabledAtom, desktopPageAtom,
  removeFromWatchlistAtom, researchContextAtom, selectDesktopSymbolAtom, type DesktopPage,
} from '../../../atoms';
import { commandPaletteOpenAtom } from '../../../atoms/commandPaletteAtoms';
import { AboutView } from '../../about/AboutView';
import { TrailLogo } from '../../brand/TrailIdentity';
import { Dialog } from '../../primitives/Dialog';
import { Sparkline } from './Sparkline';
import { useQuote, type DesktopIndex, type useWatchlist } from './useDesktopData';
import { isValidWatchlistSymbol, normalizeWatchlistSymbol } from '../../stock/watchlistSymbol';

import { useMode } from './DeskMode';
import { archive, examples } from './sampleCases';
import { sampleDetail } from './SampleDesk';
import { isSamplePage } from './SamplePageView';
import { showcase } from '../../../atoms';
import { openTour, pendingReviews, tourSession } from './showcase/session';
import { companies, watchlist as demoWatchlist } from './showcase/marketData';

const routes = [
  ['desk', PanelsTopLeft, 'desk'],
  ['discover', ScanSearch, 'discover'],
  ['archive', FolderClosed, 'archive'],
  ['tasks', ListChecks, 'tasks'],
  ['graph', Waypoints, 'graph'],
  ['thesis', Bell, 'reviews'],
  ['portfolio', ChartPie, 'portfolio'],
  ['methods', BookOpenText, 'methods'],
  ['evaluation', ChartNoAxesCombined, 'evaluationCenter'],
] as const;

const tools = ['today', 'research', 'compare', 'alerts', 'events', 'skills', 'profile', 'settings'] as const;

interface RailProps extends ReturnType<typeof useWatchlist> {
  collapsed: boolean;
  onToggle: () => void;
  index: DesktopIndex;
}

export function DesktopRail({ collapsed, onToggle, watchlist, names, series, index }: RailProps) {
  const { t } = useTranslation();
  const mode = useMode();
  const launch = useSetAtom(openTour);
  const search = useSetAtom(commandPaletteOpenAtom);
  const session = useAtomValue(tourSession);
  const demoRows = showcase && session.values.marketWatch != null ?
    demoWatchlist(session).map(item => examples.find(v => v.name === item.name) ?? {
      ...examples[0], name: item.name, change: (item.change > 0 ? '+' : '−') + Math.abs(item.change).toFixed(2) + '%',
      points: [],
    }) : examples;
  const [page, navigate] = useAtom(desktopPageAtom);
  const sample = mode?.sample && (page === 'desk' || isSamplePage(page));
  const demo = showcase && sample;
  const available = demo && companies.filter(item => !demoRows.some(row => row.name === item.name));
  const show = useSetAtom(sampleDetail);
  const returnToClassic = useSetAtom(desktopEnabledAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const active = useAtomValue(activeSymbolAtom);
  const [dialog, setDialog] = useState<'tools' | 'about' | 'watchlist' | null>(null);
  const close = () => setDialog(null);
  const toggle = t(collapsed ? 'navigation.expandNav' : 'navigation.collapseNav');
  const focus = useAtomValue(researchContextAtom);
  const section = focus?.previousReportId ? 'thesis' : focus?.reportId ? 'archive' : focus?.runId ? 'tasks' : page === 'rollout' ? 'methods' : (page === 'methodTrial' || page === 'replay') ? 'evaluation' : page === 'execution' ? 'tasks' : page === 'compare' ? 'discover' : page;
  const current = (id: DesktopPage) => section === id ? 'page' as const : undefined;
  const lab = <button className="td-icon td-lab-link" title={t('navigation.lab')} aria-label={t('navigation.lab')}
    data-testid="desktop-nav-lab" onClick={() => navigate('lab')} aria-current={current('lab')}>
    <FlaskConical size={15} />
  </button>;

  return <aside className="td-rail" data-testid="desktop-rail" data-collapsed={collapsed}>
    <div className="td-brand">
      {!collapsed && <button onClick={() => setDialog('about')} title={t('navigation.aboutAria')} aria-label={t('navigation.aboutAria')}>
        <TrailLogo /><strong>Trail</strong><b>研迹</b><small>2.0</small>
      </button>}
      <button className="td-icon" data-testid="desktop-rail-toggle" aria-label={toggle} title={toggle}
        aria-expanded={!collapsed} onClick={onToggle}><PanelLeft size={17} /></button>
    </div>
    <div className="td-rail-scroll">
      <nav aria-label={t('navigation.globalNavAria')}>
        <button className="td-route td-new" onClick={() => navigate('entry')} data-testid="desktop-nav-entry"
          title={t('navigation.entry')} aria-label={t('navigation.entry')} aria-current={current('entry')}>
          <Plus size={20} />{!collapsed && <><span>{t('navigation.entry')}</span><kbd>{/Mac/.test(navigator.platform) ? '⌘ N' : 'Ctrl N'}</kbd></>}
        </button>
        {!showcase && <button type="button" className="td-route td-search" onClick={() => search(true)}
          aria-label={t('navigation.search')} title={t('navigation.search')} data-testid="desktop-search">
          <Search size={18} />{!collapsed && <><span>{t('navigation.search')}</span><kbd>{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd></>}
        </button>}
        {routes.map(([id, Icon, key]) => <div className="td-nav-row" key={id}>
          <button className="td-route" data-testid={'desktop-nav-' + id} title={t('navigation.' + key)}
            data-group-active={id === 'evaluation' && section === 'lab' ? 'true' : undefined}
            aria-label={t('navigation.' + key)} onClick={() => {
              if (sample) navigate(id);
              else if (id === 'graph' && !active && index.reports?.[0]) select(index.reports[0].symbol, 'graph');
              else if (id === 'thesis' && !active && watchlist[0]) select(watchlist[0], 'thesis');
              else navigate(id);
            }} aria-current={current(id)}>
            <Icon size={18} />
            {!collapsed && <span>{t('navigation.' + key)}</span>}
            {!collapsed && id === 'thesis' && (sample || !!index.reviews) && <small>{demo ? pendingReviews(session) : sample ? 3 : index.reviews}</small>}
          </button>
          {id === 'evaluation' && !collapsed && lab}
        </div>)}
        {collapsed && lab}
      </nav>
      <section className="td-rail-section">
        <div className="td-row">
          {!collapsed && <h3>{t('navigation.following')}</h3>}
          <button className="td-icon" onClick={() => setDialog('watchlist')} data-testid="desktop-watchlist-add"
            title={t('navigation.watchlistAddSymbol')} aria-label={t('navigation.watchlistAddSymbol')}><Plus size={16} /></button>
        </div>
        {!collapsed && sample && demoRows.map(v => <div key={v.name} className="td-watch-row ds-watch">
          <button onClick={() => showcase ? launch('stock', v.name) : show(v)}><span>{v.name}</span>
            <i data-direction={v.change.startsWith('+')?'up':'down'}>{v.points.length > 1 && <Sparkline closes={v.points}/>}</i>
            <b data-direction={v.change.startsWith('+')?'up':'down'}>{v.change}</b>
          </button>
        </div>)}
        {!collapsed && !sample && watchlist.map(symbol => <WatchRow key={symbol} symbol={symbol} name={names[symbol]} closes={series[symbol]} />)}
        {!collapsed && !sample && !watchlist.length && <small>{t('navigation.watchlistEmpty')}</small>}
      </section>
      {!collapsed && <section className="td-rail-section">
        <button className="td-row" onClick={() => navigate('archive')}>
          <span>{t('navigation.recentResearch')}</span><History size={14} />
        </button>
        {sample && archive.map(v => <button key={v.name} className="td-recent" onClick={() => showcase
          ? launch(v === examples[0] ? 'report' : 'stock', v.name) : show(v)}>
          <FileText size={14}/><span>{v.title}</span>
        </button>)}
        {!sample && index.reports?.slice(0, 3).map(report =>
          <button className="td-recent" key={report.id} onClick={() => select(report.symbol, 'research', report.id)}
            title={report.symbol + ' · ' + report.summary}>
            <FileText size={14} /><span>{names[report.symbol] || report.symbol} · {t('navigation.latestReport')}</span>
          </button>)}
        {!sample && !index.loading && !index.reports?.length && <small>{t(index.reports && !index.incomplete ? 'workspaceStart.reportHint' : 'navigation.loadFailed')}</small>}
      </section>}
    </div>
    <footer className="td-rail-footer">
      <button className="td-route td-classic" onClick={() => returnToClassic(false)}
        data-testid="return-to-classic" aria-label={t('navigation.classic')} title={t('navigation.classic')}>
        <ArrowLeft size={16} />{!collapsed && t('navigation.classic')}
      </button>
      <div className="td-profile">
        {!collapsed && <button data-testid="desktop-profile" aria-current={current('profile')}
          onClick={() => showcase && sample ? setDialog('about') : navigate('profile')} title={t('navigation.profile')}>
          <span><UserRound size={16} /></span>{t('navigation.localProfile')}
        </button>}
        <button className="td-icon" aria-label={t('navigation.globalMore')} title={t('navigation.globalMore')}
          onClick={() => setDialog('tools')} data-testid="desktop-more"><Ellipsis size={17} /></button>
        <button className="td-icon" aria-label={t('navigation.settings')} title={t('navigation.settings')}
          data-testid="desktop-nav-settings" onClick={() => showcase && sample ? launch('roles') : navigate('settings')}><Settings2 size={17} /></button>
      </div>
    </footer>
    <Dialog open={!!dialog} onClose={close} title={t(dialog === 'about' ? 'navigation.aboutTitle'
      : dialog === 'watchlist' ? 'navigation.watchlistAddSymbol' : 'navigation.globalMore')}>
      {dialog === 'tools' && <div className="td-tools">
        {tools.map(id => <button key={id} onClick={() => {
          close();
          if (!demo) return navigate(id);
          if (id === 'profile') return setDialog('about');
          launch(({ today: 'watch', research: 'entry', compare: 'compare', alerts: 'watch',
            events: 'audit', skills: 'learning', settings: 'roles' } as const)[id]);
        }}>{t('navigation.' + id)}</button>)}
      </div>}
      {dialog === 'about' && <AboutView />}
      {dialog === 'watchlist' && (available ? <div className="td-tools">
        {available.length === 0 && <p>模拟证券已全部加入自选。</p>}
        {available.map(item => <button key={item.name} onClick={() => {
          session.values.marketWatch = [...demoRows.map(row => row.name), item.name].join(',');
          close();
        }}>{item.name} · {item.code}</button>)}
      </div> : <WatchForm watchlist={watchlist} onClose={() => { if (sample) mode?.setHidden(true); close(); }} />)}
    </Dialog>
  </aside>;
}

function WatchRow({ symbol, name, closes }: { symbol: string; name?: string; closes?: number[] }) {
  const { t } = useTranslation();
  const { change, direction, stale, quote } = useQuote(symbol);
  const active = useAtomValue(activeSymbolAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const remove = useSetAtom(removeFromWatchlistAtom);
  return <div className="td-watch-row">
    <button title={symbol} data-symbol={symbol} aria-pressed={active === symbol} onClick={() => select(symbol)}>
      <span>{name || symbol}</span>
      {quote && !stale && <i data-direction={direction}><Sparkline closes={closes} /></i>}
      <b data-direction={direction} title={stale ? t('navigation.quoteStale') : undefined}>{stale && '• '}{change}</b>
    </button>
    <button className="td-icon" onClick={() => remove(symbol)}
      aria-label={t('navigation.watchlistRemoveSymbol', { symbol })}><X size={14} /></button>
  </div>;
}

function WatchForm({ watchlist, onClose }: { watchlist: string[]; onClose: () => void }) {
  const { t } = useTranslation();
  const add = useSetAtom(addToWatchlistAtom);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  return <form className="td-add-form" onSubmit={event => {
    event.preventDefault();
    const symbol = normalizeWatchlistSymbol(value);
    if (!isValidWatchlistSymbol(symbol)) return setError(t('navigation.invalidSymbol'));
    if (watchlist.includes(symbol)) return setError(t('navigation.watchlistDuplicate'));
    add(symbol);
    onClose();
  }}>
    <input value={value} placeholder="600519.SH" aria-label={t('navigation.ticker')} autoComplete="off"
      onChange={event => { setValue(event.target.value); setError(''); }} />
    <button className="td-primary">{t('navigation.watchlistAddSymbol')}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
