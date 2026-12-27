import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { EVALUATION_METRICS, type EvaluationBaseline, type EvaluationMetricId } from '../../packages/core/src/evaluation.ts';

const metricIds = new Set<string>(EVALUATION_METRICS.map(metric => metric.id));

function scores(data: unknown): data is Partial<Record<EvaluationMetricId, number>> {
  return !!data && typeof data === 'object' && !Array.isArray(data) &&
    Object.entries(data).every(([key, value]) => metricIds.has(key) &&
      typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1);
}

export function parseCommittedBaseline(id: string, raw: unknown): EvaluationBaseline | undefined {
  if (!raw || typeof raw !== 'object') return;
  const { datasetId, datasetVersion, gitSha, createdAt, metrics, thresholds = {} } = raw as Record<string, unknown>;
  if (id !== datasetId || !/^[a-zA-Z0-9][\w.-]*$/.test(id) ||
    typeof datasetVersion !== 'string' || !datasetVersion.trim() ||
    (gitSha != null && (typeof gitSha !== 'string' || !/^[0-9a-f]{7,64}$/i.test(gitSha))) ||
    typeof createdAt !== 'number' || !Number.isSafeInteger(createdAt) || createdAt < 1e12 || createdAt > 8.64e15 ||
    !scores(metrics) || !Object.keys(metrics).length || !scores(thresholds)) return;
  return {
    id, name: id, datasetId, datasetVersion, gitSha: gitSha ?? '', createdAt,
    experimentId: id, metrics, thresholds,
  };
}

export async function loadCommittedBaseline(id: string) {
  if (!/^[a-zA-Z0-9][\w.-]*$/.test(id)) return;
  try {
    return parseCommittedBaseline(id,
      JSON.parse(await readFile(join(import.meta.dir, 'ci-baselines', id + '.json'), 'utf8')));
  } catch {
    return undefined;
  }
}
