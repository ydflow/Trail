import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Allotment } from 'allotment';
import 'allotment/dist/style.css';
import { Desktop } from './desktop/Desktop';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { desktopEnabledAtom, agentPanelExpandedAtom, agentPanelVisibleAtom, agentSessionsDrawerAtom } from '../../atoms';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SessionUndo } from './SidebarSessions';
import { useFinagentClient } from '../../client';
import { focusCreateErrorAtom, historyQueryAtom, newFocusSessionAtom, railFoldedAtom } from '../../atoms/assistantAtoms';
import { sessionInteractionLockedAtom } from '../../atoms/sessionAtoms';
import { AssistantSessionRail } from './AssistantSessionRail';
import { readPersisted, writePersisted } from '../../lib/persistedPrefs';
import { ErrorBoundary } from '../primitives/ErrorBoundary';
import { Sidebar } from './Sidebar';
import { FinanceWorkspace } from '../workspace/FinanceWorkspace';
import { FollowUpDispatch } from '../agent/FollowUps';
import { AgentPanel } from '../agent/AgentPanel';
import { WorkspaceTopbar } from './WorkspaceTopbar';

const SIZES_KEY = 'allotmentSizes';
const DEFAULT_SIZES = [240, 810, 390];

// Reserve the measured heights while the sash moves. Chromium can skip
// offscreen turns without changing the scroll range to estimated heights.
function resizeConversation(workbench: HTMLElement, sash: Element) {
  const body = workbench.querySelector<HTMLElement>('.trail-agent-body');
  if (!body) return;
  const turns = Array.from(body.querySelectorAll<HTMLElement>('.trail-message-list .trail-chat-turn'));
  if (!turns.length) return;
  const viewport = body.getBoundingClientRect();
  const bounds = turns.map(turn => turn.getBoundingClientRect());
  // Keep the next visible message at its current offset after reflow.
  // The composer already keeps readers following the bottom pinned there.
  const reading = body.scrollTop > 0 && body.scrollHeight - body.clientHeight - body.scrollTop > 24;
  const firstStart = bounds.findIndex(box => box.top >= viewport.top && box.top < viewport.bottom);
  const index = firstStart >= 0 ? firstStart : bounds.findIndex(box => box.top < viewport.top && box.bottom > viewport.top);
  const anchor = reading && turns[index];
  for (const [i, turn] of turns.entries()) {
    turn.style.containIntrinsicBlockSize = `auto ${bounds[i].height}px`;
    turn.style.contentVisibility = 'auto';
  }
  // Allotment captures the pointer. This also covers a cancelled drag.
  sash.addEventListener('lostpointercapture', () => {
    for (const turn of turns) {
      turn.style.removeProperty('content-visibility');
      turn.style.removeProperty('contain-intrinsic-block-size');
    }
    if (anchor) {
      const restore = () => {
        if (!body.isConnected || !body.contains(anchor) || anchor.style.contentVisibility) return;
        const current = anchor.getBoundingClientRect();
        const target = Math.max(1 - current.height, bounds[index].top - viewport.top);
        body.scrollTop += current.top - body.getBoundingClientRect().top - target;
      };
      // Restoring full layout can also change which long answers collapse.
      requestAnimationFrame(() => {
        restore();
        requestAnimationFrame(restore);
      });
    }
  }, { once: true });
}

// Outside this interval pane constraints are constant. Allotment handles the window resize.
const layoutWidth = () => typeof window === 'undefined' ? 1020 : Math.max(899, Math.min(1020, window.innerWidth));

