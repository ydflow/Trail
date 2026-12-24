import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { FilingCommand, FilingMetadata } from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';

export function reject(code = 'FILING_INVALID'): never {
  throw createCodeError(code, 'Unable to access the selected filing.');
}
export function safeCode(error: unknown) {
  const code = (error as {code?: string})?.code ?? (error instanceof Error ? error.message : '');
  return typeof code === 'string' && /^FILING_[A-Z_]{1,40}$/.test(code) ? code : 'FILING_IO';
}

export const identifier = Type.String({ pattern: '^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$' });
export const segmentId = Type.String({ pattern: '^[a-zA-Z0-9_.:-]{1,96}$' });
export const stock = Type.String({ pattern: '^[0-9]{6}[.](SH|SZ)$' });
const page = Type.Integer({ minimum: 1, maximum: 99999 });
export const cutoffMs = Type.Optional(Type.Integer({ minimum: 0, maximum: 8640000000000000 }));
const text = (maxLength: number) => Type.String({ minLength: 1, maxLength });
const fraction = Type.Number({ minimum: 0, maximum: 1 });
const strict = { additionalProperties: false };
const scope = { symbol: stock, documentId: identifier, cutoffMs };
export const queryText = Type.String({ minLength: 1, maxLength: 2000, pattern: '\\S' });
export const decisionRoute = Type.Optional(Type.Object({
  provider: Type.String({ pattern: '^[a-z]{2,24}$' }),
  model: Type.String({ pattern: '^[a-zA-Z0-9_./:-]{1,96}$' }),
  origin: Type.String({ pattern: '^https://[a-z0-9.:-]{1,253}$' }),
  revision: identifier,
}, strict));
const searchSchema = Type.Object({
  decisionRoute,
  decision: Type.Optional(Type.Union([Type.Literal('single'), Type.Literal('multi')])),
  symbol: stock, query: queryText, cutoffMs,
  documentIds: Type.Array(identifier, { minItems: 1, maxItems: 12, uniqueItems: true }),
}, strict);
export function validateSearch(input: unknown) {
  if (!Value.Check(searchSchema, input) || (input.decisionRoute && !input.decision)) reject();
  return input;
}
const schema = Type.Union([
  Type.Object({ action: Type.Literal('release'), tickets: Type.Array(identifier, { maxItems: 48 }) }, strict),
  Type.Object({ action: Type.Literal('import'), ticket: identifier, symbol: stock,
    period: text(10), published: text(19) }, strict),
  Type.Object({ action: Type.Literal('list'), symbol: stock, cutoffMs }, strict),
  Type.Object({ action: Type.Union([Type.Literal('retry'), Type.Literal('cancel')]), jobId: identifier }, strict),
  Type.Object({ action: Type.Literal('open'), ...scope, page: Type.Optional(page),
    segmentId: Type.Optional(segmentId), includeBytes: Type.Optional(Type.Boolean()) }, strict),
  Type.Object({ action: Type.Literal('correct'), ...scope, page, printedPage: Type.Optional(page),
    unit: Type.Optional(text(32)), text: text(4000),
    bounds: Type.Object({ x: fraction, y: fraction, width: fraction, height: fraction }, strict) }, strict),
  Type.Object({ action: Type.Literal('delete'), symbol: stock, documentId: identifier }, strict),
]);

export function validateCommand(input: unknown): Exclude<FilingCommand, { action: 'pick' }> {
  if (!Value.Check(schema, input)) reject();
  if (input.action === 'correct') {
    const { x, y, width, height } = input.bounds;
    if (!width || !height || x + width > 1 || y + height > 1 || !input.text.trim()) reject();
  }
  return input;
}

function day(value: string) {
  const ms = Date.parse(value + 'T00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

// Keep date-only disclosures out of intraday snapshots until the day is over.
export function visibleFrom(time: string) {
  return Date.parse(time + (time.length === 10 ? 'T23:59:59.999' : '') + '+08:00');
}
export function validateMetadata({ symbol, period, published }: FilingMetadata) {
  const date = published.slice(0, 10);
  if (!Value.Check(stock, symbol) || !day(date) ||
      !/^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?)?$/.test(published) ||
      (period !== undefined && (!day(period) || period > date)) ||
      Date.parse(published + (published.length === 10 ? 'T00:00' : '') + '+08:00') > Date.now()) reject();
}
