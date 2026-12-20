import React, { useEffect, useState } from 'react';
import { ChevronRight, History, PanelRightOpen, RefreshCw } from 'lucide-react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { isMainlandStockSymbol } from '@finagent/core';
import {
  activeSymbolAtom, agentPanelVisibleAtom, desktopPageAtom, deskPreview, disclaimersAcceptedAtom, detachResearchAtom, liveTraceAtom, researchContextAtom,
  fetchQuoteAtom, openAssistantAtom, showcase, watchlistAtom, watchlistLatestTimestampAtom, workspaceRefreshAtom,
} from '../../../atoms';
import { commandPaletteOpenAtom } from '../../../atoms/commandPaletteAtoms';
import { useFinagentClient } from '../../../client';
import { researchReportAtom, researchRunsAtom } from '../../../atoms/researchAtoms';
import { EvidencePanel } from '../../research/ResearchDocument';
import { FilingPanel } from '../../filings/FilingReferences';
import { Announcements } from '../../filings/Announcements';
import { FilingViewer } from '../../filings/FilingViewer';
import { ThesisPanel } from '../../thesis/ThesisPanel';
import { Dialog } from '../../primitives/Dialog';
import { WelcomeStep } from '../../onboarding/WelcomeStep';
import { AgentPanel } from '../../agent/AgentPanel';
import { ErrorBoundary } from '../../primitives/ErrorBoundary';
import { FinanceWorkspace } from '../../workspace/FinanceWorkspace';
import { DesktopThemeToggle } from './DesktopThemeToggle';
import { ProfileSecurityView } from '../../profile/ProfileSecurityView';
import { SettingsGuide } from '../../settings/SettingsGuide';
import { SettingsView } from '../../settings/SettingsView';
import { WorkspaceTopbar } from '../WorkspaceTopbar';
import { DesktopRail } from './DesktopRail';
import { HoldingsDesk } from '../../markets/HoldingsDesk';
import { SecurityStudy } from '../../markets/SecurityStudy';
import { RangeArchive } from '../../markets/intervalState';
import { StatementStudy } from '../../markets/StatementStudy';
import { StudyComparison, ComparisonArchive } from '../../markets/StudyComparison';
import { Archive } from './Archive';
import { ReviewQueue, ReviewWorkspace } from './ReviewWorkspace';
import { TrackingInbox, TrackingWorkspace } from './TrackingWorkspace';
import { openTrackingAtom, trackingRouteAtom, reviewRouteAtom } from '../../../atoms';
import { DraftLink, NextLink, SampleLink, StartCard } from './WorkspaceStart';
import { AssistantIntro, ResearchDesk, ResearchList } from './ResearchDesk';
import { ExecutionRecord } from '../../research/RunTrace';
import { RunSlots, canSupplement } from '../../research/RunProgress';
import { researchDetailAtom, selectDesktopSymbolAtom } from '../../../atoms/workspaceAtoms';
import { ResearchReplayView } from '../../evaluation/ResearchReplayView';
import { NewResearch } from './NewResearch';
import { MethodRelease } from '../../learning/MethodRelease';
import { MethodTrial } from '../../learning/MethodTrial';
import { MethodLibrary } from '../../learning/MethodLibrary';
import { ExpandedWorkspace } from './ExpandedWorkspace';
import { useResearchIndex, useWatchlist } from './useDesktopData';

import { DeskMode, SourceControl, useDeskMode, useMode } from './DeskMode';
import { SampleDesk, SampleInspector, SampleResearchButton, sampleDetail } from './SampleDesk';
import { SampleAssistant } from './SampleAssistant';
import { isSamplePage, SamplePageView } from './SamplePageView';
import { entryPoints, tourStart } from './showcase/session';

const Tour = React.lazy(() => import('./showcase/Tour'));

const narrowQuery = '(max-width: 1119px)';
const compactDeskQuery = '(max-width: 959px)';

