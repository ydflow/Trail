import type { ResearchReport } from '@finagent/core';

/** Translation key of a report's stance, the same in every list and in the report itself. */
export function stanceLabelKey(report: Pick<ResearchReport, 'plan' | 'stance'>): string {
  return report.plan ? 'research.planSynthesis' : `research.stance.${report.stance}`;
}
