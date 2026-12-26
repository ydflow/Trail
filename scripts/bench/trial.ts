interface Trial {
  symbol: string;
  strategyId: string;
  status: string;
  fetchMs: number | null;
  planned: string[];
  traces: Array<{ capabilityId: string; status: string }>;
  semanticPayloadsValid: boolean;
  sourceAttributionValid: boolean;
  evidenceCount: number;
  synthesisInput?: { plannedCapabilities: string[]; bundleCapabilityIds: string[] };
}

function complete(row: Trial) {
  const plan = new Set(row.planned);
  const covers = (ids?: string[]) => ids?.length === plan.size && new Set(ids).size === plan.size
    && ids.every(id => plan.has(id));
  return row.status === 'completed' && row.fetchMs !== null && row.fetchMs > 0 && Number.isFinite(row.fetchMs)
    && row.sourceAttributionValid === true && row.semanticPayloadsValid === true
    && plan.size > 0 && plan.size === row.planned.length && row.evidenceCount === plan.size
    && row.traces.every(t => t.status === 'success') && covers(row.traces.map(t => t.capabilityId))
    && covers(row.synthesisInput?.plannedCapabilities) && covers(row.synthesisInput?.bundleCapabilityIds);
}

export function eligiblePair(a?: Trial, b?: Trial): boolean {
  return !!a && !!b && a.symbol === b.symbol && a.strategyId === b.strategyId
    && complete(a) && complete(b) && a.planned.length === b.planned.length
    && a.planned.every((id, i) => id === b.planned[i]);
}
