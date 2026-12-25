import { atom } from 'jotai';
import type { WorkspaceContext } from '@finagent/core';
import type { FinagentClient } from '../client';
import { clipText } from '../lib/clipText';
import {
  activeSessionIdAtom, createSessionAtom, messagesAtomFamily, sessionDraftAtomFamily,
  sessionInteractionLockedAtom, sessionsAtom, sessionAttachmentAtomFamily,
} from './sessionAtoms';
import {
  agentPanelExpandedAtom, desktopEnabledAtom, desktopPageAtom, navSectionAtom, workspaceContextAtom,
} from './workspaceAtoms';

export function sameContext(previous: WorkspaceContext, current: WorkspaceContext): boolean {
  const a = previous.research;
  const b = current.research;
  return previous.activeSymbol === current.activeSymbol && previous.activeView === current.activeView &&
    previous.selectedPosition === current.selectedPosition &&
    previous.comparisonSymbols?.length === current.comparisonSymbols?.length &&
    (previous.comparisonSymbols ?? []).every((symbol, index) => symbol === current.comparisonSymbols?.[index]) &&
    a?.runId === b?.runId && a?.reportId === b?.reportId && a?.previousReportId === b?.previousReportId &&
    a?.evidenceRunId === b?.evidenceRunId && a?.evidenceIndex === b?.evidenceIndex;
}

// The workspace can retain a previous selection on non-research pages.
// Only attach a selection the user can identify on the originating page.
export const focusPageAtom = atom(get => get(desktopEnabledAtom) ? get(desktopPageAtom) : get(navSectionAtom));
export const focusSourceAtom = atom(get => {
  const context = get(workspaceContextAtom);
  const page = get(focusPageAtom);
  if (page === 'compare' && context.comparisonSymbols?.length) return { comparisonSymbols: context.comparisonSymbols };
  if (page === 'portfolio' && context.selectedPosition) return { activeSymbol: context.selectedPosition, selectedPosition: context.selectedPosition };
  if (context.activeSymbol && ['watchlist', 'sessions', 'research', 'entry', 'thesis', 'graph'].includes(page)) {
    const { comparisonSymbols, ...single } = context;
    return single;
  }
  return {} as WorkspaceContext;
});

export const focusContextAtom = atom((get): WorkspaceContext => {
  const source = get(focusSourceAtom);
  const override = get(sessionAttachmentAtomFamily(get(activeSessionIdAtom) ?? ''));
  return override && override.page === get(focusPageAtom) && sameContext(source, override.source) ? override.context : source;
});

export const assistantContextAtom = atom(get =>
  get(agentPanelExpandedAtom) ? get(focusContextAtom) : get(workspaceContextAtom));

export const focusHistoryAtom = atom(get => {
  const activeId = get(activeSessionIdAtom);
  return get(sessionsAtom).map(session => {
    const draft = get(sessionDraftAtomFamily(session.id)).trim();
    const messages = get(messagesAtomFamily(session.id));
    const unnamed = session.title === 'New Session';
    const blank = unnamed && !draft && !session.messageCount && !messages.length && session.status === 'idle';
    const preview = unnamed ? clipText((messages.find(message => message.role === 'user')?.content || draft)
      .replace(/\s+/g, ' ').trim(), 48) : session.title;
    return { session, preview, blank, hasDraft: !!draft };
  }).sort((a, b) => Number(b.session.id === activeId && b.blank) - Number(a.session.id === activeId && a.blank)
    || b.session.updatedAt - a.session.updatedAt);
});

export const creatingFocusSessionAtom = atom(false);
export const newFocusSessionAtom = atom(null, async (get, set, client: FinagentClient) => {
  if (get(sessionInteractionLockedAtom) || get(creatingFocusSessionAtom)) return null;
  const reusable = get(focusHistoryAtom).find(item => item.blank)?.session;
  if (reusable) {
    set(activeSessionIdAtom, reusable.id);
    set(sessionAttachmentAtomFamily(reusable.id), null);
    return reusable;
  }
  set(creatingFocusSessionAtom, true);
  try {
    return await set(createSessionAtom, client);
  } finally {
    set(creatingFocusSessionAtom, false);
  }
});

export const railFoldedAtom = atom(false);
export const historyQueryAtom = atom('');
export const focusCreateErrorAtom = atom(false);
