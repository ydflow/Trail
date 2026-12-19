import type { MarketState } from './marketData';

export const screens = [
  'desk', 'entry', 'plan', 'roles', 'run', 'debate', 'report', 'graph', 'rev', 'watch',
  'discover', 'compare', 'stock', 'archive', 'holding', 'audit', 'guard', 'learning',
  'evals', 'release', 'trace', 'probe', 'lab', 'combos', 'cov',
] as const;
export type Screen = typeof screens[number];
export interface Session {
  market: MarketState;
  run?: { question: string; depth: string; settings: Record<string, string> };
  question: string;
  company: string;
  depth: string;
  tracking: boolean;
  savedMethod: boolean;
  // Page-specific choices survive navigation inside the isolated demo.
  values: Record<string, string>;
}
export interface Choice { label: string; run: () => void }
export interface Controls {
  root: HTMLElement;
  page: Screen;
  state: Session;
  go: (page: Screen) => void;
  back: () => void;
  onEscape: (run: () => void) => void;
  // Rebuild the current screen using updated session choices.
  refresh: () => void;
  toast: (text: string) => void;
  // A modal showing text (newlines preserved) and optional actions. Selecting an action closes it first.
  dialog: (title: string, text: string, actions?: Choice[]) => void;
  // Modal with editable text and save/cancel.
  edit: (title: string, value: string, save: (value: string) => void, submit?: string) => void;
  // Select one item in a modal.
  choose: (title: string, items: string[], select: (value: string, index: number) => void) => void;
  // Activate matching controls by mouse or keyboard. Later bindings replace earlier ones.
  bind: (selector: string, run: (element: HTMLElement, index: number) => void, label?: string) => void;
  // Bind one element or route all matching elements.
  on: (element: Element | null | undefined, run: () => void, label?: string) => void;
  route: (selector: string, page: Screen, label?: string) => void;
  // Open the existing inspector for a local statement or review.
  evidence: (key: 'liability' | 'receipts' | 'review') => void;
  // All pending jobs are cancelled on navigation.
  later: (ms: number, run: () => void) => void;
}