export function Desktop({ focused }: { focused: boolean }) {
  const [narrow, setNarrow] = useState(() => window.matchMedia(narrowQuery).matches);
  const [small, setSmall] = useState(() => window.matchMedia(compactDeskQuery).matches);
  const [compact, setCompact] = useState<boolean | null>(null);
  const [page, navigate] = useAtom(desktopPageAtom);
  const accepted = useAtomValue(disclaimersAcceptedAtom);
  const paletteOpen = useAtomValue(commandPaletteOpenAtom);
  const [visible, setVisible] = useAtom(agentPanelVisibleAtom);
  const openAssistant = useSetAtom(openAssistantAtom);
  const { t } = useTranslation();
  const focus = useAtomValue(researchContextAtom);
  const [detail, setDetail] = useAtom(researchDetailAtom);
  const report = useAtomValue(researchReportAtom);
  const select = useSetAtom(selectDesktopSymbolAtom);
  const trace = useAtomValue(liveTraceAtom);
  const detached = useAtomValue(detachResearchAtom);
  const activeRun = useAtomValue(researchRunsAtom).find(run => run.id === focus?.runId);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const [aside, setAside] = useState<HTMLDivElement | null>(null);
  const [chat, setChat] = useState<string>();
  const client = useFinagentClient();
  const notes = activeRun && client.research?.control && !detached && chat !== activeRun.id && canSupplement(activeRun);
  const inspecting = !!(detail?.checkId || detail?.lookup || detail?.probe) && !detail.checkClosed &&
    detail.reportId === report?.id && focus?.reportId === report.id;
  const index = useResearchIndex();
  const mode = useDeskMode(index);
  const requested = useAtomValue(tourStart);
  const tour = showcase && mode.sample && (requested ?? entryPoints[page]);
  const samplePage = mode.sample && (page === 'desk' || isSamplePage(page));
  const [chatOpen, showChat] = useState(false);
  const clearSample = useSetAtom(sampleDetail);
  useEffect(() => { clearSample(null); showChat(false); }, [page, samplePage, clearSample]);
  const wide = !samplePage && ((page === 'research' && !!trace) || page === 'execution' || page === 'entry' || page === 'graph' || page === 'lab' || page === 'replay');
  const useOverlay = samplePage ? small : narrow;
  const collapsed = compact ?? useOverlay;
  const docked = visible && !wide && !useOverlay;
  const watch = useWatchlist(showcase && mode.sample);
  const active = useAtomValue(activeSymbolAtom);
  const company = active ?? watch.watchlist.find(isMainlandStockSymbol) ?? index.reports?.[0]?.symbol ?? '';
  const [original, setOriginal] = useState<{ page: string; symbol: string; documentId: string }>();
  const tracking = useAtomValue(trackingRouteAtom);
  const goTracking = useSetAtom(openTrackingAtom);
  const reloadTracking = useSetAtom(workspaceRefreshAtom);
  useEffect(() => client.research?.onTracking?.(eventId => {
    reloadTracking(n => n+1);
    if (eventId) void client.research?.tracking?.({ action: 'list' }).then(result => {
      const e = result.ok && result.data.events.find(item => item.id === eventId);
      if (e) goTracking({ symbol: e.symbol, reportId: e.reportId, eventId });
    }).catch(() => undefined);
  }), [client, goTracking, reloadTracking]);
  const managing = page === 'thesis' && tracking && tracking.symbol === company;
  const review = useAtomValue(reviewRouteAtom);
  const reviewing = page === 'thesis' && review && review.symbol === company;
  const security = page === 'watchlist' && !!active && isMainlandStockSymbol(active);
  const market = page === 'portfolio' || security || page === 'discover' || page === 'compare';
  const marketProps = { ...watch, index, aside: docked && !focused ? aside : null, toolbar };
  const comparison = page === 'methodTrial' || page === 'rollout' || page === 'methods' || market || managing || reviewing || (page === 'archive' && !!index.archive?.length);
  const announcementsPage = page === 'thesis' || page === 'archive';
  useEffect(() => setOriginal(undefined), [page, company]);
  const closeOriginal = () => setOriginal(undefined);
  const source = announcementsPage && original?.symbol === company && original.page === page &&
    <FilingViewer key={original.documentId} inspect symbol={company} documentId={original.documentId} close={closeOriginal} />;

  useEffect(() => {
    const query = window.matchMedia(narrowQuery);
    const smallQuery = window.matchMedia(compactDeskQuery);
    const resize = () => { setNarrow(query.matches); setSmall(smallQuery.matches); setCompact(null); };
    query.addEventListener('change', resize);
    smallQuery.addEventListener('change', resize);
    return () => {
      query.removeEventListener('change', resize);
      smallQuery.removeEventListener('change', resize);
    };
  }, []);
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (tour || focused || paletteOpen || event.defaultPrevented || event.isComposing || event.repeat
        || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey
        || event.key.toLowerCase() !== 'n' || document.querySelector('[role="dialog"], [role="menu"]')) return;
      event.preventDefault();
      navigate('entry');
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [focused, navigate, paletteOpen, tour]);

  function workspace() {
    if (samplePage && page === 'desk') return <SampleDesk/>;
    if (samplePage && isSamplePage(page)) return <SamplePageView key={page} page={page}/>;
    switch (page) {
      case 'profile': return <ProfileSecurityView toolbar={toolbar}/>;
      case 'portfolio': return <HoldingsDesk {...marketProps}/>;
      case 'watchlist': return security && active ? <SecurityStudy key={active} symbol={active} {...marketProps}/> : null;
      case 'discover': return <StatementStudy {...marketProps}/>;
      case 'compare': return <StudyComparison {...marketProps}/>;
      case 'desk': return <ResearchDesk index={index} {...watch} toolbar={toolbar} />;
      case 'execution': return report?.plan
        ? <ExecutionRecord report={report} onBack={() => select(report.symbol, 'research', report.id)} />
        : <div className="td-content"><ResearchList page="tasks" index={index} names={watch.names} /></div>;
      case 'rollout': return <MethodRelease aside={docked && !focused ? aside : null} toolbar={toolbar}/>;
      case 'methodTrial': return <MethodTrial aside={docked && !focused ? aside : null} toolbar={toolbar}/>;
      case 'replay': return <ResearchReplayView />;
      case 'entry': return <NewResearch index={index} {...watch} />;
      case 'thesis':
      case 'archive':
        if (managing && tracking) return <TrackingWorkspace key={JSON.stringify(tracking)}
          route={tracking} aside={docked ? aside : null} name={watch.names[company]} index={index}/>;
        if (reviewing && review) return <ReviewWorkspace key={JSON.stringify(review)} index={index}
          name={watch.names[company]} route={review} aside={docked ? aside : null}/>;
        return <div className="td-content ta-workspace">
          {page === 'archive' && <><RangeArchive/><ComparisonArchive/></>}
          {page === 'archive' ? <Archive index={index} names={watch.names} company={company} aside={docked ? aside : null}/> : <><TrackingInbox index={index}/><ReviewQueue index={index}/></>}
          <Announcements symbol={company} names={watch.names} compact={page === 'archive'}
            choose={symbol => select(symbol, page)} open={documentId => setOriginal({ page, symbol: company, documentId })} />
          {page === 'thesis' && <ThesisPanel empty={<StartCard kind="thesis">
            <DraftLink/><SampleLink/>
            {!!index.versions?.length && <NextLink onClick={() => navigate('archive')}>{t('navigation.archive')}</NextLink>}
          </StartCard>}/>}
          {source && (!docked || focused) && <Dialog open onClose={closeOriginal} className="ta-dialog">{source}</Dialog>}
        </div>;
      case 'tasks': return <div className="td-content"><ResearchList page={page} index={index} names={watch.names} /></div>;
      case 'methods': return <MethodLibrary aside={docked && !focused ? aside : null} toolbar={toolbar}/>;
      case 'graph':
      case 'lab': return <ExpandedWorkspace page={page} index={index} toolbar={toolbar} />;
      default: return null;
    }
  }
  if (tour && tour !== 'desk') return <ErrorBoundary>
    <React.Suspense fallback={<div role="status">正在打开离线案例…</div>}>
      <Tour key={tour} start={tour}/>
    </React.Suspense>
  </ErrorBoundary>;
  // Let visitors explore the local example first. Reuse the original notices
  // before opening connections or a real research request for the first time.
  if (deskPreview && !accepted && (page === 'settings' || page === 'entry' || page === 'research')) {
    return <div className="min-h-0 flex-1 overflow-auto" data-testid="desktop-welcome">
      <div className="mx-auto max-w-2xl space-y-5 p-8">
        <button className="text-sm text-primary" onClick={() => navigate('desk')}>← 返回研究台</button>
        <WelcomeStep />
      </div>
    </div>;
  }
  const content = workspace();
  return <DeskMode.Provider value={mode}><div className="trail-desktop" data-sample={samplePage || undefined} data-testid="desktop" data-page={page} data-docked={docked}>
    <DesktopRail collapsed={collapsed} onToggle={() => setCompact(!collapsed)} index={index} {...watch} />
    <main className={'td-main' + (content || page === 'settings' ? ' td-page' : ' trail-workspace-center')}>
      <ErrorBoundary key={page}>
        {page === 'settings' ? <SettingsView tools={<>
          <DesktopThemeToggle />
          {!docked && <button type="button" className="td-icon" data-testid="workspace-agent-toggle"
            aria-label={t('navigation.openAssistant')} title={t('navigation.openAssistant')}
            onClick={() => narrow ? void openAssistant(client) : setVisible(true)}><PanelRightOpen size={18} /></button>}
        </>} /> : content ? <>
          <DesktopBar docked={docked} openSample={samplePage && useOverlay ? () => showChat(true) : undefined} focusAssistant={wide || useOverlay} toolbar={page === 'profile' || page === 'desk' || page === 'graph' || page === 'lab' || page === 'methodTrial' || page === 'rollout' || page === 'methods' || market ? setToolbar : undefined} />
          <div className="td-scroll" key={page}>{content}</div>
        </> : <>
          {page === 'research' ? <DesktopBar docked={docked} focusAssistant={narrow || wide} toolbar={setToolbar} /> : <WorkspaceTopbar focusAssistant={narrow} />}
          <div className="min-h-0 flex-1">
            <RunSlots.Provider value={{ toolbar, aside: notes || inspecting ? aside : null,
              name: activeRun ? watch.names[activeRun.symbol] : undefined,
              showConversation: () => setChat(activeRun?.id),
            }}>
              <FinanceWorkspace />
            </RunSlots.Provider>
          </div>
        </>}
      </ErrorBoundary>
    </main>
    {samplePage && useOverlay && chatOpen && <Dialog open onClose={() => showChat(false)} className="ds-dialog ds-small-chat">
      <SampleAssistant close={() => showChat(false)}/>
    </Dialog>}
    {samplePage && <SampleInspector/>}
    {docked && !focused && (samplePage ?
      <div className="td-assistant"><ErrorBoundary><SampleAssistant/></ErrorBoundary></div>
      : source ? <div className="td-assistant tf-aside"><ErrorBoundary>{source}</ErrorBoundary></div>
      : detail?.filingIndex != null && report && focus?.reportId === report.id && detail.reportId === report.id
      ? <div className="td-assistant tf-aside"><ErrorBoundary>
        <FilingPanel report={report} index={detail.filingIndex} close={() => setDetail(null)} />
      </ErrorBoundary></div>
      : comparison || notes || inspecting ? <div className="td-assistant td-run-aside" ref={setAside} /> : <div className="td-assistant">
      <ErrorBoundary><AgentPanel desktopIntro={page === 'settings' ? <SettingsGuide /> : <AssistantIntro index={index} />}
        evidence={focus?.evidenceIndex != null && report && <EvidencePanel report={report} index={focus.evidenceIndex} />} /></ErrorBoundary>
    </div>)}
  </div></DeskMode.Provider>;
}

