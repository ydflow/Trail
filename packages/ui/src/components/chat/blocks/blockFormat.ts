import type { AnswerBlockUnit } from '@finagent/core';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercent,
  formatPercentRatio,
} from '@finagent/i18n';

/**
 * Map a canonical block unit to the repo-wide locale formatters. `percent`
 * values are already ×100 (1.23 → "1.23%"); `ratio` values are 0..1.
 */
export function formatBlockValue(value: number, unit: AnswerBlockUnit, currency?: string): string {
  switch (unit) {
    case 'price':
      return formatCurrency(value, currency);
    case 'percent':
      return formatPercent(value);
    case 'ratio':
      return formatPercentRatio(value);
    case 'count':
      return formatNumber(value);
  }
}

/**
 * Signed variant for change deltas (price/percent units only).
 *
 * `formatPercent` is the repo's *signed* percent formatter — it already prefixes
 * a `+` for gains and `Intl` renders the `-` for losses. Formatting the
 * magnitude through it and adding a second sign here produced `++1.5%` for a
 * gain and `−+1.5%` for a loss in the metric grid. Render the magnitude as a
 * ratio instead so the sign is applied exactly once.
 */
export function formatBlockChange(value: number, unit: AnswerBlockUnit, currency?: string): string {
  const magnitude = Math.abs(value);
  const formatted =
    unit === 'percent'
      ? formatPercentRatio(magnitude / 100)
      : formatBlockValue(magnitude, unit, currency);
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatted}`;
}

/**
 * Epoch used to display an ISO 8601 string in local time; invalid → NaN.
 *
 * `Date.parse` reads a bare `YYYY-MM-DD` as UTC midnight, which is still the
 * previous day west of UTC. Such a value names a calendar day, so move it to
 * local midnight of that day. Strings with a time are instants and stay as is.
 */
function parseIsoForDisplay(iso: string): number {
  const epoch = Date.parse(iso);
  if (!Number.isFinite(epoch) || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return epoch;
  const utc = new Date(epoch);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate()).getTime();
}

/** Format an ISO 8601 string through the locale date layer; invalid → em dash. */
export function formatIsoDate(iso: string | undefined): string {
  if (!iso) return '—';
  const epoch = parseIsoForDisplay(iso);
  if (!Number.isFinite(epoch)) return '—';
  return formatDate(epoch);
}

/** Compact axis label (e.g. "09-01" style) for chart x positions. */
export function formatIsoAxisTick(iso: string): string {
  const epoch = parseIsoForDisplay(iso);
  if (!Number.isFinite(epoch)) return iso.slice(0, 10);
  const date = new Date(epoch);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}-${day}`;
}
