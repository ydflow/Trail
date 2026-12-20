import { decisionLabel } from '@finagent/core';
import { createHash } from 'node:crypto';
import type {
  DecisionLedger, DecisionPath, DecisionStep, FilingHit, FilingQuery, KeywordSearch, SearchRound,
} from '@finagent/core';
import type { FilingSource } from '../filings/facts.ts';
import { createCodeError } from '../agent/errors.ts';
import { localDecision, decisionModel, type Decide } from './decisions.ts';
import { directAmount, eligible, type Bridge } from './search.ts';
import { search } from './index.ts';

export type Ledger = DecisionLedger;
export interface RetrievalOptions {
  seed?: string[];
  signal?: AbortSignal;
  decide?: Decide | null;
  /** Small, fixed in-memory fixtures only. Never supplied by an IPC request. */
  fixtureRank?: typeof import('./search.ts').rank;
  /** Bind the candidate ledger to the actual model, including during offline replay. */
  rankerId?: string;
  ledger?: Ledger;
  replay?: boolean;
  limit?: number;
  lane?: DecisionStep['lane'];
  // Reserve before dispatch. Completed rounds are reconstructed from pinned
  // files and the original scores without a second model call or charge.
  persist?: (step: DecisionStep, starting: boolean) => Promise<void>;
  validate?: () => Promise<void>;
}
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const invalid = () => createCodeError('FILING_DENIED', 'Filing snapshot or decision record changed.');
export const keyOf = (hit: FilingHit) => hit.ref.documentId + '/' + hit.ref.segmentId;
const tokenizer = new Intl.Segmenter('zh', { granularity: 'word' });

function nextBridge(hits: FilingHit[], used: Set<string>): { bridge: Bridge; hit: FilingHit } | undefined {
  for (const hit of hits) {
    if (hit.note && !used.has(hit.note)) {
      const title = hit.note.split('、')[1];
      if (title) return { hit, bridge: { words: [title], note: { heading: hit.note, documentId: hit.ref.documentId } } };
    }
  }
  for (const hit of hits) {
    const text = hit.excerpt;
    const terms = Array.from(tokenizer.segment(text), s => s.segment)
      .filter(w => /^[\p{Script=Han}]{2,10}$/u.test(w) && !/^(公司|主要|合计|其中|情况|本期|项目|附注|可以|本年|本公司|年度|发生|有关|其他|期末|报告)$/.test(w));
    // Prefer a complete short account label, then its lexical components.
    const label = text.split(' · ')[0].trim();
    if (/^[\p{Script=Han}]{3,12}$/u.test(label)) terms.unshift(label);
    // Preserve the direction of a payment. A bare “货款” also matches payables
    // and advances made by the company, which have the opposite meaning.
    const direction = /^(预收|预付|应收|应付).{1,8}款$/.exec(label)?.[1];
    const words = [...new Set(direction ? [label, direction] : terms)].filter(w => !used.has(w)).slice(0, 3);
    if (words.length) return { hit, bridge: { words } };
  }
}

function select(hits: FilingHit[], scores: number[], seen: Set<string>, room: number): SearchRound['choices'] {
  // Scores rank potential evidence, never financial truth. A statement's
  // explicit note reference and labeled values are stronger than bare headings.
  const ranked = hits.map((hit, i) => {
    const structural = hit.note ? 1 : hit.table && hit.excerpt.includes(' · ') ? 0.5 : 0;
    const heading = hit.excerpt.length <= 5 || /^(?:合计\s*·|\d+、|[(（]\d+[)）])/.test(hit.excerpt);
    return { hit, score: scores[i], rank: Math.log1p(scores[i] * 100) + structural - (heading ? 1 : 0) };
  }).sort((a, b) => b.rank - a.rank);
  let slots = Math.min(2, room);
  return ranked.map(({ hit, score }) => {
    const key = keyOf(hit);
    if (seen.has(key)) return { hit, score, reason: 'duplicate' };
    if (!score || /^合计\s*·/.test(hit.excerpt) || (hit.table && !hit.excerpt.includes(' · ') && hit.excerpt.length < 7)
        || (!hit.table && /^(?:\d+、|[(（]\d+[)）]).{0,32}$/.test(hit.excerpt))) {
      return { hit, score, reason: 'below' };
    }
    if (slots <= 0) return { hit, score, reason: 'lower' };
    seen.add(key);
    slots--;
    return { hit, score, reason: 'keep' };
  });
}

