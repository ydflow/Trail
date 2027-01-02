/**
 * Fixed-precision sign formatting for the quote surfaces.
 *
 * These views print a fixed number of decimals so price/percent columns line
 * up, so they keep their own number text instead of the locale formatters in
 * `@finagent/i18n`. The sign rule is shared here: a value that rounds to zero
 * is printed as `0.00` — no `+`, and no `-` left over from a negative value
 * smaller than the printed precision (#777). Gains keep an explicit `+`.
 *
 * A value that is not finite (`NaN`, `±Infinity`) is missing data, not a
 * move: it prints the same `—` as the money and percent formatters, with no
 * sign and no `%` (#809).
 */

export interface FixedFormatOptions {
  /** Printed decimals; the zero test runs on the rounded text. */
  fractionDigits?: number;
  /** Append `%` (the value is already ×100, matching the repo convention). */
  percent?: boolean;
  /** Prefix `+` for gains. */
  signed?: boolean;
}

export function formatFixed(
  value: number,
  { fractionDigits = 2, percent = false, signed = false }: FixedFormatOptions = {}
): string {
  if (!Number.isFinite(value)) return '—';
  const text = value.toFixed(fractionDigits);
  const isZero = Number(text) === 0;
  const body = isZero ? text.replace('-', '') : text;
  const sign = signed && !isZero && value > 0 ? '+' : '';
  return `${sign}${body}${percent ? '%' : ''}`;
}
