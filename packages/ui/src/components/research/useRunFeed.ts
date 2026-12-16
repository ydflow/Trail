import { useEffect } from 'react';
import { useAtom, useStore } from 'jotai';
import type { ResearchRunSummary } from '@finagent/core';
import { useFinagentClient } from '../../client';
import { loadResearchRuns, loadResearchRun, researchRunsAtom, TERMINAL_RUN_STATUSES } from '../../atoms/researchAtoms';

export function mergeRun(runs: ResearchRunSummary[], run: ResearchRunSummary) {
  const old = runs.find(item => item.id === run.id);
  // Events, control replies and hydration all carry the persisted revision.
  // A late promise must not re-enable an already answered approval.
  if (old?.revision != null && (run.revision == null || old.revision > run.revision)) return runs;
  if (old && (old.symbol !== run.symbol || (old.status in TERMINAL_RUN_STATUSES &&
      old.status !== 'interrupted' && old.status !== 'failed' && !(run.status in TERMINAL_RUN_STATUSES)))) return runs;
  return [run, ...runs.filter(item => item.id !== run.id)].sort((a, b) => b.startedAt - a.startedAt);
}

export function mergeSnapshot(
  current: ResearchRunSummary[], before: Set<ResearchRunSummary>, loaded: ResearchRunSummary[],
) {
  const revisions = new Map(loaded.map(run => [run.id, run.revision ?? -1]));
  return current.filter(run => !before.has(run) || (run.revision ?? -1) > (revisions.get(run.id) ?? Infinity))
    .reduce(mergeRun, loaded);
}

/** Subscribe before reading. A slow initial snapshot must not rewind an event or a new launch. */
export function useRunFeed(symbol: string | null) {
  const { research } = useFinagentClient();
  const store = useStore();
  const [runs, setRuns] = useAtom(researchRunsAtom);
  const active = runs.find(run => run.symbol === symbol && !(run.status in TERMINAL_RUN_STATUSES));
  useEffect(() => {
    let alive = true;
    const unsubscribe = research?.onProgress?.(run => setRuns(current => mergeRun(current, run)));
    const initial = new Set(store.get(researchRunsAtom));
    void loadResearchRuns().then(loaded => {
      if (!alive) return;
      setRuns(current => mergeSnapshot(current, initial, loaded));
    });
    return () => { alive = false; unsubscribe?.(); };
  }, [research, setRuns, store]);

  // Older hosts have no event channel. Never invent progress between snapshots.
  useEffect(() => {
    if (!active || research?.onProgress) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const updated = await loadResearchRun(active.id);
      if (!alive) return;
      if (updated) setRuns(current => mergeRun(current, updated));
      if (!updated || !(updated.status in TERMINAL_RUN_STATUSES)) timer = setTimeout(poll, 900);
    };
    timer = setTimeout(poll, 900);
    return () => { alive = false; clearTimeout(timer); };
  }, [active?.id, research, setRuns]);
  return { runs, setRuns, activeRun: active };
}