/** One read-only query. The assistant and the research runner share this path. */
export async function retrieve(input: FilingQuery, sources: FilingSource[], opts: RetrievalOptions = {}): Promise<KeywordSearch> {
  const { signal, replay, lane = 'initial', ledger = { steps: [] } } = opts;
  if (!input.decision) return search(input, sources, signal);
  const request = { ...input, cutoffMs: Math.min(input.cutoffMs ?? Date.now(), Date.now()) };
  const files = eligible(request, sources);
  const snapshot = digest(files.map(f => [f.document.id, f.version]));
  if (ledger.snapshot && ledger.snapshot !== snapshot) throw invalid();
  ledger.snapshot = snapshot;
  const route = input.decisionRoute;
  const decide = opts.decide === undefined && !route ? localDecision() : opts.decide;
  const model = route ? decisionLabel(route) : opts.rankerId ?? decisionModel;
  const path: DecisionPath = { method: 'keyword', rounds: [], stop: 'limit', calls: 0 };
  const used = new Set<string>();
  const seen = new Set<string>();
  const retained: FilingHit[] = [];
  const rounds = input.decision === 'multi' ? 3 : 1;
  let via: ReturnType<typeof nextBridge>;
  let first: KeywordSearch | undefined;
  let elapsedMs = 0;
  for (let round = 1; round <= rounds; round++) {
    signal?.throwIfAborted();
    await opts.validate?.();
    const prior = ledger.steps.find(s => s.round === round && s.lane === lane);
    if (!prior && ledger.steps.length >= (opts.limit ?? rounds)) { path.stop = 'budget'; break; }
    if (!prior && replay) {
      if (!first) throw invalid();
      path.stop = 'budget';
      break;
    }
    const start = performance.now();
    const hint = via?.bridge ?? (opts.seed ? { words: opts.seed } : undefined);
    const batch = opts.fixtureRank
      ? { ...opts.fixtureRank(request, files, hint), cutoffMs: request.cutoffMs, elapsedMs: Math.ceil(performance.now()-start) }
      : await search(request, files, signal, hint);
    first ??= batch;
    const { hits, terms, expanded } = batch;
    const bridge = via?.bridge.note?.heading ?? via?.bridge.words.join(' · ');
    const query = bridge ?? input.query;
    const candidates = digest([query, input.query, route ?? model, hits.map(h => [keyOf(h), h.version, h.excerpt])]);
    const step: DecisionStep = prior ?? { lane, round, candidates, called: false, elapsedMs: 0, state: 'pending' };
    if (step.candidates !== candidates || (step.scores && step.scores.length !== hits.length)) throw invalid();
    if (!prior) {
      if (!hits.length) step.state = 'empty';
      else if (!decide) step.state = 'disabled';
      else {
        await opts.validate?.();
        signal?.throwIfAborted();
        step.called = true;
      }
      ledger.steps.push(step);
      await opts.persist?.(step, true);
      if (step.called && decide) {
        signal?.throwIfAborted();
        try {
          // Carry exact account names through reranking too. Keep the original
          // query, passage, candidate identity and stored scores intact for replay.
          const amount = !hint && directAmount(input.query);
          const names = amount && terms.includes(amount.short) ? amount.fields : [];
          const question = [input.query, ...terms, ...names].join(' ');
          const scores = await decide(question, hits.map(h => [bridge && via?.bridge.note?.heading,
            h.excerpt, h.note].filter(Boolean).join(' ')), signal, { lane, query: input.query, evidence: retained.map(hit => hit.excerpt) });
          signal?.throwIfAborted();
          if (scores.length !== hits.length || !scores.every(n => Number.isFinite(n) && n >= 0 && n <= 1)) throw invalid();
          step.scores = scores;
          step.state = 'judged';
        } catch {
          signal?.throwIfAborted();
          step.state = 'failed';
        }
      }
      step.elapsedMs = Math.ceil(performance.now() - start);
      await opts.persist?.(step, false);
    } else if (step.state === 'pending') {
      step.state = 'interrupted';
      await opts.persist?.(step, false);
    }
    if (step.called) {
      path.calls++;
      path.model = model;
      if (route) path.cloud = true;
    }
    elapsedMs += step.elapsedMs;
    const choices: SearchRound['choices'] = step.state === 'judged' && step.scores
      ? select(hits, step.scores, seen, 6 - retained.length)
      : hits.map(hit => ({ hit, reason: 'keyword' }));
    path.rounds.push({ query, terms, expanded, bridge, source: via?.hit.ref, elapsedMs: step.elapsedMs, choices });
    if (step.state !== 'judged') {
      path.stop = step.state === 'pending' ? 'interrupted' : step.state;
      break;
    }
    path.method = round === 1 ? 'single' : 'multi';
    const fresh = choices.filter(c => c.reason === 'keep').map(c => c.hit);
    if (!fresh.length) { path.stop = 'noNew'; break; }
    retained.push(...fresh);
    if (round === rounds) break;
    for (const term of [...terms, ...expanded, query]) used.add(term);
    via = nextBridge(fresh, used);
    if (!via) { path.stop = 'noBridge'; break; }
  }
  signal?.throwIfAborted();
  await opts.validate?.();
  if (!first) throw invalid();
  const hits = path.method === 'keyword' ? first.hits : retained;
  const gap = !hits.length || /需求|因果|付款|调整|变更|证明|走弱/.test(input.query);
  return { ...first, path, elapsedMs, hits, stop: gap && first.stop === 'located' ? 'insufficient' : first.stop };
}
