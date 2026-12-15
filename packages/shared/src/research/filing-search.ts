import type { DecisionLedger, FilingQuery, RetrievalTrace } from '@finagent/core';
import type { FilingSource } from '../filings/facts.ts';
import { createCodeError } from '../agent/errors.ts';
import { retrieve } from '../retrieval/path.ts';
import type { ResearchCheckpoint } from './checkpoint.ts';

export async function runFilingSearch(cp: ResearchCheckpoint, query: FilingQuery, files: FilingSource[],
  checkpoint: (mutate: () => void) => Promise<void>, read: () => Promise<FilingSource[]>,
  signal?: AbortSignal): Promise<RetrievalTrace> {
  const decision = cp.localOnly ? undefined : cp.summary.plan?.request.options?.decision;
  const ledger: DecisionLedger = cp.decisions ?? { steps: [] };
  const { limits, usage } = cp.budget;
  const available = (limits.searchIterations ?? Infinity) - usage.searchIterations + ledger.steps.length;
  const limit = Math.min(available, decision === 'multi' ? 3 : 1);
  const validate = async () => {
    const current = await read();
    if (!files.length || files.length !== query.documentIds.length ||
        files.some(f => !current.some(c => c.document.id === f.document.id && c.version === f.version))) {
      throw createCodeError('FILING_DENIED', 'The selected originals changed. Review the plan again.');
    }
  };
  if (decision && limit < 1) throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'No filing search budget.');
  const result = await retrieve({ ...query, decision }, files, {
    signal, ledger, limit, validate,
    persist: (step, starting) => checkpoint(() => {
      if (starting) {
        if (step.called && cp.budget.usage.modelCalls >= (limits.modelCalls ?? Infinity) - 1) {
          throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Reserve one call for synthesis.');
        }
        cp.budget.usage.searchIterations++;
        if (step.called) cp.budget.usage.modelCalls++;
      }
      cp.decisions = ledger;
      cp.summary.decisionProgress = { rounds: ledger.steps.length,
        calls: ledger.steps.filter(s => s.called).length, active: step.state === 'pending' };
    }),
  });
  const method = result.path?.method === 'multi' ? 'sag2-v1'
    : result.path?.method === 'single' ? 'decision-v1' : 'fts5-bm25-v1';
  return { method, elapsedMs: result.elapsedMs, matches: result.hits.map(h => h.ref),
    ...(decision && { decisions: ledger }) };
}
