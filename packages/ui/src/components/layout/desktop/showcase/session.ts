import { atom } from 'jotai';
import type { DesktopPage } from '../../../../atoms/workspaceAtoms';
import type { Screen, Session } from './controls';
import { newMarketState } from './marketData';

export const firstQuestion = '合同负债下降，能说明终端需求走弱吗？';
export const entryPoints: Partial<Record<DesktopPage, Screen>> = {
  entry: 'entry', discover: 'discover', archive: 'archive', tasks: 'run',
  graph: 'graph', thesis: 'rev', portfolio: 'holding', methods: 'learning',
  evaluation: 'evals', lab: 'lab', compare: 'compare',
};
export type Slide = Exclude<Screen, 'desk'>;
export const tourStart = atom<Slide | undefined>(undefined);
export const newSession = (): Session => ({
  market: newMarketState(), run: undefined,
  question: firstQuestion, depth: '争议深研', company: '贵州茅台',
  savedMethod: false, tracking: false, values: {},
});
// Each renderer has its own in-memory case. No preferences, account or report writes.
export const tourSession = atom(() => newSession());
export function pendingReviews(state: Session) {
  return [0, 1].filter(i => !state.values['savedDecision' + i]).length;
}
export const openTour = atom(null, (get, set, page: Slide, company?: string) => {
  if (company) get(tourSession).company = company;
  set(tourStart, page);
});
