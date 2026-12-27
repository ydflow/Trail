interface Trial {
  symbol: string;
  strategyId: string;
  status: string;
  fetchMs: number | null;
  planned: string[];
  traces: Array<{ capabilityId: string; status: string; payloadValid?: boolean }>;
  semanticPayloadsValid: boolean;
  sourceAttributionValid: boolean;
  evidenceCount: number;
  synthesisInput?: { plannedCapabilities: string[]; bundleCapabilityIds: string[] };
}

function complete(row: Trial) {
  if (typeof row.symbol !== 'string' || !row.symbol.trim() ||
      typeof row.strategyId !== 'string' || !row.strategyId.trim()) return false;
  const plan = new Set(row.planned);
  const covers = (ids?: string[]) => Array.isArray(ids) && ids.length === plan.size && new Set(ids).size === plan.size
    && ids.every(id => plan.has(id));
  return row.status === 'completed' && row.fetchMs !== null && row.fetchMs > 0 && Number.isFinite(row.fetchMs)
    && row.sourceAttributionValid === true && row.semanticPayloadsValid === true
    && plan.size > 0 && plan.size === row.planned.length && row.evidenceCount === plan.size
    && row.traces.every(t => t.status === 'success' && (t.payloadValid === undefined || t.payloadValid === true)) && covers(row.traces.map(t => t.capabilityId))
    && covers(row.synthesisInput?.plannedCapabilities) && covers(row.synthesisInput?.bundleCapabilityIds);
}

export function eligiblePair(a?: Trial, b?: Trial): boolean {
  return !!a && !!b && a.symbol === b.symbol && a.strategyId === b.strategyId
    && complete(a) && complete(b) && a.planned.length === b.planned.length
    && a.planned.every((id, i) => id === b.planned[i]);
}

/** Freeze both clocks at the runner boundary before inspecting or persisting results. */
export async function measureTrial<T>(
  run: (mark: (stage: string) => void) => Promise<T>,
  clock: () => number = () => performance.now(),
) {
  let fetchStart: number | undefined;
  let fetchEnd: number | undefined;
  let result: T | undefined;
  let exception: string | undefined;
  const start = clock();
  try {
    result = await run(stage => {
      if (stage === 'fetching') fetchStart = clock();
      if (stage === 'synthesizing') fetchEnd = clock();
    });
  } catch (error) {
    exception = error instanceof Error ? error.message : String(error);
  }
  const wallMs = clock() - start;
  const fetchMs = fetchStart !== undefined && fetchEnd !== undefined && fetchEnd > fetchStart
    ? fetchEnd - fetchStart : null;
  return { result, exception, fetchMs, wallMs };
}
