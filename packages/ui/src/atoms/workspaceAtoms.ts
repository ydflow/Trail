import { researchReportAtom, researchRunsAtom, TERMINAL_RUN_STATUSES } from './researchAtoms';
import { compareSymbolsAtom } from './compareAtoms';
import { atom, type SetStateAction } from 'jotai';
import { pendingResearchStrategyAtom, researchOriginAtom } from './discoverAtoms';
import type { WorkspaceContext, WorkspaceView } from '@finagent/core';
import type { FinagentClient } from '../client';
import { activeSessionIdAtom, createSessionAtom, sessionsAtom } from './sessionAtoms';
import { persistedAtom } from '../lib/persistedPrefs';

// ---------------------------------------------------------------------------
// Workspace context: the current financial-object focus of the UI.
//
// Deliberately separate from Agent Session state. `activeSymbol` is the single
// global source of truth for which security the workspace (Security Header,
// Chart, Overview, Financials, News, Agent Panel context) is looking at.
// ---------------------------------------------------------------------------

// Clearing the assistant's context must not close the report being read.
export const detachResearchAtom = atom(false);
type ResearchDetail = {
  reportId: string; evidenceIndex?: number; filingIndex?: number; previousReportId?: string;
  checkId?: string; checkClosed?: boolean; verification?: boolean; lookup?: boolean; probe?: 'compare' | 'review';
};
const detail = atom<ResearchDetail | null>(null);
export const researchDetailAtom = atom(
  get => get(detail),
  (_get, set, next: ResearchDetail | null) => {
    set(detail, next);
    set(detachResearchAtom, false);
  },
);
export const focusedRunIdAtom = atom<string | null>(null);
export const liveTraceAtom = atom<{ runId: string; stepId?: string } | null>(null);
type ReportSelection = { symbol: string; reportId: string };
const selection = atom<ReportSelection | null>(null);
export const selectedReportAtom = atom(
  get => get(selection),
  (_get, set, next: ReportSelection | null) => {
    set(selection, next);
    set(focusedRunIdAtom, null);
    set(liveTraceAtom, null);
    set(researchDetailAtom, null);
  },
);

/** The security the workspace is currently focused on (e.g. "NVDA.US"). */
const activeSymbol = atom<string | null>(null);
export const activeSymbolAtom = atom(
  get => get(activeSymbol),
  (get, set, next: SetStateAction<string | null>) => {
    const symbol = typeof next === 'function' ? next(get(activeSymbol)) : next;
    if (symbol !== get(activeSymbol)) set(selectedReportAtom, null);
    set(activeSymbol, symbol);
  },
);

/** Which workspace view is visible: security views or app sections. */
export const activeViewAtom = atom<WorkspaceView>('overview');
/** Re-fetch the visible read-only security view without reloading the app. */
export const workspaceRefreshAtom = atom(0);

/** Selected portfolio position (portfolio view). */
export const selectedPositionAtom = atom<string | null>(null);

/** Sidebar navigation section (app-level views). */
export type NavSection =
  | 'sessions'
  | 'watchlist'
  | 'portfolio'
  | 'alerts'
  | 'skills'
  | 'settings'
  // Trail V3 sections — wired by the Lead at integration; reserved here so
  // feature agents never race on this union.
  | 'research'
  | 'thesis'
  | 'compare'
  // Trail V4 "Today" dashboard (spec §31–32) — mounted by the Lead.
  | 'today'
  // Trail V5 "Discover" (spec §4–5) — mounted by the Lead.
  | 'discover'
  // Trail V7 Evaluation Center (spec §61–68) — mounted by the Evaluation UI agent.
  | 'evaluation'
  // Stitch portfolio surfaces: upcoming events and local profile/security.
  | 'events'
  | 'profile';

// Keep the last classic location intact. Shared components and the command
// palette still navigate via NavSection, regardless of which shell hosts them.
const classicSection = persistedAtom<NavSection>('navSection', 'sessions');
const classicPanel = persistedAtom('agentPanelVisible', true);
// Only the dedicated desktop build starts in 2.0. Always respect an explicit choice of shell.
declare const __TRAIL_DESK_PREVIEW__: boolean;
export const deskPreview = typeof __TRAIL_DESK_PREVIEW__ !== 'undefined' && __TRAIL_DESK_PREVIEW__;
// Explicit launcher choices apply to this window only.
export const showcase = deskPreview && typeof window !== 'undefined' && window.location.hash === '#showcase';
export const personalDesk = deskPreview && typeof window !== 'undefined' && window.location.hash === '#workspace';
const desktopPanel = showcase ? atom(true) : persistedAtom('desktopAssistant', true);
const desktopOptIn = showcase || personalDesk ? atom(true) : persistedAtom('desktop2', deskPreview);
export const desktopEnabledAtom = atom(
  get => get(desktopOptIn) === true,
  (_get, set, enabled: boolean) => set(desktopOptIn, enabled),
);

const desktopSections = {
  desk: 'today', entry: 'research', archive: 'research', tasks: 'research',
  graph: 'thesis', methods: 'skills', rollout: 'skills', lab: 'evaluation', methodTrial: 'evaluation', replay: 'evaluation', execution: 'research',
} as const satisfies Record<string, NavSection>;
export type DesktopPage = NavSection | keyof typeof desktopSections;
export interface ReviewRoute { symbol: string; reportId: string; previousId?: string; key?: string }
export interface TrackingRoute extends ReviewRoute { ruleId?: string; eventId?: string }
export const trackingRouteAtom = atom<TrackingRoute | null>(null);
export const reviewRouteAtom = atom<ReviewRoute | null>(null);
const desktopPage = atom<DesktopPage>('desk');
export const desktopPageAtom = atom(
  get => get(desktopPage),
  (_get, set, page: DesktopPage) => {
    set(reviewRouteAtom, null);
    set(trackingRouteAtom, null);
    if (page !== 'thesis' && page !== 'graph') set(selectedReportAtom, null);
    set(desktopPage, page);
  },
);

