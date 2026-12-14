import type { ResearchDiff, ResearchDiffRequest } from '@finagent/core';
import { unwrapIpcResult } from '../client/unwrap';

/** A legacy host may ignore version IDs and return its latest diff. Never render that for another pair. */
export async function loadResearchDiff(input: ResearchDiffRequest): Promise<ResearchDiff | undefined> {
  const { research } = (window as { electronAPI?: {
    research?: { getDiff?: (request: ResearchDiffRequest) => Promise<unknown> };
  } }).electronAPI ?? {};
  try {
    const diff = unwrapIpcResult<ResearchDiff | undefined>(await research?.getDiff?.(input));
    if (!diff || diff.symbol !== input.symbol) return;
    if (input.currentReportId && (diff.currentReportId !== input.currentReportId ||
      diff.previousReportId !== input.previousReportId)) return;
    return diff;
  } catch {
    return undefined;
  }
}
