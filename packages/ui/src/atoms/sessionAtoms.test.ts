import { beforeEach, describe, expect, it } from 'bun:test';
import { createStore } from 'jotai';
import type { FinagentClient } from '../client';
import type { AgentEvent, Message, Run, SessionMeta } from '@finagent/core';
import { newFocusSessionAtom } from './assistantAtoms';
import { applyAgentEventAtom } from './runAtoms';
import {
  activeMessagesAtom, deferDeleteAtom, restoreSessionAtom, pendingRemovalsAtom, deleteFailedAtom,
  activeSessionIdAtom,
  answerExpansionAtomFamily,
  createSessionAtom,
  deleteSessionAtom,
  failedHistoryAtom,
  loadedSessionIdsAtom,
  sessionInteractionLockedAtom,
  sessionDraftAtomFamily,
  renameSessionAtom,
  hydrateSessionsAtom,
  loadMessagesAtom,
  messagesAtomFamily,
  sessionsAtom,
} from './sessionAtoms.ts';

let sessionCounter = 0;
let savedSessions: SessionMeta[] = [];
let savedMessages: Record<string, unknown[]> = {};

function makeSession(title: string): SessionMeta {
  sessionCounter += 1;
  return {
    id: `s${sessionCounter}`,
    title,
    status: 'idle',
    createdAt: 1000,
    updatedAt: 1000,
    messageCount: 0,
  };
}

function makeClient(): FinagentClient {
  return {
    kernel: {
      hydrate: async () => ({ ok: true as const, data: { sessions: savedSessions } }),
      createSession: async (title?: string) => {
        const session = makeSession(title ?? 'New Session');
        savedSessions = [...savedSessions, session];
        return { ok: true as const, data: session };
      },
      renameSession: async (id: string, title: string) => {
        const session = savedSessions.find((item) => item.id === id)!;
        const renamed = { ...session, title, updatedAt: 2000 };
        savedSessions = savedSessions.map((item) => item.id === id ? renamed : item);
        return { ok: true as const, data: renamed };
      },
      deleteSession: async (id: string) => {
        savedSessions = savedSessions.filter((session) => session.id !== id);
        return { ok: true as const, data: undefined };
      },
      getMessages: async (sessionId: string) => ({
        ok: true as const,
        data: (savedMessages[sessionId] ?? []) as never[],
      }),
      listRuns: async () => ({ ok: true as const, data: [] as Run[] }),
      startRun: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      cancelRun: async () => ({ ok: true as const, data: undefined }),
      streamReplay: async () => ({ ok: true as const, data: { recoverable: false, events: [], atEnd: true } }),
      onAgentEvent: () => () => undefined,
      onStreamEvent: () => () => undefined,
    },
    agent: {
      getTools: async () => ({ ok: true as const, data: [] }),
    },
    market: {
      getQuote: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      getKline: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      getPortfolio: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      getStaticInfo: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      getCalcIndex: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      getMarketStatus: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      getNews: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
    },
    longbridge: {
      getStatus: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
    },
    alerts: {
      loadRules: async () => ({ ok: true as const, data: [] }),
      saveRules: async () => ({ ok: true as const, data: undefined }),
      listEvents: async () => ({ ok: true as const, data: [] }),
      onTriggered: () => () => undefined,
    },
    llm: {
      getState: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      listModels: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      setModel: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      listThinkingLevels: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      setThinkingLevel: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      getProviders: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      listCredentials: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      setCredential: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      removeCredential: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      checkProvider: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      setProviderEnabled: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      setCustomProvider: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      removeCustomProvider: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      testProvider: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
    },
    skills: {
      list: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      setEnabled: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      listResources: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      readResource: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
      readiness: async () => ({ ok: false as const, error: { code: 'TEST', message: 'no-op' } }),
    },
  };
}

