import { createHash, randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import {
  isMainlandStockSymbol, matchMethod, type MethodCommand, type MethodOrigin, type MethodRecipe,
  type MethodVersion, type ResearchReport, type ResearchRequestV1,
} from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';
import type { JsonFileStore } from '../storage/json-file-store.ts';
import { withWriteLock } from '../storage/write-lock.ts';

const strict = { additionalProperties: false };
const id = Type.String({ pattern: '^[a-zA-Z0-9_-]{1,160}$' });
const one = (...items: string[]) => Type.Union(items.map(item => Type.Literal(item)));
const recipe = Type.Object({
  trigger: one('demand', 'terms', 'channel'), target: one('settlement', 'revenue'),
  skip: one('numeric', 'confirmed', 'direct'), counter: one('timing', 'mix'),
}, strict);
const origin = Type.Object({
  reportId: id, symbol: Type.String({ pattern: '^[0-9]{6}\\.(SH|SZ)$' }),
  kind: one('probe', 'verdict', 'failure', 'correction'),
  failures: Type.Array(one('missing', 'unavailable', 'withdrawn', 'discarded', 'inconclusive')),
}, strict);
const commands = Type.Union([
  Type.Object({ action: Type.Literal('list') }, strict),
  Type.Object({ action: Type.Literal('extract'), reportId: id, from: one('probe', 'verdict') }, strict),
  Type.Object({ action: Type.Literal('save'), parent: Type.Optional(id), recipe }, strict),
  Type.Object({ action: one('archive', 'revoke', 'delete'), id }, strict),
]);
const ledger = Type.Array(Type.Object({
  id, family: id, parent: Type.Optional(id), version: Type.Integer({ minimum: 1 }), createdAt: Type.Integer(),
  state: one('draft', 'archived', 'expired', 'superseded'), origin: Type.Optional(origin), recipe,
  sourceHash: Type.Optional(Type.String({ pattern: '^[a-f0-9]{64}$' })),
}, strict));
const file = 'research-methods-v1.json';
const invalid = () => createCodeError('INVALID_REQUEST', 'Invalid method or stale version.');
const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
type Entry = MethodVersion & { sourceHash?: string };
type Source = (reportId: string) => Promise<ResearchReport | undefined>;

// Resolve from the verified report. Never persist free text, quotes, amounts, prompts or notes.
function derive(report: ResearchReport, from: 'probe' | 'verdict') {
  const review = report.probeReview;
  const probe = report.retrieval?.probe;
  if (!probe || !review?.before.length || report.verification?.blocked || !isMainlandStockSymbol(report.symbol)) throw invalid();
  const failures: MethodOrigin['failures'] = [];
  if (probe.stop === 'budget' || probe.stop === 'unavailable' ||
    review.results.some(r => r.state !== 'judged')) failures.push('unavailable');
  if (review.results.some(r => !r.useful)) failures.push('missing');
  if (review.open.length) failures.push('inconclusive');
  if (review.withdrawn.length) failures.push('withdrawn');
  if (review.discarded) failures.push('discarded');
  const kind = report.verification?.action === 'correct' || review.discarded || review.withdrawn.length ? 'correction'
    : failures.includes('unavailable') ? 'failure' : from;
  const terms = review.before.includes('terms');
  const demand = review.before.includes('demand');
  const origin: MethodOrigin = { reportId: report.id, symbol: report.symbol, kind, failures };
  const recipe: MethodRecipe = {
    trigger: terms && demand ? 'channel' : terms ? 'terms' : 'demand',
    target: terms || review.open.includes('demand') ? 'settlement' : 'revenue',
    skip: review.termsConfirmed ? 'confirmed' : 'numeric', counter: terms ? 'timing' : 'mix',
  };
  return { recipe, origin, sourceHash: digest([report.id, report.symbol, review, probe.stop, report.verification?.body]) };
}

// Approval is external to the editable store. A renderer or a saved "approved" flag cannot grant it.
export class MethodLibrary {
  constructor(private readonly store: JsonFileStore, private readonly source: Source,
    private readonly approved?: (pin: string) => Promise<boolean>) {}

  private async read() {
    const rows = await this.store.read<Entry[]>(file, []);
    if (!Value.Check(ledger, rows)) throw invalid();
    let dirty = false;
    const sources = new Map<string, Promise<ResearchReport | undefined>>();
    for (const row of rows) {
      if (!row.origin || row.state === 'expired') continue;
      const key = row.origin.reportId;
      if (!sources.has(key)) sources.set(key, this.source(key).catch(() => undefined));
      const report = await sources.get(key);
      try {
        if (report && derive(report, 'probe').sourceHash === row.sourceHash) continue;
      } catch { /* Fail closed if verification or provenance changed. */ }
      row.state = 'expired';
      dirty = true;
    }
    if (dirty) await this.store.write(file, rows);
    return rows;
  }

  command(input: unknown): Promise<MethodVersion[]> {
    if (!Value.Check(commands, input)) throw invalid();
    const cmd = input as MethodCommand;
    return withWriteLock(this.store.resolve(file), async () => {
      let rows = await this.read();
      if (cmd.action === 'save' || cmd.action === 'extract') {
        const parent = cmd.action === 'save' && cmd.parent ? rows.find(r => r.id === cmd.parent) : undefined;
        if (cmd.action === 'save' && cmd.parent && parent?.state !== 'draft') throw invalid();
        let data: Pick<Entry, 'origin' | 'sourceHash' | 'recipe'>;
        if (cmd.action === 'extract') {
          const report = await this.source(cmd.reportId);
          if (!report || report.id !== cmd.reportId) throw invalid();
          data = derive(report, cmd.from);
        } else {
          data = { recipe: cmd.recipe, ...(parent?.origin && { origin: parent.origin, sourceHash: parent.sourceHash }) };
          if (parent) parent.state = 'superseded';
        }
        const key = randomUUID();
        rows.unshift({ id: key, family: parent?.family ?? key, version: (parent?.version ?? 0) + 1,
          ...(parent && { parent: parent.id }), createdAt: Date.now(), state: 'draft', ...data });
      } else if (cmd.action !== 'list') {
        const found = rows.find(r => r.id === cmd.id);
        if (!found) throw invalid();
        if (cmd.action === 'delete') rows = rows.filter(r => r.family !== found.family);
        else {
          if (found.state !== 'draft') throw invalid();
          found.state = cmd.action === 'archive' ? 'archived' : 'expired';
        }
      }
      if (cmd.action !== 'list') {
        if (!Value.Check(ledger, rows)) throw invalid();
        await this.store.write(file, rows);
      }
      return Promise.all(rows.map(async row => {
        const { sourceHash: _, ...view } = row;
        if (row.state === 'draft' && await this.approved?.(digest(row))) view.state = 'approved';
        return view;
      }));
    });
  }

  // No index/cache survives a request. Pin exactly one immutable, owner-local revision.
  async resolve(request: ResearchRequestV1) {
    if (!this.approved || !request.options?.probe || !request.options.decision ||
        !request.filingRefs?.length || request.cutoff || !isMainlandStockSymbol(request.symbol)) return;
    return withWriteLock(this.store.resolve(file), async () => {
      for (const row of await this.read()) {
        if (row.state !== 'draft' || matchMethod(row.recipe, request.question) !== 'match') continue;
        const pin = digest(row);
        if (await this.approved!(pin)) return { pin, target: row.recipe.target };
      }
    });
  }
}
