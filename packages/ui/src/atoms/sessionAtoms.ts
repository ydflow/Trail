import { atom } from 'jotai';
import { atomFamily } from 'jotai/utils';
import type { Message, SessionMeta, WorkspaceContext } from '@finagent/core';
import type { FinagentClient } from '../client';

// The kernel (main process) is the source of truth for sessions and messages;
// these atoms are the renderer's view cache, hydrated from and updated by it.

export const sessionsAtom = atom<SessionMeta[]>([]);

export const sessionInteractionLockedAtom = atom(false);
const selectedSessionIdAtom = atom<string | null>(null);
export const activeSessionIdAtom = atom(
  (get) => get(selectedSessionIdAtom),
  (get, set, id: string | null) => {
    const previous = get(selectedSessionIdAtom);
    if (get(sessionInteractionLockedAtom) || id === previous) return;
    if (previous) {
      const queue = followUpsAtomFamily(previous);
      if (get(queue).after) set(queue, value => ({ ...value, after: null }));
    }
    set(selectedSessionIdAtom, id);
  }
);
export const sessionDraftAtomFamily = atomFamily((_id: string) => atom(''));
export const sessionScrollAtomFamily = atomFamily((_id: string) => atom<{ top: number; follow: boolean }>({ top: 0, follow: true }));

// Full-screen choices and unsent follow-ups stay local to one conversation.
export const sessionAttachmentAtomFamily = atomFamily((_id: string) =>
  atom<{ page: string; source: WorkspaceContext; context: WorkspaceContext; name?: string } | null>(null));
export type FollowUp = { id: string; text: string; context: WorkspaceContext };
export const followUpsAtomFamily = atomFamily((_id: string) =>
  atom<{ items: FollowUp[]; after: string | null }>({ items: [], after: null }));
export const editingFollowUpAtomFamily = atomFamily((_id: string) => atom<{ id: string; text: string } | null>(null));
export const failedHistoryAtom = atom(new Set<string>());

export const activeSessionAtom = atom((get) => {
  const activeId = get(activeSessionIdAtom);
  if (!activeId) return null;
  return get(sessionsAtom).find((session) => session.id === activeId) ?? null;
});

// Per-session message cache, loaded lazily from the kernel.
export const messagesAtomFamily = atomFamily((_sessionId: string) => atom<Message[]>([]));

/** Presentation only; retained across panel/session switches, never saved in messages. */
export const answerExpansionAtomFamily = atomFamily((_sessionId: string) => atom<Record<string, boolean>>({}));

export const activeMessagesAtom = atom((get) => {
  const activeId = get(activeSessionIdAtom);
  if (!activeId) return [];
  return get(messagesAtomFamily(activeId));
});

export const loadedSessionIdsAtom = atom<Set<string>>(new Set<string>());

function withoutSession(ids: Set<string>, id: string) {
  if (!ids.has(id)) return ids;
  const next = new Set(ids);
  next.delete(id);
  return next;
}

/** Internal synthesis sessions are implementation details, not user chats. */
function isInternalSession(title: string): boolean {
  return title === 'Research' || title.startsWith('__trail_internal_');
}

export const hydrateSessionsAtom = atom(
  null,
  async (_get, set, client: FinagentClient) => {
    const result = await client.kernel.hydrate();
    if (!result.ok) return;
    const visibleSessions = result.data.sessions.filter((session) => !isInternalSession(session.title));
    set(sessionsAtom, visibleSessions);
    if (!_get(activeSessionIdAtom) && visibleSessions.length > 0) {
      set(activeSessionIdAtom, visibleSessions[0].id);
    }
  }
);

export const loadMessagesAtom = atom(
  null,
  async (get, set, client: FinagentClient, sessionId: string, minimumCount: number = 0) => {
    // The terminal event can precede transcript persistence. Keep the complete
    // live turn until the saved answer (including its evidence) is available.
    // Ordinary hydration remains a single read; only completion refreshes poll.
    const attempts = minimumCount > 0 ? 8 : 1;
    const messages = messagesAtomFamily(sessionId);
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const result = await client.kernel.getMessages(sessionId).catch(() => null);
      // Deletion invalidates the old cache even if the kernel replies later.
      if (messagesAtomFamily(sessionId) !== messages) return;
      if (!result?.ok) {
        if (!minimumCount) set(failedHistoryAtom, ids => new Set(ids).add(sessionId));
        return;
      }
      set(failedHistoryAtom, ids => withoutSession(ids, sessionId));
      const previous = get(messages);
      const persisted = result.data;
      const persistedIds = new Set(persisted.map(({ id }) => id));
      // The kernel publishes the saved message's ID with the live answer.
      // A persisted entry supersedes its live copy even if their text differs.
      const pending = previous.filter(({ id }) => !persistedIds.has(id));
      set(messages, [...persisted, ...pending]);
      set(loadedSessionIdsAtom, (loaded) => loaded.has(sessionId) ? loaded : new Set([...loaded, sessionId]));
      if (pending.length === 0 && persisted.length >= minimumCount) return;
      if (attempt + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, 75));
    }
  }
);

