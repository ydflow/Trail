import type { DecisionLedger, FilingQuery, RetrievalTrace } from '@finagent/core';
import type { FilingSource } from '../filings/facts.ts';
import { createCodeError } from '../agent/errors.ts';
import { compareProbes } from './probe.ts';
import { retrieve, type RetrievalOptions } from '../retrieval/path.ts';
import type { ResearchCheckpoint } from './checkpoint.ts';

/** Only the in-process replay runner injects a frozen ranker and an ablation. */
export interface ReplaySearch {
  rankerId: string;
  decide: NonNullable<RetrievalOptions['decide']>;
  fixtureRank?: RetrievalOptions['fixtureRank'];
  omitProbes: boolean;
  /** Lab-only ablation. Not accepted from a production request or checkpoint. */
  lanes?: ('A' | 'B')[];
}

export async function runFilingSearch(cp: ResearchCheckpoint, query: FilingQuery, files: FilingSource[],
  checkpoint: (mutate: () => void) => Promise<void>, read: () => Promise<FilingSource[]>,
  signal?: AbortSignal, authorize?: () => Promise<import('@finagent/core').MethodRecipe['target']>,
  replay?: ReplaySearch, decide?: RetrievalOptions['decide']): Promise<RetrievalTrace> {
  const pinned = cp.summary.plan?.methodPin;
  if (pinned && !authorize) throw createCodeError('RESEARCH_PLAN_CHANGED', 'Method access required.');
  // A retry of individual failed tools must not initiate another adjustment.
  const decision = cp.localOnly || cp.retriedFrom ? undefined : cp.summary.plan?.request.options?.decision;
  const ledger: DecisionLedger = cp.decisions ?? { steps: [] };
  const { limits, usage } = cp.budget;
  const available = (limits.searchIterations ?? Infinity) - usage.searchIterations + ledger.steps.length;
  const limit = Math.min(available, decision === 'multi' ? 3 : 1);
  const validate = async () => {
    if (pinned) await authorize!();
    const current = await read();
    if (!files.length || files.length !== query.documentIds.length ||
        files.some(f => !current.some(c => c.document.id === f.document.id && c.version === f.version))) {
      throw createCodeError('FILING_DENIED', 'The selected originals changed. Review the plan again.');
    }
  };
  if (decision && limit < 1) throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'No filing search budget.');
  const options: RetrievalOptions = {
    signal, validate, decide,
    ...(replay && { decide: replay.decide, rankerId: replay.rankerId, fixtureRank: replay.fixtureRank }),
    persist: (step, starting) => checkpoint(() => {
      if (starting) {
        if (step.called && cp.budget.usage.modelCalls >= (limits.modelCalls ?? Infinity) - 1) {
          throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Reserve one call for synthesis.');
        }
        cp.budget.usage.searchIterations++;
        if (step.called) cp.budget.usage.modelCalls++;
      }
      cp.decisions = ledger;
      cp.summary.decisionProgress = { lane: step.lane, rounds: ledger.steps.length,
        calls: ledger.steps.filter(s => s.called).length, active: step.state === 'pending' };
    }),
  };
  const result = await retrieve({ ...query, decision }, files, { ...options, ledger, limit });
  const request = cp.summary.plan?.request;
  // The preview reserves the two additional calls and all configured roles.
  const probe = !replay?.omitProbes && decision && request?.options?.probe ? await compareProbes(query, files, result, request.filingRefs ?? [],
    { ...options, ledger, lanes: replay?.lanes, limit: Math.min(available, limit + 2), target: pinned ? await authorize!() : undefined }) : undefined;
  const method = result.path?.method === 'multi' ? 'sag2-v1'
    : result.path?.method === 'single' ? 'decision-v1' : 'fts5-bm25-v1';
  const elapsedMs = result.elapsedMs + (probe?.branches.reduce((n, b) => n + b.elapsedMs, 0) ?? 0);
  return { method, elapsedMs, ...(probe && { probe }), matches: result.hits.map(h => h.ref),
    ...(decision && { decisions: ledger }) };
}
