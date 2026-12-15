import type { FilingReference } from './filings.ts';
import type { ReviewEntry } from './review.ts';

export interface TrackingSpec {
  reportId: string;
  key: string;
  field: 'balance' | 'advance' | 'deadline' | 'method';
  direction: 'changed' | 'up' | 'down';
  threshold: number;
  cadence: 'arrival' | 'day' | 'week';
  scope: 'local' | 'authorized';
  days: number;
  desktop: boolean;
}
export interface TrackingRule extends TrackingSpec {
  id: string;
  symbol: string;
  state: 'draft' | 'active' | 'paused' | 'cancelled' | 'expired';
  expires: number;
  checked?: number;
  unavailable?: boolean;
}
export interface DisclosurePoint {
  ref: FilingReference;
  version: string;
  page: number;
  published: string;
  period?: string;
  value: string;
  unit: string;
}
export interface DisclosureEvent {
  id: string;
  ruleId: string;
  reportId: string;
  key: string;
  field: TrackingSpec['field'];
  symbol: string;
  at: number;
  previous?: DisclosurePoint;
  next?: DisclosurePoint;
  delivery: 'desktop' | 'inbox';
  decision?: ReviewEntry;
}
export interface TrackingTrial {
  from?: number | string;
  to?: number | string;
  result: 'hit' | 'duplicate' | 'unrelated' | 'outside';
}
export type TrackingCommand =
  | { action: 'list' | 'scan' }
  | { action: 'trial'; spec: TrackingSpec }
  | { action: 'parse'; text: string }
  | { action: 'draft' | 'activate'; spec: TrackingSpec; id?: string }
  | { action: 'pause' | 'resume' | 'cancel'; id: string }
  | { action: 'decide'; id: string; reason: string; text?: string };

export interface TrackingResult {
  rules: TrackingRule[];
  events: DisclosureEvent[];
  trial?: TrackingTrial[];
  parsed?: Partial<TrackingSpec>;
}