export const createSessionAtom = atom(
  null,
  async (_get, set, client: FinagentClient, title?: string) => {
    if (_get(sessionInteractionLockedAtom)) return null;
    const result = await client.kernel.createSession(title);
    if (!result.ok) return null;
    set(sessionsAtom, (sessions) => [...sessions, result.data]);
    set(activeSessionIdAtom, result.data.id);
    set(messagesAtomFamily(result.data.id), []);
    return result.data;
  }
);

export const renameSessionAtom = atom(
  null,
  async (_get, set, client: FinagentClient, sessionId: string, title: string) => {
    const result = await client.kernel.renameSession(sessionId, title.trim());
    if (!result.ok) return false;
    // Keep live run/message metadata that may have arrived while the request was in flight.
    set(sessionsAtom, (sessions) => sessions.map((session) => session.id === sessionId
      ? { ...session, title: result.data.title, updatedAt: result.data.updatedAt }
      : session));
    return true;
  }
);

export const deleteSessionAtom = atom(
  null,
  async (_get, set, client: FinagentClient, sessionId: string) => {
    const result = await client.kernel.deleteSession(sessionId);
    if (!result.ok) return false;
    set(sessionsAtom, (sessions) => sessions.filter((session) => session.id !== sessionId));
    sessionDraftAtomFamily.remove(sessionId);
    sessionAttachmentAtomFamily.remove(sessionId);
    followUpsAtomFamily.remove(sessionId);
    editingFollowUpAtomFamily.remove(sessionId);
    sessionScrollAtomFamily.remove(sessionId);
    messagesAtomFamily.remove(sessionId);
    answerExpansionAtomFamily.remove(sessionId);
    set(loadedSessionIdsAtom, ids => withoutSession(ids, sessionId));
    set(failedHistoryAtom, ids => withoutSession(ids, sessionId));
    if (_get(activeSessionIdAtom) === sessionId) {
      const remaining = _get(sessionsAtom);
      set(activeSessionIdAtom, remaining.length > 0 ? remaining[0].id : null);
    }
    return true;
  }
);

interface Removal {
  session: SessionMeta;
  wasActive: boolean;
  fallback: string | null;
}
export const pendingRemovalsAtom = atom<Removal[]>([]);
export const deleteFailedAtom = atom(false);

export const restoreSessionAtom = atom(null, (get, set, item: Removal) => {
  if (get(sessionsAtom).some(s => s.id === item.session.id)) return;
  set(pendingRemovalsAtom, list => list.filter(entry => entry !== item));
  set(sessionsAtom, list => [item.session, ...list].sort((a, b) => b.updatedAt - a.updatedAt));
  if (!get(activeSessionIdAtom) || (item.wasActive && get(activeSessionIdAtom) === item.fallback)) set(activeSessionIdAtom, item.session.id);
});

// Only the list changes during the grace period. No destructive request
// is persisted, so closing the window cancels all outstanding removals.
export const deferDeleteAtom = atom(null, async (get, set, client: FinagentClient, id: string) => {
  const session = get(sessionsAtom).find(entry => entry.id === id);
  if (!session || session.status === 'running' || get(sessionInteractionLockedAtom)) return;
  const remaining = get(sessionsAtom).filter(entry => entry.id !== id);
  const item = { session, wasActive: get(activeSessionIdAtom) === id, fallback: remaining[0]?.id ?? null };
  set(sessionsAtom, remaining);
  if (item.wasActive) set(activeSessionIdAtom, item.fallback);
  set(pendingRemovalsAtom, list => [...list, item]);
  await new Promise(resolve => setTimeout(resolve, 10_000));
  if (!get(pendingRemovalsAtom).includes(item)) return;
  set(pendingRemovalsAtom, list => list.filter(entry => entry !== item));
  if (!await set(deleteSessionAtom, client, id).catch(() => false)) {
    set(restoreSessionAtom, item);
    set(deleteFailedAtom, true);
  }
});
