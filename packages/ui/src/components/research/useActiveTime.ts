import { useEffect, useState } from 'react';
import type { ResearchRunSummary } from '@finagent/core';

// Queueing and consent can take hours. Only advance a checkpoint that was
// written by the worker itself, never one recorded while waiting to resume.
function activeSince(run?: ResearchRunSummary) {
  const event = run?.events?.at(-1);
  if (!run?.usage || !event) return;
  if (run.status === 'synthesizing' && event.type === 'synthesis') return event.at;
  if (run.status === 'fetching' && ['dispatch', 'step', 'pause_requested'].includes(event.type)) return event.at;
}

export function activeElapsed(run: ResearchRunSummary | undefined, now: number) {
  const saved = run?.usage?.wallClockMs;
  const since = activeSince(run);
  return saved == null || since == null ? saved : saved + Math.max(0, now - since);
}

/** Display only. Exports, budgets and recovery use the persisted usage. */
export function useActiveTime(run?: ResearchRunSummary) {
  const [now, setNow] = useState(Date.now);
  const since = activeSince(run);
  useEffect(() => {
    if (since == null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [since]);
  return activeElapsed(run, now);
}
