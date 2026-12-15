import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { DisclosureEvent, JudgmentGraph, ReviewEntry, TrackingResult, TrackingRule, TrackingSpec } from '@finagent/core';
import type { JsonFileStore } from '../storage/json-file-store.ts';
import { withWriteLock } from '../storage/write-lock.ts';
import { visibleFrom } from '../filings/validation.ts';
import type { FilingSource } from '../filings/facts.ts';
import { createCodeError } from '../agent/errors.ts';
import { hash, matches, observation, parseCondition, trial, type Observation } from './disclosures.ts';

export { parseCondition, trial };
const file = 'tracking.json';
const day = 86_400_000;
const id = z.string().min(1).max(256);
const spec = z.object({
  reportId: id, key: id, field: z.enum(['balance','advance','deadline','method']),
  direction: z.enum(['changed','up','down']), threshold: z.number().finite().min(0).max(10000).multipleOf(0.01),
  cadence: z.enum(['arrival','day','week']), days: z.number().int().min(1).max(365),
  scope: z.enum(['local','authorized']), desktop: z.boolean(),
}).strict().refine(r => r.field !== 'method' || (r.direction === 'changed' && !r.threshold));
const commands = z.union([
  z.object({ action: z.enum(['scan','list']) }).strict(),
  z.object({ action: z.literal('parse'), text: z.string().trim().min(1).max(600) }).strict(),
  z.object({ action: z.literal('trial'), spec }).strict(),
  z.object({ action: z.enum(['activate','draft']), spec, id: id.optional() }).strict(),
  z.object({ action: z.enum(['cancel','pause','resume']), id }).strict(),
  z.object({ action: z.literal('decide'), id, reason: z.string().trim().min(1).max(1000),
    text: z.string().trim().min(1).max(2000).optional() }).strict(),
]);

interface Dependencies {
  now?: () => number;
  graph: (reportId: string) => Promise<JudgmentGraph | undefined>;
  sources: (symbol: string, cutoff: number, scope: TrackingSpec['scope']) => Promise<FilingSource[]>;
  notify: (event: DisclosureEvent) => Promise<boolean>;
  history?: () => Promise<ReviewEntry[]>;
  record?: (event: DisclosureEvent, graph: JudgmentGraph, reason: string, text?: string) => Promise<ReviewEntry>;
  changed?: () => void;
}
type Rule = TrackingRule & { seen: string[]; last?: string };
type Signal = Omit<DisclosureEvent, 'previous' | 'next' | 'decision'> & { before: string; after: string; digest: string };
interface Book { version: 1; rules: Rule[]; events: Signal[] }
const denied = () => createCodeError('TRACKING_UNAVAILABLE', 'Check the rule, original evidence and access.');
const stale = () => createCodeError('TRACKING_INACTIVE', 'This rule or review is no longer active.');
const refId = (p: Observation) => hash([p.point.ref, p.point.version]);
const period = (ms: number, cadence: TrackingSpec['cadence']) => {
  // Shanghai 15:00 = UTC 07:00. Epoch Thursday, first weekly boundary on Friday.
  const localDay = Math.floor((ms - 7*3600000)/day);
  return cadence === 'week' ? Math.floor((localDay - 1)/7) : localDay;
};

export class TrackingService {
  constructor(private readonly store: JsonFileStore, private readonly deps: Dependencies) {}

  scan() { return this.command({ action: 'scan' }, true); }

  private async evidence(rule: TrackingSpec, now: number) {
    const graph = await this.deps.graph(rule.reportId);
    const row = graph?.rows.find(r => r.key === rule.key);
    if (!graph || graph.reportId !== rule.reportId || graph.blocked || !row ||
      (rule.field === 'balance' ? !row.topic && row.key !== 'field:合同负债' : row.topic !== 'terms')) throw denied();
    const files = await this.deps.sources(graph.symbol, now, rule.scope);
    const observations = files.filter(f => f.document.symbol === graph.symbol && f.document.access === 'local-only' &&
      (rule.scope === 'authorized' || f.document.source === 'local') && visibleFrom(f.document.published) <= now)
      .sort((a,b) => visibleFrom(a.document.published)-visibleFrom(b.document.published) || a.document.importedAt-b.document.importedAt)
      .flatMap(f => observation(f, rule.field) ?? []);
    return { graph, observations };
  }

  private async arm(input: TrackingSpec, now: number, old?: Rule, draft = false): Promise<Rule> {
    const { graph, observations } = await this.evidence(input, now);
    let latest: Observation | undefined;
    for (const o of observations) {
      if (!latest || (o.point.period ?? '') >= (latest.point.period ?? '')) latest = o;
    }
    if (!draft && input.field === 'balance' && !latest) throw denied();
    return { ...input, id: old?.id ?? randomUUID(), symbol: graph.symbol,
      state: draft ? 'draft' : 'active', expires: now+day*input.days, checked: now,
      seen: [...new Set(observations.map(o => o.code))], last: latest && refId(latest) };
  }