describe('session atoms', () => {
  it.each([
    ['TOOL_ERROR', 'Provider failed', 'Error: Provider failed', 'Provider failed'],
    ['RUN_CANCELLED', 'Run cancelled by user.', '(run stopped)', ''],
  ])('keeps exactly one assistant message for %s, even after the next turn', async (code, message, liveText, savedText) => {
    const store = createStore();
    const client = makeClient();
    const sessionId = 'terminal-refresh';
    const firstQuestion: Message = { id: 'first-question', role: 'user', content: 'first question', timestamp: 1 };
    const firstAnswer: Message = { id: 'first-answer', role: 'assistant', content: savedText, timestamp: 3 };
    const secondQuestion: Message = { id: 'second-question', role: 'user', content: 'second question', timestamp: 4 };
    const secondAnswer: Message = { id: 'second-answer', role: 'assistant', content: 'success', timestamp: 6 };
    const start = (runId: string, userMessage: Message) => store.set(applyAgentEventAtom, {
      id: `start-${runId}`, type: 'run_started', sessionId, runId, sequence: 1, timestamp: userMessage.timestamp,
      payload: {
        userMessage,
        run: { id: runId, sessionId, status: 'running', input: userMessage.content, startedAt: userMessage.timestamp },
      },
    });

    store.set(activeSessionIdAtom, sessionId);
    start('first', firstQuestion);
    store.set(applyAgentEventAtom, {
      id: 'failed', sessionId, runId: 'first', sequence: 2, timestamp: 2, type: 'run_failed',
      payload: { error: { code, message }, messageId: firstAnswer.id },
    } satisfies AgentEvent);
    expect(store.get(messagesAtomFamily(sessionId)).map(({ content }) => content)).toEqual(['first question', liveText]);

    savedMessages[sessionId] = [firstQuestion, firstAnswer];
    await store.set(loadMessagesAtom, client, sessionId, 2);
    expect(store.get(messagesAtomFamily(sessionId))).toEqual([firstQuestion, firstAnswer]);

    start('second', secondQuestion);
    store.set(applyAgentEventAtom, {
      id: 'completed', sessionId, runId: 'second', sequence: 2, timestamp: 5, type: 'run_completed',
      payload: { answer: 'success', toolCalls: [], messageId: secondAnswer.id },
    } satisfies AgentEvent);
    savedMessages[sessionId].push(secondQuestion, secondAnswer);
    await store.set(loadMessagesAtom, client, sessionId, 4);
    expect(store.get(messagesAtomFamily(sessionId))).toEqual([firstQuestion, firstAnswer, secondQuestion, secondAnswer]);
  });

  it('merges an older first read with a live turn and replaces its temporary answer after persistence', async () => {
    const store = createStore();
    const client = makeClient();
    const sessionId = 'uncached-history';
    const history: Message[] = [
      { id: 'old-question-1', role: 'user', content: 'question', timestamp: 1 },
      { id: 'old-answer-1', role: 'assistant', content: 'answer', timestamp: 2 },
      { id: 'old-question-2', role: 'user', content: 'question', timestamp: 3 },
      { id: 'old-answer-2', role: 'assistant', content: 'answer', timestamp: 4 },
    ];
    const user: Message = { id: 'new-question', role: 'user', content: 'question', timestamp: 5 };
    const saved: Message = { id: 'saved-answer', role: 'assistant', content: 'answer', timestamp: 7 };
    const initial = Promise.withResolvers<Awaited<ReturnType<typeof client.kernel.getMessages>>>();
    let reads = 0;
    client.kernel.getMessages = () => {
      reads += 1;
      if (reads === 1) return initial.promise;
      return Promise.resolve({ ok: true, data: reads === 2 ? [...history, user] : [...history, user, saved] });
    };
    store.set(activeSessionIdAtom, sessionId);
    const opening = store.set(loadMessagesAtom, client, sessionId);

    store.set(applyAgentEventAtom, {
      id: 'started', sessionId, runId: 'new', sequence: 1, timestamp: 5, type: 'run_started',
      payload: { userMessage: user, run: { id: 'new', sessionId, status: 'running', input: 'question', startedAt: 5 } },
    } satisfies AgentEvent);
    store.set(applyAgentEventAtom, {
      id: 'completed', sessionId, runId: 'new', sequence: 2, timestamp: 6, type: 'run_completed',
      payload: { answer: 'answer', toolCalls: [], messageId: saved.id },
    } satisfies AgentEvent);

    initial.resolve({ ok: true, data: history });
    await opening;
    expect(store.get(messagesAtomFamily(sessionId)).map(({ id }) => id))
      .toEqual([...history.map(({ id }) => id), user.id, saved.id]);

    await store.set(loadMessagesAtom, client, sessionId, 2);
    expect(reads).toBe(3);
    expect(store.get(messagesAtomFamily(sessionId))).toEqual([...history, user, saved]);
    expect(store.get(answerExpansionAtomFamily(sessionId))).toEqual({ 'saved-answer': true });
  });

  it.each([false, true])('preserves the new turn when the initial read returns first: %s', async (initialFirst) => {
    const store = createStore();
    const client = makeClient();
    const sessionId = 'concurrent-load';
    const previous: Message = { id: 'previous', role: 'assistant', content: 'previous answer', timestamp: 1 };
    const user: Message = { id: 'question', role: 'user', content: 'question', timestamp: 2 };
    const saved: Message = { id: 'saved', role: 'assistant', content: 'new answer', timestamp: 3 };
    const initial = Promise.withResolvers<Awaited<ReturnType<typeof client.kernel.getMessages>>>();
    let reads = 0;
    client.kernel.getMessages = () => ++reads === 1
      ? initial.promise
      : Promise.resolve({ ok: true, data: [previous, user, saved] });
    store.set(activeSessionIdAtom, sessionId);
    store.set(messagesAtomFamily(sessionId), [previous]);

    const opening = store.set(loadMessagesAtom, client, sessionId);
    store.set(applyAgentEventAtom, {
      id: 'started', sessionId, runId: 'run', sequence: 1, timestamp: 2, type: 'run_started',
      payload: { userMessage: user, run: { id: 'run', sessionId, status: 'running', input: 'question', startedAt: 2 } },
    } satisfies AgentEvent);
    store.set(applyAgentEventAtom, {
      id: 'completed', sessionId, runId: 'run', sequence: 2, timestamp: 3, type: 'run_completed',
      payload: { answer: 'new answer', toolCalls: [], messageId: saved.id },
    } satisfies AgentEvent);

    if (initialFirst) {
      initial.resolve({ ok: true, data: [previous] });
      await opening;
      expect(store.get(messagesAtomFamily(sessionId)).map((message) => message.id))
        .toEqual([previous.id, user.id, saved.id]);
      await store.set(loadMessagesAtom, client, sessionId, 3);
    } else {
      await store.set(loadMessagesAtom, client, sessionId, 3);
      initial.resolve({ ok: true, data: [previous] });
      await opening;
    }
    expect(store.get(messagesAtomFamily(sessionId))).toEqual([previous, user, saved]);
  });

  it('retains a complete live answer until its persisted replacement is ready', async () => {
    const store = createStore();
    const client = makeClient();
    const user = { id: 'u', role: 'user' as const, content: 'question', timestamp: 1 };
    const live = { id: 'live', role: 'assistant' as const, content: 'answer', timestamp: 2 };
    const saved = { ...live, timestamp: 3 };
    store.set(messagesAtomFamily('completion'), [user, live]);
    store.set(answerExpansionAtomFamily('completion'), { live: false });
    let reads = 0;
    client.kernel.getMessages = async () => {
      reads += 1;
      expect(store.get(messagesAtomFamily('completion'))).toEqual([user, live]);
      return { ok: true, data: reads < 3 ? [user] : [user, saved] };
    };
    await store.set(loadMessagesAtom, client, 'completion', 2);
    expect(reads).toBe(3);
    expect(store.get(messagesAtomFamily('completion'))).toEqual([user, saved]);
    expect(store.get(answerExpansionAtomFamily('completion'))).toEqual({ live: false });
  });

  it('does not erase a complete answer if persistence stays behind the refresh deadline', async () => {
    const store = createStore();
    const client = makeClient();
    const live = { id: 'live', role: 'assistant' as const, content: 'answer', timestamp: 2 };
    store.set(messagesAtomFamily('delayed'), [live]);
    client.kernel.getMessages = async () => ({ ok: true, data: [] });
    await store.set(loadMessagesAtom, client, 'delayed', 1);
    expect(store.get(messagesAtomFamily('delayed'))).toEqual([live]);
  });
  beforeEach(() => {
    sessionCounter = 0;
    savedSessions = [];
    savedMessages = {};
  });

  it('hydrates sessions from the kernel and activates the first one', async () => {
    const store = createStore();
    savedSessions = [makeSession('Session A')];

    await store.set(hydrateSessionsAtom, makeClient());

    expect(store.get(sessionsAtom)).toHaveLength(1);
    expect(store.get(activeSessionIdAtom)).toBe('s1');
    expect(store.get(sessionsAtom)[0]).toMatchObject({ title: 'Session A', messageCount: 0 });
  });

  it('hides internal research sessions while preserving user sessions', async () => {
    const store = createStore();
    savedSessions = [makeSession('Research'), makeSession('__trail_internal_research__'), makeSession('Session A')];

    await store.set(hydrateSessionsAtom, makeClient());

    expect(store.get(sessionsAtom)).toHaveLength(1);
    expect(store.get(sessionsAtom)[0].title).toBe('Session A');
    expect(store.get(activeSessionIdAtom)).toBe('s3');
  });

  it('creates a session through the kernel and activates it', async () => {
    const store = createStore();
    const client = makeClient();

    await store.set(createSessionAtom, client, 'Portfolio Review');

    expect(store.get(sessionsAtom)).toHaveLength(1);
    expect(store.get(activeSessionIdAtom)).toBe('s1');
    expect(store.get(sessionsAtom)[0].title).toBe('Portfolio Review');
  });

  it('blocks session changes and creation while a response is generating', async () => {
    const store = createStore();
    const client = makeClient();
    await store.set(createSessionAtom, client, 'First');
    store.set(sessionInteractionLockedAtom, true);
    store.set(activeSessionIdAtom, 'other');
    expect(store.get(activeSessionIdAtom)).toBe('s1');
    expect(await store.set(createSessionAtom, client, 'Second')).toBeNull();
    expect(savedSessions).toHaveLength(1);
    store.set(sessionInteractionLockedAtom, false);
    await store.set(createSessionAtom, client, 'Second');
    expect(store.get(activeSessionIdAtom)).toBe('s2');
  });

  it('keeps drafts separate while switching conversations', () => {
    const store = createStore();
    store.set(sessionDraftAtomFamily('first'), 'My draft');
    store.set(sessionDraftAtomFamily('second'), 'Another draft');
    store.set(activeSessionIdAtom, 'second');
    expect(store.get(sessionDraftAtomFamily('first'))).toBe('My draft');
    expect(store.get(sessionDraftAtomFamily('second'))).toBe('Another draft');
  });

  it('renames without switching conversations or replacing live message metadata', async () => {
    const store = createStore();
    const client = makeClient();
    await store.set(createSessionAtom, client, 'Original');
    await store.set(createSessionAtom, client, 'Other');
    store.set(sessionsAtom, (sessions) => sessions.map((session) => session.id === 's1'
      ? { ...session, status: 'running', messageCount: 7 } : session));
    expect(await store.set(renameSessionAtom, client, 's1', '  财报分析  ')).toBe(true);
    expect(store.get(activeSessionIdAtom)).toBe('s2');
    expect(store.get(sessionsAtom)[0]).toMatchObject({ title: '财报分析', messageCount: 7, status: 'running' });
    const restarted = createStore();
    await restarted.set(hydrateSessionsAtom, client);
    expect(restarted.get(sessionsAtom)[0].title).toBe('财报分析');
  });

  it('keeps the existing name when persistence fails', async () => {
    const store = createStore();
    const client = makeClient();
    await store.set(createSessionAtom, client, 'Original');
    client.kernel.renameSession = async () => ({ ok: false, error: { code: 'TEST', message: 'write failed' } });
    expect(await store.set(renameSessionAtom, client, 's1', 'Changed')).toBe(false);
    expect(store.get(sessionsAtom)[0].title).toBe('Original');
  });

  it('loads messages for the active session lazily from the kernel', async () => {
    const store = createStore();
    savedSessions = [makeSession('Session A')];
    savedMessages = {
      s1: [{ id: 'm1', role: 'user', content: 'AAPL.US quote', timestamp: 1000 }],
    };
    const client = makeClient();

    await store.set(hydrateSessionsAtom, client);
    await store.set(loadMessagesAtom, client, 's1');

    expect(store.get(activeMessagesAtom)).toHaveLength(1);
    expect(store.get(activeMessagesAtom)[0]).toMatchObject({
      id: 'm1',
      content: 'AAPL.US quote',
    });
  });

  it('keeps per-session message caches isolated', async () => {
    const store = createStore();
    savedSessions = [makeSession('A'), makeSession('B')];
    savedMessages = {
      s1: [{ id: 'm1', role: 'user', content: 'from A', timestamp: 1000 }],
      s2: [{ id: 'm2', role: 'user', content: 'from B', timestamp: 1000 }],
    };
    const client = makeClient();

    await store.set(hydrateSessionsAtom, client);
    await store.set(loadMessagesAtom, client, 's1');
    await store.set(loadMessagesAtom, client, 's2');

    expect(store.get(messagesAtomFamily('s1'))[0].content).toBe('from A');
    expect(store.get(messagesAtomFamily('s2'))[0].content).toBe('from B');
  });

  it('isolates out-of-order history reads across rapid switches and confirmed deletions', async () => {
    const store = createStore();
    const client = makeClient();
    savedSessions = Array.from({ length: 24 }, (_, index) => makeSession(`Chat ${index}`));
    await store.set(hydrateSessionsAtom, client);
    const ids = savedSessions.map(({ id }) => id);
    type Result = Awaited<ReturnType<typeof client.kernel.getMessages>>;
    const reads = new Map(ids.map(id => [id, Promise.withResolvers<Result>()]));
    client.kernel.getMessages = id => reads.get(id)!.promise;
    const pending = ids.map(id => {
      store.set(activeSessionIdAtom, id);
      return store.set(loadMessagesAtom, client, id);
    });

    const removed = ids.filter((_, index) => index % 3 === 0);
    for (const id of removed) await store.set(deleteSessionAtom, client, id);
    for (const id of [...ids].reverse()) {
      if (id === 's1' || id === 's2') reads.get(id)!.reject(new Error('offline'));
      else reads.get(id)!.resolve({ ok: true, data: [{ id: 'shared', role: 'user', content: id, timestamp: 1 }] });
    }
    await Promise.all(pending);

    expect(store.get(activeMessagesAtom).map(message => message.content)).toEqual(['s24']);
    for (const id of ids) {
      const loaded = !removed.includes(id) && id !== 's2';
      expect(store.get(messagesAtomFamily(id)).map(message => message.content)).toEqual(loaded ? [id] : []);
      expect(store.get(loadedSessionIdsAtom).has(id)).toBe(loaded);
    }
    expect(store.get(failedHistoryAtom)).toEqual(new Set(['s2']));
    await store.set(deleteSessionAtom, client, 's2');
    await store.set(deleteSessionAtom, client, 's3');
    expect(store.get(failedHistoryAtom).size).toBe(0);
    expect(store.get(loadedSessionIdsAtom).has('s3')).toBe(false);
    expect(store.get(loadedSessionIdsAtom).has('s24')).toBe(true);
  });

  it('reuses only an empty, unnamed session without a draft', async () => {
    const store = createStore();
    const client = makeClient();
    savedSessions = [makeSession('New Session'), makeSession('Named'), makeSession('New Session')];
    await store.set(hydrateSessionsAtom, client);
    store.set(sessionDraftAtomFamily('s1'), 'unsent');
    expect((await store.set(newFocusSessionAtom, client))?.id).toBe('s3');
    expect((await store.set(newFocusSessionAtom, client))?.id).toBe('s3');
    expect(savedSessions.length).toBe(3);
    expect(store.get(sessionDraftAtomFamily('s1'))).toBe('unsent');
  });

  it('defers destructive IPC, restores on failure and never deletes an undone chat', async () => {
    const store = createStore();
    const client = makeClient();
    savedSessions = [makeSession('One'), makeSession('Two'), makeSession('Three')];
    await store.set(hydrateSessionsAtom, client);
    store.set(sessionDraftAtomFamily('s1'), 'unsent');
    const original = globalThis.setTimeout;
    const release: Array<() => void> = [];
    const deleted: string[] = [];
    client.kernel.deleteSession = async id => {
      deleted.push(id);
      return id === 's2' ? { ok: false, error: { code: 'OFFLINE', message: 'Offline' } } : { ok: true, data: undefined };
    };
    const requests: Promise<void>[] = [];
    try {
      globalThis.setTimeout = ((fn: () => void, duration: number) => {
        expect(duration).toBe(10_000);
        release.push(fn);
        return 1;
      }) as unknown as typeof setTimeout;
      for (const session of savedSessions) requests.push(store.set(deferDeleteAtom, client, session.id));
    } finally { globalThis.setTimeout = original; }
    expect(store.get(activeSessionIdAtom)).toBeNull();
    expect(store.get(sessionsAtom)).toEqual([]);
    expect(deleted).toEqual([]);
    store.set(restoreSessionAtom, store.get(pendingRemovalsAtom)[0]);
    expect(store.get(activeSessionIdAtom)).toBe('s1');
    release.forEach(resolve => resolve());
    await Promise.all(requests);
    expect(deleted).toEqual(['s2', 's3']);
    expect(store.get(deleteFailedAtom)).toBe(true);
    expect(store.get(sessionsAtom).map(session => session.id).sort()).toEqual(['s1', 's2']);
    expect(store.get(sessionDraftAtomFamily('s1'))).toBe('unsent');
    expect(store.get(pendingRemovalsAtom)).toHaveLength(0);
  });
});