export const navSectionAtom = atom(
  (get): NavSection => {
    if (!get(desktopEnabledAtom)) return get(classicSection);
    const page = get(desktopPageAtom);
    return page in desktopSections ? desktopSections[page as keyof typeof desktopSections] : page as NavSection;
  },
  (get, set, next: SetStateAction<NavSection>) => {
    const section = typeof next === 'function' ? next(get(navSectionAtom)) : next;
    if (get(desktopEnabledAtom)) set(desktopPageAtom, section);
    else {
      if (section !== 'thesis') set(selectedReportAtom, null);
      set(classicSection, section);
    }
  },
);

export const agentPanelVisibleAtom = atom(
  get => get(get(desktopEnabledAtom) ? desktopPanel : classicPanel),
  (get, set, next: SetStateAction<boolean>) => set(get(desktopEnabledAtom) ? desktopPanel : classicPanel, next),
);

export const selectDesktopSymbolAtom = atom(null, (_get, set, symbol: string, page: DesktopPage = 'watchlist', reportId?: string) => {
  set(activeSymbolAtom, symbol);
  set(activeViewAtom, 'overview');
  set(selectedPositionAtom, null);
  set(pendingResearchStrategyAtom, null);
  set(researchOriginAtom, null);
  set(desktopPageAtom, page);
  set(selectedReportAtom, reportId ? { symbol, reportId } : null);
});
export const openTrackingAtom = atom(null, (_get, set, target: TrackingRoute) => {
  set(selectDesktopSymbolAtom, target.symbol, 'thesis', target.reportId);
  set(trackingRouteAtom, target);
});

export const openReviewAtom = atom(null, (_get, set, target: ReviewRoute) => {
  set(selectDesktopSymbolAtom, target.symbol, 'thesis', target.reportId);
  set(reviewRouteAtom, target);
});

/** Temporary layout state; opening the assistant always starts in the normal panel. */
export const agentPanelExpandedAtom = atom(false);
export const agentSessionsDrawerAtom = atom(false);

/** Open the same focused assistant from any workspace section. */
export const openAssistantAtom = atom(null, async (get, set, client: FinagentClient) => {
  if (!get(activeSessionIdAtom)) {
    const first = get(sessionsAtom)[0];
    if (first) set(activeSessionIdAtom, first.id);
    else await set(createSessionAtom, client);
  }
  set(agentSessionsDrawerAtom, false);
  set(agentPanelVisibleAtom, true);
  set(agentPanelExpandedAtom, true);
});

/** Active tab within the Settings section. */
export type SettingsTab =
  | 'general'
  | 'llm'
  | 'connections'
  | 'skills'
  | 'diagnostics'
  | 'performance'
  // Trail V7 agent evaluation settings (spec §61–63).
  | 'evaluation';

/** Which Settings tab is selected (drives SettingsView and the ErrorBoundary fallback). */
export const settingsTabAtom = atom<SettingsTab>('general');
/** One-shot focus destination for a link from a specific provider in the profile. */
export const settingsProviderAtom = atom<string | null>(null);


export const researchContextAtom = atom((get): WorkspaceContext['research'] => {
  if (!get(desktopEnabledAtom) || get(desktopPageAtom) !== 'research') return;
  const symbol = get(activeSymbolAtom);
  const selection = get(selectedReportAtom);
  const focusedId = get(focusedRunIdAtom);
  const runs = get(researchRunsAtom);
  const focused = runs.find(run => run.id === focusedId && run.symbol === symbol);
  // Follow the same priority as ResearchPanel, including ordinary entry during a live run.
  const id = selection?.symbol === symbol ? selection.reportId : focused?.reportId;
  if (!id) {
    const task = focused ?? runs.find(run => run.symbol === symbol && !(run.status in TERMINAL_RUN_STATUSES));
    if (task) return { runId: task.id };
    if (focusedId) return;
  }
  const report = get(researchReportAtom);
  if (!report || report.symbol !== symbol || (id && id !== report.id)) return;
  const reportId = report.id;
  const focus = get(researchDetailAtom);
  if (focus?.reportId === reportId) {
    if (focus.previousReportId) return { reportId, previousReportId: focus.previousReportId };
    const index = focus.evidenceIndex;
    if (index != null) {
      const ref = report.sections.flatMap(section => section.evidence)[index];
      if (ref) return { reportId, evidenceIndex: index, evidenceRunId: ref.runId };
    }
  }
  return { reportId };
});

/** Derived WorkspaceContext passed to agent runs and shared by all views. */
export const workspaceContextAtom = atom<WorkspaceContext>((get) => {
  const activeSymbol = get(activeSymbolAtom);
  const activeView = get(activeViewAtom);
  const selectedPosition = get(selectedPositionAtom);
  const desktop = get(desktopEnabledAtom);
  const comparisonSymbols = desktop && get(navSectionAtom) !== 'compare' ? [] : get(compareSymbolsAtom);
  const research = get(researchContextAtom);
  if (desktop && get(desktopPageAtom) === 'research' && get(detachResearchAtom)) return {};
  if (research && activeSymbol) return { activeSymbol, research };
  if (desktop && comparisonSymbols.length) return { comparisonSymbols };
  return {
    ...(activeSymbol ? { activeSymbol } : {}),
    ...(activeView ? { activeView } : {}),
    ...(selectedPosition && (!desktop || selectedPosition === activeSymbol) ? { selectedPosition } : {}),
    ...(comparisonSymbols.length > 0 ? { comparisonSymbols } : {}),
  };
});
