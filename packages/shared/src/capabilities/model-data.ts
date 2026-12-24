import type { CapabilityResult } from '@finagent/core';
import { isRecord } from '../guards.ts';

/** Keep Tushare's two local chart inputs out of model payloads. Never mutate
 * the provider result shared by the cache, evidence archive and local report. */
export function dataForModel(id: string, { data, provenance }: CapabilityResult<unknown>): unknown {
  if (id !== 'company.financials') return data;
  // Historical projections omit the report's source but retain provenance.
  const provider = provenance.providerId ?? provenance.provider;
  function project(report: unknown) {
    if (!isRecord(report) || !isRecord(report.statements) ||
        (report.source !== 'tushare' && provider !== 'tushare')) return report;
    const statements = { ...report.statements };
    for (const [kind, statement] of Object.entries(statements)) {
      if (!isRecord(statement) || !Array.isArray(statement.indicators)) continue;
      const indicators = statement.indicators.map((group: unknown) => {
        if (!isRecord(group) || !Array.isArray(group.accounts)) return group;
        const accounts = group.accounts.filter((account: unknown) => isRecord(account) &&
          account.field !== 'ContractLiabilities' && account.field !== 'CashReceivedFromSales');
        return { ...group, accounts };
      });
      statements[kind] = { ...statement, indicators };
    }
    return { ...report, statements };
  }
  return Array.isArray(data) ? data.map(project) : project(data);
}