function DesktopBar({ docked, focusAssistant, toolbar, openSample }: {
  openSample?: () => void;
  docked: boolean; focusAssistant: boolean; toolbar?: React.Ref<HTMLDivElement>;
}) {
  const trace = useAtomValue(liveTraceAtom);
  const mode = useMode();
  const date = showcase && mode?.sample ? new Date(2026, 10, 2) : new Date();
  const { t, i18n } = useTranslation();
  const [page, navigate] = useAtom(desktopPageAtom);
  const symbol = useAtomValue(activeSymbolAtom);
  const focus = useAtomValue(researchContextAtom);
  const route = focus?.previousReportId ? 'reviews' : focus?.reportId ? 'archive' : 'tasks';
  const client = useFinagentClient();
  const openAssistant = useSetAtom(openAssistantAtom);
  const setVisible = useSetAtom(agentPanelVisibleAtom);
  return <header className="td-bar">
    {page === 'rollout' && <><button onClick={() => navigate('methods')}>{t('navigation.methods')}</button><ChevronRight size={14}/></>}
    {(page === 'lab' || page === 'methodTrial' || page === 'replay') && <><button onClick={() => navigate('evaluation')}>{t('navigation.evaluationCenter')}</button><ChevronRight size={14} /></>}
    {page === 'research' && trace ? <>
      <button onClick={() => navigate('tasks')}>{t('navigation.tasks')}</button>
      <ChevronRight size={15} /><h1>{t('research.executionTitle')}</h1>
    </> : page === 'research' && focus ? <>
      <button onClick={() => navigate(route === 'reviews' ? 'thesis' : route)}>{t('navigation.' + route)}</button>
      <ChevronRight size={15} /><h1>{focus.runId ? t('research.deepResearch') : symbol}</h1>
    </> : <h1>{t('navigation.' + (page === 'thesis' ? 'reviews' : page))}</h1>}
    {page === 'desk' && <span className="td-date">{date.toLocaleDateString(i18n.language, {
      month: 'long', day: 'numeric', weekday: 'long',
    })}</span>}
    {page === 'graph' && symbol && <><ChevronRight size={14} /><strong>{symbol}</strong></>}
    <div className="td-flex" />
    {toolbar && <div ref={toolbar} className="td-run-toolbar-slot" />}
    {page === 'entry' && <button onClick={() => navigate('archive')}><History size={16} />{t('navigation.quickHistory')}</button>}
    {mode?.sample && !showcase && page === 'desk' &&
      <button className="td-link ws-exit" data-testid="exit-sample" onClick={() => mode.setHidden(true)}>
        {t('workspaceStart.exitSample')}
      </button>}
    {(page === 'desk' || isSamplePage(page)) && <SourceControl>
      {showcase && page === 'desk' && <SampleResearchButton/>}
    </SourceControl>}
    {['desk', 'archive', 'tasks', 'graph'].includes(page) && <Refresh />}
    <DesktopThemeToggle />
    {!docked && <button className="td-icon" data-testid="workspace-agent-toggle" title={t('navigation.openAssistant')}
      aria-label={t('navigation.openAssistant')} onClick={() => { if (openSample) openSample(); else if (focusAssistant) void openAssistant(client); else setVisible(true); }}>
      <PanelRightOpen size={18} />
    </button>}
  </header>;
}