  private collect(rule: Rule, observations: Observation[], book: Book, now: number) {
    let last = observations.find(p => refId(p) === rule.last);
    if (rule.last && !last && rule.field === 'balance') throw denied();
    const seen = new Set(rule.seen);
    for (const p of observations) {
      if (seen.has(p.code)) continue;
      seen.add(p.code);
      if (rule.field === 'balance' && last && (p.point.period! < last.point.period! ||
        visibleFrom(p.point.published) < visibleFrom(last.point.published))) continue;
      const from = typeof p.from === 'number' ? BigInt(p.from) : last?.amount;
      const hit = typeof p.from === 'string' ? p.from !== p.point.value :
        from !== undefined && matches(rule, from, p.amount);
      const digest = hash([rule.symbol, rule.reportId, rule.key, p.code]);
      if (hit && !book.events.some(e => e.digest === digest)) {
        book.events.push({ id: randomUUID(), digest, ruleId: rule.id, reportId: rule.reportId,
          symbol: rule.symbol, key: rule.key, field: rule.field, before: p.from === undefined && last ? refId(last) : refId(p),
          after: refId(p), at: now, delivery: 'inbox' });
      }
      last = p;
      rule.last = refId(p);
    }
    rule.seen = [...seen];
    rule.checked = now;
  }

  async command(input: unknown, scheduled = false): Promise<TrackingResult> {
    const result = commands.safeParse(input);
    if (!result.success) throw denied();
    const cmd = result.data;
    if (cmd.action === 'parse') return { rules: [], events: [], parsed: parseCondition(cmd.text) };
    if (cmd.action === 'trial') return { rules: [], events: [], trial: trial(cmd.spec) };
    return withWriteLock(this.store.resolve(file), async () => {
      const now = this.deps.now?.() ?? Date.now();
      const book = await this.store.read<Book>(file, { version: 1, rules: [], events: [] });
      if (book.version !== 1 || !Array.isArray(book.rules) || !Array.isArray(book.events)) throw denied();
      const initial = book.events.length;
      let changed = false;
      const target = 'id' in cmd && book.rules.find(r => r.id === cmd.id);
      for (const r of book.rules) {
        if (r.expires <= now && (r.state === 'active' || r.state === 'paused')) {
          r.state = 'expired';
          changed = true;
        }
      }
      if (cmd.action === 'activate' || cmd.action === 'draft') {
        if (cmd.id && (!target || target.state === 'cancelled' || target.state === 'expired' ||
          (cmd.action === 'draft' && target.state !== 'draft') || target.reportId !== cmd.spec.reportId)) throw stale();
        const rule = await this.arm(cmd.spec, now, target || undefined, cmd.action === 'draft');
        if (book.rules.some(r => r.id !== rule.id && r.state !== 'expired' && r.state !== 'cancelled' &&
          r.reportId === rule.reportId && r.field === rule.field && r.key === rule.key)) throw stale();
        if (target && (target.key !== rule.key || target.field !== rule.field || target.scope !== rule.scope) &&
            book.events.some(e => e.ruleId === target.id)) throw stale();
        if (target) Object.assign(target, rule);
        else book.rules.push(rule);
        changed = true;
      } else if (cmd.action === 'cancel' || cmd.action === 'pause' || cmd.action === 'resume') {
        if (!target || target.state === 'cancelled' || target.state === 'expired') throw stale();
        if (cmd.action === 'resume') {
          if (target.state !== 'paused') throw stale();
          const expires = target.expires;
          Object.assign(target, await this.arm(target, now, target), { expires });
        } else {
          if (cmd.action === 'pause' && target.state !== 'active') throw stale();
          target.state = cmd.action === 'cancel' ? 'cancelled' : 'paused';
        }
        changed = true;
      }
      let scanned = false;
      const graphs = new Map<string, JudgmentGraph>();
      const refs = new Map<string, Map<string, Observation>>();
      const unavailable = new Set<string>();
      for (const r of book.rules) {
        const due = cmd.action === 'scan' && r.state === 'active' && (r.cadence === 'arrival' ||
          period(now,r.cadence) > period(r.checked ?? 0,r.cadence));
        if (!due && (scheduled || !book.events.some(e => e.ruleId === r.id))) continue;
        try {
          const { graph, observations } = await this.evidence(r, now);
          if (graph.symbol !== r.symbol) throw denied();
          graphs.set(r.id, graph);
          refs.set(r.id, new Map(observations.map(p => [refId(p), p])));
          if (due) {
            this.collect(r, observations, book, now);
            scanned = true;
          }
        } catch { unavailable.add(r.id); }
      }
      const history = !scheduled && book.events.length ? await this.deps.history?.() : [];
      const events: DisclosureEvent[] = book.events.map(({ before, after, digest: _, ...event }) => {
        const a = refs.get(event.ruleId)?.get(before), b = refs.get(event.ruleId)?.get(after);
        const decision = history?.find(e => e.triggerId === event.id);
        if (!a || !b) return { ...event, decision };
        return { ...event, previous: b.from === undefined ? a.point : { ...a.point, value: String(b.from) },
          next: b.point, decision };
      });
      if (cmd.action === 'decide') {
        const event = events.find(e => e.id === cmd.id);
        if (!event?.next || !event.previous || event.decision || !this.deps.record) throw denied();
        event.decision = await this.deps.record(event, graphs.get(event.ruleId)!, cmd.reason, cmd.text);
        changed = true;
      }
      // Inbox is committed first. A crash or denied OS notification never repeats a request.
      if (changed || scanned) await this.store.write(file, book);
      for (const [i, event] of events.entries()) {
        if (i < initial || !event.next || !book.rules.find(r => r.id === event.ruleId)?.desktop) continue;
        if (await this.deps.notify(event).catch(() => false)) {
          event.delivery = book.events[i]!.delivery = 'desktop';
          await this.store.write(file, book);
        }
      }
      if (changed || events.length !== initial) this.deps.changed?.();
      const rules = book.rules.map(({ seen: _, last: _last, ...r }) => ({ ...r, unavailable: unavailable.has(r.id) }));
      return { rules, events };
    });
  }
}
