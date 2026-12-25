import type { ErrorLogEntry } from './types.ts';

export interface ErrorLogOptions {
  /** Maximum retained entries; older entries are evicted. Defaults to 50. */
  capacity?: number;
  /** Injectable clock for deterministic tests. Defaults to `Date.now`. */
  now?: () => number;
}

/**
 * A fixed-capacity ring buffer of recent errors (spec §35 "last errors").
 *
 * `push` normalizes each entry (no `undefined` fields) and evicts the oldest
 * once capacity is exceeded. `recent(n)` returns the newest `n` entries,
 * newest first — the order the Diagnostics UI shows them in.
 */
const DEFAULT_CAPACITY = 50;

export class ErrorLog {
  private readonly capacity: number;
  private readonly now: () => number;
  private entries: ErrorLogEntry[] = [];

  constructor(options: ErrorLogOptions = {}) {
    const rawCapacity = options.capacity;
    this.capacity =
      rawCapacity !== undefined && Number.isFinite(rawCapacity)
        ? Math.max(1, Math.floor(rawCapacity))
        : DEFAULT_CAPACITY;
    this.now = options.now ?? Date.now;
  }

  push(entry: {
    at?: number;
    message: string;
    source?: string | null;
    stack?: string | null;
  }): void {
    const normalized: ErrorLogEntry = {
      at: entry.at ?? this.now(),
      source: entry.source ?? null,
      message: entry.message,
      stack: entry.stack ?? null,
    };
    this.entries.push(normalized);
    if (this.entries.length > this.capacity) {
      this.entries = this.entries.slice(this.entries.length - this.capacity);
    }
  }

  /** Most-recent-first snapshot of up to `n` entries. */
  recent(n: number): ErrorLogEntry[] {
    if (!Number.isFinite(n)) return [];
    const count = Math.floor(n);
    if (count < 1) return [];
    return this.entries.slice(-count).reverse();
  }

  clear(): void {
    this.entries = [];
  }

  get size(): number {
    return this.entries.length;
  }
}