function Refresh() {
  const { t, i18n } = useTranslation();
  const client = useFinagentClient();
  const watchlist = useAtomValue(watchlistAtom);
  const fetchQuote = useSetAtom(fetchQuoteAtom);
  const refresh = useSetAtom(workspaceRefreshAtom);
  const mode = useMode();
  const latest = useAtomValue(watchlistLatestTimestampAtom);
  const time = mode?.feed?.stamp ?? latest;
  const desk = useAtomValue(desktopPageAtom) === 'desk';
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(0);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(0), 2800);
    return () => clearTimeout(timer);
  }, [notice]);
  async function update() {
    if (desk && showcase && mode?.sample) return setNotice(value => value + 1);
    setBusy(true);
    try {
      if (desk && !mode?.sample) await Promise.all(watchlist.map(symbol => fetchQuote({ client, symbol })));
      refresh(value => value + 1);
    } finally {
      setBusy(false);
    }
  }
  return <button type="button" data-testid="workspace-refresh" aria-label={t('navigation.refreshData')}
    title={t('navigation.refreshData')} disabled={busy} onClick={() => void update()}>
    <RefreshCw size={15} className={busy ? 'motion-safe:animate-spin' : ''} />
    {notice > 0 && <span role="status">离线快照 · 暂无更新</span>}
    {desk && !mode?.sample && time && <span>{t('navigation.quoteSnapshot')} · {new Date(time * 1000).toLocaleString(i18n.language, {
      day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit',
    })}</span>}
  </button>;
}