export const WorkbenchShell: React.FC = () => {
  const desktop = useAtomValue(desktopEnabledAtom);
  const [agentPanelVisible, setAgentPanelVisible] = useAtom(agentPanelVisibleAtom);
  const [expanded, setExpanded] = useAtom(agentPanelExpandedAtom);
  const [drawer, setDrawer] = useAtom(agentSessionsDrawerAtom);
  const { t } = useTranslation();
  const [sizes, setSizes] = useState<number[]>(() => readPersisted<number[]>(SIZES_KEY, DEFAULT_SIZES));
  const [windowWidth, setWindowWidth] = useState(layoutWidth);
  const isNarrow = windowWidth < 900;
  const focused = expanded && agentPanelVisible;
  const [folded, setFolded] = useAtom(railFoldedAtom);
  const client = useFinagentClient();
  const create = useSetAtom(newFocusSessionAtom);
  const setQuery = useSetAtom(historyQueryAtom);
  const setCreateError = useSetAtom(focusCreateErrorAtom);
  const locked = useAtomValue(sessionInteractionLockedAtom);
  const showDocked = agentPanelVisible && !isNarrow;
  const workbench = useRef<HTMLDivElement>(null);
  const focusSurface = useRef<HTMLDivElement>(null);
  const lastWorkbenchFocus = useRef<HTMLElement | null>(null);
  const wasFocused = useRef(false);
  const wasDocked = useRef(showDocked);
  useLayoutEffect(() => {
    const workspace = workbench.current;
    if (!workspace) return;
    workspace.inert = focused;
    if (focused) {
      if (!wasFocused.current) {
        const input = focusSurface.current?.querySelector<HTMLElement>('[data-testid="agent-input"]:enabled');
        (input ?? focusSurface.current)?.focus({ preventScroll: true });
      }
    } else if (wasFocused.current) {
      const opener = lastWorkbenchFocus.current;
      const restoredButton = opener?.dataset.testid === 'assistant-expand'
        ? workspace.querySelector<HTMLElement>('[data-testid="assistant-expand"]') : null;
      const target = opener?.isConnected && opener.getClientRects().length ? opener : restoredButton
        ?? workspace.querySelector<HTMLElement>('[data-testid="workspace-agent-toggle"]');
      target?.focus({ preventScroll: true });
    } else if (wasDocked.current && !showDocked && document.activeElement === document.body
      && lastWorkbenchFocus.current?.closest('[data-testid="agent-panel"]')) {
      workspace.querySelector<HTMLElement>('[data-testid="workspace-agent-toggle"]')?.focus({ preventScroll: true });
    }
    wasFocused.current = focused;
    wasDocked.current = showDocked;
  }, [focused, showDocked]);
  useEffect(() => { if (!isNarrow) setDrawer(false); }, [isNarrow, setDrawer]);

  useEffect(() => {
    if (!focused) return;
    const keydown = async (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || drawer || event.repeat) return;
      const overlays = document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], .trail-session-editor, [data-command-list], [cmdk-input]');
      if (Array.from(overlays).some(element => !element.closest('[inert]'))) return;
      if (event.key === 'Escape') {
        if (!(event.target instanceof HTMLInputElement)) setExpanded(false);
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (!['b', 'n', 'f'].includes(key)) return;
      event.preventDefault();
      if (key === 'b') {
        if (isNarrow) setDrawer(true); else setFolded(value => !value);
      } else if (key === 'f') {
        if (isNarrow) setDrawer(true); else setFolded(false);
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-testid="session-search"]')?.select());
      } else if (!locked) {
        setCreateError(false);
        if (!await create(client).catch(() => null)) {
          setCreateError(true);
          if (isNarrow) setDrawer(true); else setFolded(false);
        } else {
          setQuery('');
          requestAnimationFrame(() => focusSurface.current?.querySelector<HTMLTextAreaElement>('[data-testid="agent-input"]')?.focus());
        }
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [focused, drawer, locked, isNarrow, client, setExpanded, setDrawer, setFolded, create, setQuery, setCreateError]);

  useEffect(() => {
    const onResize = () => setWindowWidth(layoutWidth());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Keep persisted sizes sane: always three panes, positive values.
  const normalized = sizes.length === 3 && sizes.every((s) => Number.isFinite(s) && s > 0)
    ? sizes
    : DEFAULT_SIZES;

  const handleDragEnd = (next: number[]): void => {
    if (isNarrow || next.length !== 3 || next[0] <= 0 || next[1] <= 0) return;
    const saved = next[2] > 0 ? next : [next[0], normalized[1], normalized[2]];
    setSizes(saved);
    writePersisted(SIZES_KEY, saved);
  };

  return (
    <div className="relative h-full flex-1 overflow-hidden">
      <div ref={workbench} className={focused ? 'invisible h-full' : 'h-full'}
        onPointerDownCapture={(event) => {
          // Keep the browser from moving the caret to the body. Allotment still captures and drags the pointer.
          if (event.isPrimary && event.button === 0 && event.target instanceof Element && event.target.matches('.sash.sash-vertical')) {
            event.preventDefault();
            resizeConversation(event.currentTarget, event.target);
          }
        }}
        onFocusCapture={(event) => { lastWorkbenchFocus.current = event.target; }}>
        {desktop ? <ErrorBoundary><Desktop focused={focused} /></ErrorBoundary> : <Allotment
          className="h-full"
          defaultSizes={normalized}
          onDragEnd={handleDragEnd}
          onVisibleChange={(index, visible) => {
            if (index === 2 && !isNarrow && !focused) setAgentPanelVisible(visible);
          }}
        >
          <Allotment.Pane minSize={isNarrow ? 56 : 200} maxSize={isNarrow ? 56 : Infinity} preferredSize={isNarrow ? 56 : normalized[0]}>
            <Sidebar />
          </Allotment.Pane>
          <Allotment.Pane minSize={isNarrow ? 320 : showDocked ? Math.min(500, windowWidth - 520) : 500}>
            <ErrorBoundary>
              <div className="trail-workspace-center flex h-full min-h-0 flex-col">
                <WorkspaceTopbar />
                <div className="min-h-0 flex-1">
                  <FinanceWorkspace />
                </div>
              </div>
            </ErrorBoundary>
          </Allotment.Pane>
          <Allotment.Pane minSize={320} preferredSize={normalized[2]} snap visible={showDocked}>
            {showDocked && !focused && (
              <ErrorBoundary>
                <AgentPanel />
              </ErrorBoundary>
            )}
          </Allotment.Pane>
        </Allotment>}
      </div>
      {focused && <div ref={focusSurface} role="region" aria-label={t('navigation.agentPanel')} tabIndex={-1}
        className="trail-assistant-focus absolute inset-0 outline-none" data-testid="assistant-focus">
        {!isNarrow && !folded && <aside className="trail-assistant-session-rail"><AssistantSessionRail /></aside>}
        {isNarrow && <Dialog.Root open={drawer} onOpenChange={setDrawer}>
          <Dialog.Portal>
            <Dialog.Overlay className="trail-assistant-drawer-overlay" />
            <Dialog.Content className="trail-assistant-drawer">
              <Dialog.Title className="sr-only">{t('navigation.showSessions')}</Dialog.Title>
              <Dialog.Description className="sr-only">{t('navigation.sessions')}</Dialog.Description>
              <Dialog.Close className="trail-assistant-drawer-close" aria-label={t('navigation.closeSessions')}><X size={18} /></Dialog.Close>
              <AssistantSessionRail />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>}
        <div className="trail-assistant-focus-main"><ErrorBoundary><AgentPanel /></ErrorBoundary></div>
      </div>}
      <SessionUndo />
      <FollowUpDispatch />
    </div>
  );
};
