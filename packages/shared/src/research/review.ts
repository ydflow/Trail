import { createHash, randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import {
  compareJudgments, judgmentGraph, type ArchiveItem, type JudgmentGraph, type ResearchReport,
  type ResearchReportVersion, type ReviewChoice, type ReviewEntry, type ReviewPair, type ReviewResult,
} from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';
import type { JsonFileStore } from '../storage/json-file-store.ts';
import { withWriteLock } from '../storage/write-lock.ts';
import type { ResearchService } from './service.ts';

const file = 'reviews.json';
const strict = { additionalProperties: false };
const id = Type.String({ minLength: 1, maxLength: 256 });
const note = Type.String({ maxLength: 2000 });
const choice = Type.Object({ key: id, choice: Type.Union(['accept','keep','later','edit'].map(s => Type.Literal(s))),
  reason: Type.Optional(note), text: Type.Optional(note) }, strict);
const schema = Type.Union([
  Type.Object({ action: Type.Literal('index') }, strict),
  Type.Object({ action: Type.Literal('group'), symbol: id, group: Type.String({ maxLength: 40 }) }, strict),
  Type.Object({ action: Type.Literal('read'), reportId: id, previousId: Type.Optional(id) }, strict),
  Type.Object({ action: Type.Union([Type.Literal('draft'), Type.Literal('commit')]), reportId: id, previousId: id,
    revision: id, choices: Type.Array(choice, { maxItems: 500 }) }, strict),
]);

type Reports = Pick<ResearchService, 'listReportVersions' | 'getReport' | 'checkReport'>;
interface Ledger {
  version: 1;
  groups: Record<string, string>;
  drafts: Record<string, ReviewChoice[]>;
  history: ReviewEntry[];
}
const invalid = () => createCodeError('INVALID_REQUEST', 'Invalid review.');
const stale = () => createCodeError('REVIEW_CONFLICT', 'Review changed. Refresh and verify both versions.');
const missing = () => createCodeError('REPORT_NOT_FOUND', 'Cannot resolve this exact report.');
const ticket = (reportId: string, previousId: string) => JSON.stringify([reportId, previousId]);

export class ReviewService {
  constructor(private readonly store: JsonFileStore, private readonly reports: Reports) {}

  async disclosureHistory() {
    const book = await this.store.read<Ledger>(file, { version: 1, groups: {}, drafts: {}, history: [] });
    if (book.version !== 1 || !Array.isArray(book.history)) throw invalid();
    return book.history.filter(e => e.triggerId);
  }

  // Only the tracking service can sign a disclosure. The renderer cannot supply a graph, version or source.
  async confirmDisclosure(event: import('@finagent/core').DisclosureEvent, graph: JudgmentGraph, reason: string, text?: string) {
    return withWriteLock(this.store.resolve(file), async () => {
      const ledger = await this.store.read<Ledger>(file, { version: 1, groups: {}, drafts: {}, history: [] });
      if (ledger.version !== 1 || graph.blocked || event.reportId !== graph.reportId || event.symbol !== graph.symbol ||
          !graph.rows.some(r => r.key === event.key) || !event.previous || !event.next ||
          !reason.trim() || ledger.history.some(e => e.triggerId === event.id)) throw invalid();
      const chain = ledger.history.filter(e => e.symbol === graph.symbol && e.key === event.key);
      const prior = chain.at(-1);
      const decision: ReviewEntry = {
        id: randomUUID(), symbol: graph.symbol, at: Date.now(), key: event.key,
        triggerId: event.id, origin: 'disclosure', reason, choice: text ? 'edit' : 'keep', text: text ?? prior?.text,
        reportId: graph.reportId, previousId: graph.reportId, method: graph.strategy,
        sourceId: text ? graph.reportId : prior?.sourceId ?? graph.reportId, parent: prior?.id, version: chain.length+1,
      };
      ledger.history.push(decision);
      await this.store.write(file, ledger);
      return decision;
    });
  }

  async command(input: unknown): Promise<ReviewResult> {
    if (!Value.Check(schema, input)) throw invalid();
    const task = async (): Promise<ReviewResult> => {
      const ledger = await this.store.read<Ledger>(file, { version: 1, groups: {}, drafts: {}, history: [] });
      if (ledger.version !== 1 || !ledger.drafts || !ledger.groups || !Array.isArray(ledger.history)) throw invalid();
      const catalog = await this.reports.listReportVersions();
      if (input.action === 'index') return { index: await this.index(catalog, ledger) };
      if (input.action === 'group') {
        if (!catalog.some(r => r.symbol === input.symbol)) throw missing();
        ledger.groups[input.symbol] = input.group.trim();
        await this.store.write(file, ledger);
        return {};
      }
      const target = catalog.find(v => v.id === input.reportId);
      if (!target) throw missing();
      const versions = catalog.filter(v => v.symbol === target.symbol);
      const pair = await this.pair(target, versions, ledger, new Map(), input.previousId);
      if (input.action === 'read') return { pair };
      if (!pair.canonical || !pair.previous || pair.revision !== input.revision) throw stale();
      if (pair.previous.blocked || pair.current.blocked) throw createCodeError('REPORT_BLOCKED', 'Recheck the evidence.');
      const key = ticket(target.id, input.previousId);
      const choices = input.choices as ReviewChoice[];
      const seen = new Set<string>();
      const known = pair.history.filter(e => !e.triggerId && e.reportId === target.id);
      for (const item of choices) {
        const row = pair.rows.find(r => r.key === item.key && r.changed);
        if (!row || pair.superseded.includes(item.key) || seen.has(item.key) || known.some(e => e.key === item.key) ||
            (item.choice === 'keep' && !row.previous) || (item.choice !== 'edit' && item.text !== undefined)) throw invalid();
        seen.add(item.key);
      }
      const confirmed = choices.filter(c => c.choice !== 'later');
      if (input.action === 'commit') {
        if (!confirmed.length) throw invalid();
        for (const item of confirmed) {
          if (item.choice === 'edit' && (!item.text?.trim() || !item.reason?.trim())) throw invalid();
          const chain = ledger.history.filter(e => e.symbol === target.symbol && e.key === item.key);
          const prior = chain.at(-1);
          // Historical decisions remain accessible, but cannot overwrite a later signed decision.
          if (prior && versions.findIndex(v => v.id === prior.reportId) < versions.indexOf(target)) throw stale();
          const keep = item.choice === 'keep';
          ledger.history.push({ ...item, id: randomUUID(), symbol: target.symbol, at: Date.now(),
            reportId: target.id, previousId: input.previousId, origin: pair.origin,
            method: pair.current.strategy, parent: prior?.id, version: chain.length + 1,
            sourceId: keep ? prior?.sourceId ?? input.previousId : target.id,
            text: keep ? prior?.text : item.text?.trim(), reason: item.reason?.trim() || item.choice });
        }
      }
      const draft = input.action === 'draft' ? choices : choices.filter(c => c.choice === 'later');
      if (draft.length) ledger.drafts[key] = draft;
      else delete ledger.drafts[key];
      const latest = await this.reports.listReportVersions(target.symbol);
      if (latest.map(v => v.id).join() !== versions.map(v => v.id).join()) throw stale();
      await this.store.write(file, ledger);
      return { pair: this.decorate(pair.current, pair.previous, pair.origin, versions, ledger, true) };
    };
    return input.action === 'index' || input.action === 'read' ? task() : withWriteLock(this.store.resolve(file), task);
  }

  private async index(catalog: ResearchReportVersion[], ledger: Ledger) {
    const cache = new Map<string, Resolved>();
    const groups = new Map<string, ResearchReportVersion[]>();
    for (const v of catalog) {
      if (!groups.has(v.symbol)) groups.set(v.symbol, []);
      groups.get(v.symbol)!.push(v);
    }
    const items: ArchiveItem[] = [];
    for (const { id, symbol, generatedAt } of catalog) {
      const versions = groups.get(symbol)!;
      const item: ArchiveItem = { id, symbol, generatedAt, group: ledger.groups[symbol] ?? '', pending: 0 };
      if (versions.length > 1) {
        try {
          const pair = await this.pair(versions.find(v => v.id === id)!, versions, ledger, cache);
          item.previousId = pair.previous?.reportId;
          item.pending = pair.pending;
          item.unavailable = !!(pair.current.blocked || pair.previous?.blocked);
        } catch { item.unavailable = true; }
      }
      items.push(item);
    }
    return items;
  }

  private async resolve(v: ResearchReportVersion, cache: Map<string, Resolved>) {
    const cached = cache.get(v.id);
    if (cached) return cached;
    const r = await this.reports.getReport(v.id);
    if (!r || r.id !== v.id || r.symbol !== v.symbol || r.generatedAt !== v.generatedAt) throw missing();
    const checks = r.verification ? await this.reports.checkReport({ action: 'read', reportId: v.id }) : undefined;
    const result = { graph: judgmentGraph(r, checks), verification: r.verification };
    cache.set(v.id, result);
    return result;
  }

  private async pair(target: ResearchReportVersion, versions: ResearchReportVersion[], ledger: Ledger,
    cache: Map<string, Resolved>, previousId?: string) {
    const { graph, verification } = await this.resolve(target, cache);
    const position = versions.indexOf(target);
    const canonical = verification?.parentId ?? versions[position+1]?.id;
    const previous = previousId ?? canonical;
    const older = versions.find((v, i) => i > position && v.id === previous);
    if (previous && !older) throw missing();
    const before = older && await this.resolve(older, cache);
    return this.decorate(graph, before?.graph, verification?.action ?? 'report', versions, ledger, previous === canonical);
  }

  private decorate(current: JudgmentGraph, previous: JudgmentGraph | undefined, origin: string,
    versions: ResearchReportVersion[], ledger: Ledger, canonical: boolean): ReviewPair {
    const history = ledger.history.filter(e => e.symbol === current.symbol);
    const stored = previous ? ledger.drafts[ticket(current.reportId, previous.reportId)] ?? [] : [];
    const rows = compareJudgments(previous, current);
    const position = versions.findIndex(v => v.id === current.reportId);
    const reviewed = new Set(versions.slice(0, position+1).map(v => v.id));
    const superseded = [...new Set(history.filter(e => !e.triggerId && reviewed.has(e.reportId) && e.reportId !== current.reportId)
      .map(e => e.key))];
    const pending = canonical && previous ? rows.filter(row => row.changed &&
      !history.some(e => !e.triggerId && reviewed.has(e.reportId) && e.key === row.key)).length : 0;
    const draft = stored.filter(item => !superseded.includes(item.key));
    const revision = createHash('sha256').update(JSON.stringify([versions.map(v => v.id), current, previous, draft, history])).digest('hex');
    return { current, previous, rows, history: history.filter(e => !e.triggerId), pending, superseded, origin, draft, canonical, revision };
  }
}
type Resolved = { graph: JudgmentGraph; verification?: ResearchReport['verification'] };
