import React, { useState } from 'react';
import { MessageSquare, Moon, RefreshCw, Sun } from 'lucide-react';
import { useAtom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { useTranslation } from 'react-i18next';
import {
  activeSymbolAtom, agentPanelExpandedAtom, agentPanelVisibleAtom, fetchPortfolioAtom,
  fetchQuoteAtom, isManualAccountId, loadAlertsAtom, navSectionAtom, portfolioCacheAtom,
  selectedAccountIdAtom, watchlistAtom, workspaceRefreshAtom, type NavSection,
} from '../../atoms';
import { loadPulseAtom, pulseCacheAtom } from '../../atoms/pulseAtoms';
import { loadBriefAtom } from '../../atoms/automationAtoms';
import { useFinagentClient } from '../../client';
import { useTheme } from './ThemeProvider';

type RefreshOutcome = 'complete' | 'partial' | 'failed' | 'empty';

const WorkspaceRefresh: React.FC<{ section: NavSection; symbol: string | null }> = ({ section, symbol }) => {
  const { t } = useTranslation();
  const store = useStore();
  const client = useFinagentClient();
  const [refreshing, setRefreshing] = useState(false);
  const [outcome, setOutcome] = useState<RefreshOutcome | null>(null);
  const securityPage = section === 'sessions' || section === 'watchlist';

  const refreshPortfolio = async (): Promise<RefreshOutcome> => {
    await store.set(fetchPortfolioAtom, client);
    const { failure } = store.get(portfolioCacheAtom);
    if (!failure) return 'complete';
    if (failure.kind === 'empty' || failure.kind === 'partial') return failure.kind;
    return 'failed';
  };

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setOutcome(null);
    try {
      if (section === 'alerts') {
        setOutcome(await store.set(loadAlertsAtom, client));
      } else if (section === 'portfolio') {
        setOutcome(await refreshPortfolio());
      } else {
        const symbols = securityPage && symbol ? [symbol] : store.get(watchlistAtom);
        const results: RefreshOutcome[] = await Promise.all(symbols.map(async (item) =>
          await store.set(fetchQuoteAtom, { client, symbol: item }) ? 'complete' as const : 'failed' as const
        ));
        if (section === 'today') {
          results.push(await refreshPortfolio());
          // Pulse uses the freshly read quotes and portfolio as its input.
          const [snapshot, briefReady] = await Promise.all([store.set(loadPulseAtom, client), store.set(loadBriefAtom, client)]);
          const pulse = store.get(pulseCacheAtom);
          const pulseOutcome = pulse.isDemo || pulse.error ? 'failed' : snapshot.failures.length ? 'partial' : 'complete';
          results.push(pulseOutcome, briefReady ? 'complete' : 'failed');
        }
        const allUpdated = results.every(result => result === 'complete' || result === 'empty');
        const someUpdated = results.some(result => result !== 'failed');
        setOutcome(allUpdated ? 'complete' : someUpdated ? 'partial' : 'failed');
      }
      if (store.get(navSectionAtom) === section && (!securityPage || store.get(activeSymbolAtom) === symbol)) {
        store.set(workspaceRefreshAtom, (revision) => revision + 1);
      }
    } catch {
      setOutcome('failed');
    } finally {
      setRefreshing(false);
    }
  };

  const labels = {
    complete: securityPage ? 'navigation.quoteRefreshed' : 'navigation.refreshComplete',
    partial: 'navigation.refreshPartial',
    failed: securityPage ? 'navigation.quoteRefreshFailed' : 'navigation.refreshFailed',
    empty: 'navigation.portfolioEmpty',
  };

  return <div className="flex min-w-0 items-center justify-end gap-1.5">
    <span role="status" aria-atomic="true" className="min-w-0 text-right text-[11px] leading-tight text-foreground/70">
      {refreshing ? t('navigation.refreshing') : outcome ? t(labels[outcome]) : ''}
    </span>
    <button type="button" data-testid="workspace-refresh" disabled={refreshing} onClick={() => void refresh()}
      aria-label={t('navigation.refreshData')} title={t('navigation.refreshData')} className="trail-toolbar-icon shrink-0">
      <RefreshCw className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
    </button>
  </div>;
};

export const WorkspaceTopbar: React.FC<{ focusAssistant?: boolean }> = ({ focusAssistant = false }) => {
  const { t } = useTranslation();
  const section = useAtomValue(navSectionAtom);
  const symbol = useAtomValue(activeSymbolAtom);
  const account = useAtomValue(selectedAccountIdAtom);
  const watchlist = useAtomValue(watchlistAtom);
  const { setMode } = useTheme();
  const setExpanded = useSetAtom(agentPanelExpandedAtom);
  const [panelVisible, setPanelVisible] = useAtom(agentPanelVisibleAtom);
  const securityPage = section === 'sessions' || section === 'watchlist';
  const requiresFocus = focusAssistant || window.innerWidth < 900;
  const canRefresh = section === 'today' || section === 'alerts' || (section === 'portfolio' && !isManualAccountId(account))
    || (securityPage && (symbol !== null || watchlist.length > 0));
  const refreshScope = securityPage ? symbol : section === 'portfolio' ? account : '';

  return (
    <header className="trail-workspace-topbar flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-6">
      <div className="trail-workspace-topbar-title min-w-0 truncate">{t(securityPage ? 'navigation.workbenchTitle' : `navigation.${section}`)}</div>
      <div className="flex min-w-0 items-center gap-2 text-foreground/48">
        {canRefresh && <WorkspaceRefresh key={`${section}-${refreshScope}`} section={section} symbol={symbol} />}
        <button type="button" data-testid="workspace-theme-toggle" onClick={() => setMode(document.documentElement.classList.contains('dark') ? 'light' : 'dark')} aria-label={t('navigation.toggleTheme')} title={t('navigation.toggleTheme')} className="trail-toolbar-icon shrink-0">
          <Moon className="trail-theme-moon h-4 w-4" aria-hidden="true" /><Sun className="trail-theme-sun h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" data-testid="workspace-agent-toggle" onClick={() => { setExpanded(requiresFocus); setPanelVisible(requiresFocus || !panelVisible); }} aria-pressed={panelVisible && !requiresFocus} className="trail-workspace-status trail-toolbar-agent shrink-0"><MessageSquare size={15} />{t(panelVisible && !requiresFocus ? 'navigation.hideAssistant' : 'navigation.openAssistant')}</button>
      </div>
    </header>
  );
};
