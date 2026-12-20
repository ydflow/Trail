import { atom } from 'jotai';
import type { WorkspaceContext } from '@finagent/core';
import type { FinagentClient } from '../client';
import { activeSessionIdAtom, followUpsAtomFamily, sessionInteractionLockedAtom } from './sessionAtoms';
import { lastRunSummaryAtom, pendingRunContextAtom } from './runAtoms';
import { assistantContextAtom, focusContextAtom, sameContext } from './assistantAtoms';

export const sendFailureAtom = atom<{ sessionId: string; text: string; context: WorkspaceContext; message: string } | null>(null);

type Request = {
  client: FinagentClient; sessionId: string; text: string; context: WorkspaceContext;
  queuedId?: string; after?: string;
};

// Recheck the active session and the precise evidence selection when dispatching,
// including after a terminal event while the previous run is still being saved.
export const sendQuestionAtom = atom(null, async (get, set, request: Request) => {
  const { client, sessionId, text, context, queuedId, after } = request;
  const queue = followUpsAtomFamily(sessionId);
  const current = () => get(activeSessionIdAtom) === sessionId && sameContext(context, get(after ? focusContextAtom : assistantContextAtom))
    && (!queuedId || (get(queue).items[0]?.id === queuedId && get(queue).items[0]?.text === text
      && (!after || (get(queue).after === after && get(lastRunSummaryAtom)?.runId === after
        && get(lastRunSummaryAtom)?.status === 'completed'))));
  if (!text.trim() || get(sessionInteractionLockedAtom) || !current()) return false;
  set(sendFailureAtom, null);
  const pending = { sessionId, text, context, queuedId };
  set(pendingRunContextAtom, pending);
  set(sessionInteractionLockedAtom, true);
  for (let attempt = 0; ; attempt++) {
    const result = await client.kernel.startRun(sessionId, text, context).catch((error: unknown) => ({
      ok: false as const, error: { code: 'SEND_FAILED', message: error instanceof Error ? error.message : String(error) },
    }));
    if (result.ok || get(pendingRunContextAtom) !== pending) return true;
    // RUN_IN_PROGRESS is rejected before a message is created. Never retry
    // ambiguous transport failures, which could duplicate an accepted request.
    if (after && result.error.code === 'RUN_IN_PROGRESS' && attempt < 3) {
      await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
      if (current()) continue;
    }
    set(pendingRunContextAtom, null);
    set(sessionInteractionLockedAtom, false);
    if (queuedId) set(queue, value => ({ ...value, after: null }));
    set(sendFailureAtom, { sessionId, text, context, message: result.error.message });
    return false;
  }
});
