import type { Screen } from '../controls';
import { EntryView } from './EntryView';
import { RunView } from './RunView';
import { ReportView } from './ReportView';
import { RevView } from './RevView';
import { StockView } from './StockView';
import { PlanView } from './PlanView';
import { DebateView } from './DebateView';
import { AuditView } from './AuditView';
import { LearningView } from './LearningView';
import { EvalsView } from './EvalsView';
import { ReleaseView } from './ReleaseView';
import { ArchiveView } from './ArchiveView';
import { HoldingView } from './HoldingView';
import { DiscoverView } from './DiscoverView';
import { GuardView } from './GuardView';
import { GraphView } from './GraphView';
import { CompareView } from './CompareView';
import { RolesView } from './RolesView';
import { WatchView } from './WatchView';
import { TraceView } from './TraceView';
import { ProbeView } from './ProbeView';
import { LabView } from './LabView';
import { CombosView } from './CombosView';
import { CovView } from './CovView';

export const views = {
  entry: EntryView,
  run: RunView,
  report: ReportView,
  rev: RevView,
  stock: StockView,
  plan: PlanView,
  debate: DebateView,
  audit: AuditView,
  learning: LearningView,
  evals: EvalsView,
  release: ReleaseView,
  archive: ArchiveView,
  holding: HoldingView,
  discover: DiscoverView,
  guard: GuardView,
  graph: GraphView,
  compare: CompareView,
  roles: RolesView,
  watch: WatchView,
  trace: TraceView,
  probe: ProbeView,
  lab: LabView,
  combos: CombosView,
  cov: CovView,
} satisfies Record<Exclude<Screen, 'desk'>, () => React.ReactNode>;
