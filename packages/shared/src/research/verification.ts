import type {
  Calculation, CheckedClaim, CheckSource, EffectiveResearchPlan, ReportChecks, ResearchReport,
} from '@finagent/core';
import type { RunOutcome } from '../capabilities/executor.ts';
import { locateFact, type FilingSource } from '../filings/facts.ts';
import { cutoffMs, queryText, visibleFrom } from '../filings/validation.ts';
import { planQuery, search } from '../retrieval/index.ts';
import { retrieve } from '../retrieval/path.ts';
import { isRecord } from '../guards.ts';
import { createHash, randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type { ResearchReportRepository } from './repository.ts';
import { createCodeError } from '../agent/errors.ts';
import { materialDigests } from './checkpoint.ts';
import { calculate, gap, type Operand } from './recalculation.ts';
import { assessment, describeReview, useful } from './probe.ts';
import { verifyLiteral } from './claim-verifier.ts';
import { isMainlandStockSymbol } from '@finagent/core';
import { describeStatements, statementSeries, statementSnapshot } from './financial-facts.ts';

export type ReadSources = (plan: EffectiveResearchPlan) => Promise<FilingSource[]>;

export function bodyDigest(report: ResearchReport) {
  const { verification, ...body } = report;
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

const reportId = Type.String({ pattern: '^[a-zA-Z0-9_-]{1,160}$' });
const claimId = Type.String({ pattern: '^(peTtm|pe|pb)$' });
const strict = { additionalProperties: false };
const command = Type.Union([
  Type.Object({ action: Type.Literal('read'), reportId }, strict),
  Type.Object({ action: Type.Literal('discard'), reportId }, strict),
  Type.Object({ action: Type.Literal('withdraw'), reportId,
    topic: Type.Union([Type.Literal('demand'), Type.Literal('terms')]) }, strict),
  Type.Object({ action: Type.Literal('correct'), reportId, claimId }, strict),
  Type.Object({ action: Type.Literal('draft'), reportId, claimId,
    value: Type.String({ pattern: '^[0-9]{1,12}([.][0-9]{1,8})?$' }) }, strict),
]);

const unavailable = () => createCodeError('REPORT_BLOCKED', 'The report or evidence could not be verified.');

async function pinned(repository: ResearchReportRepository, id: string) {
  const report = await repository.getReport(id);
  const record = report?.verification;
  if (!record || record.version !== 1 || !report?.plan || record.body !== bodyDigest(report)) throw unavailable();
  const cp = await repository.getCheckpoint(record.runId);
  if (!cp?.report || cp.report.symbol !== report.symbol ||
      JSON.stringify(cp.report.plan) !== JSON.stringify(report.plan) ||
      JSON.stringify(cp.report.verification?.sources) !== JSON.stringify(record.sources) ||
      JSON.stringify(cp.report.retrieval) !== JSON.stringify(report.retrieval) ||
      JSON.stringify(cp.report.materials) !== JSON.stringify(report.materials)) throw unavailable();
  return { report, plan: report.plan, cp, record, at: cp.report.generatedAt };
}

const lookup = Type.Object({ reportId, query: queryText, cutoffMs }, strict);

export async function searchStored(repository: ResearchReportRepository, read: ReadSources | undefined, input: unknown) {
  if (!Value.Check(lookup, input)) throw unavailable();
  const { plan, record, at, report } = await pinned(repository, input.reportId);
  const request = planQuery(plan, input.query, Math.min(input.cutoffMs ?? Infinity, at));
  // Narrow before reading files. Never return report claims from a later snapshot.
  const scoped = { ...plan, cutoffMs: request.cutoffMs };
  const files = await read?.(scoped) ?? [];
  const permitted = files.filter(f => record.sources.some(s => s.documentId === f.document.id && s.version === f.version));
  // Reopening the original query never re-authorizes the model. A new
  // search or narrower date uses a fresh keyword-only snapshot.
  const ledger = report.retrieval?.decisions;
  const replay = ledger && input.cutoffMs === undefined && input.query === plan.request.question &&
    permitted.length === record.sources.length && permitted.length === request.documentIds.length;
  const result = replay ? await retrieve({ ...request, decision: plan.request.options?.decision }, permitted,
    { replay: true, ledger, decide: null }) : await search(request, permitted);
  const current = await read?.(scoped) ?? [];
  if (permitted.some(f => !current.some(c => c.document.id === f.document.id && c.version === f.version))) throw unavailable();
  return result;
}

export async function reviewStored(repository: ResearchReportRepository, read: ReadSources | undefined,
  input: unknown, now: () => number): Promise<ReportChecks> {
  if (!Value.Check(command, input)) throw unavailable();
  const { report, cp, record, plan } = await pinned(repository, input.reportId);
  const files = await read?.(plan) ?? [];
  const checks = verifyReport(report, cp.outcomes, files);
  if (input.action === 'read') return checks;

  let field: string;
  if (input.action === 'withdraw' || input.action === 'discard') {
    const probe = report.retrieval?.probe;
    const review = report.probeReview;
    if (!probe || !review || checks.blocked) throw unavailable();
    if (input.action === 'withdraw' ? !review.open.includes(input.topic) : !review.added) throw unavailable();
    const prior = describeReview(review, report.locale);
    if (!report.summary.endsWith(prior)) throw unavailable();
    field = input.action === 'withdraw' ? input.topic : 'all';
    report.probeReview = assessment(probe, input.action === 'withdraw'
      ? [...review.withdrawn, input.topic] : review.withdrawn, input.action === 'discard' || review.discarded);
    report.summary = report.summary.slice(0, -prior.length) + describeReview(report.probeReview, report.locale);
  } else {
    field = input.claimId;
    const target = checks.claims.find(c => c.id === field);
    const value = input.action === 'correct' ? target?.expected : input.value;
    if (!target?.editable || !value || (input.action === 'correct' && target.status !== 'contradicted') ||
        (input.action === 'draft' && (checks.blocked || Number(value) <= 0)) ||
        !revise(report, target, value)) throw unavailable();
  }
  const parentId = report.id;
  report.id = 'report-' + randomUUID();
  report.generatedAt = Math.max(now(), report.generatedAt + 1);
  const next = verifyReport(report, cp.outcomes, files);
  record.body = bodyDigest(report);
  record.blocked = next.blocked;
  record.parentId = parentId;
  record.action = input.action;
  record.field = field;
  await repository.saveReport(report);
  return next;
}

function claim(id: string, field: string, sources: CheckSource[], calc: Calculation,
  op: 'value' | 'change' | 'peTtm' = 'value'): CheckedClaim {
  return { id, field, sources, ...calc, cited: sources.length > 0,
    semantic: verifyLiteral({ field, sources, status: calc.status, operation: op }) };
}

function filingChecks(report: ResearchReport, files: FilingSource[]) {
  const plan = report.plan!;
  const checks: CheckedClaim[] = [];
  const amounts = new Map<string, Operand[]>();
  const attached = plan.request.filingRefs ?? [];
  const probe = report.retrieval?.probe;
  const extra = report.probeReview && !report.probeReview.discarded
    ? probe?.branches.flatMap(b => b.accepted.map(ref => ({ ref, target: b.target }))) ?? [] : [];
  const direct = probe?.before.confirmedTerms;
  const confirms = (r: typeof attached[number]) => direct?.documentId === r.documentId && direct.segmentId === r.segmentId;
  if (direct && !attached.some(confirms)) extra.push({ ref: direct, target: 'settlement' });
  for (const [i, ref] of [...attached, ...extra.map(e => e.ref)].entries()) {
    const version = report.verification?.sources.find(s => s.documentId === ref.documentId)?.version;
    const file = files.find(f => f.document.id === ref.documentId && f.document.symbol === report.symbol &&
      f.version === version && f.document.access === 'local-only' && plan.request.allowedSources.includes('company') &&
      visibleFrom(f.document.published) <= (plan.cutoffMs ?? report.generatedAt));
    const fact = file && locateFact(file, ref);
    const target = confirms(ref) ? 'settlement' : extra[i - attached.length]?.target;
    const id = 'pdf-' + i;
    if (!file || !fact || (target && !useful(file, ref, target))) {
      checks.push(claim(id, 'PDF', [], gap('version')));
      continue;
    }
    const { numeric, ...source } = fact;
    if (target === 'settlement') {
      checks.push(claim(id, 'PDF', [{ ...source, field: 'PDF' }], { status: 'supported' }));
      continue;
    }
    const check = claim(id, source.field, [source], numeric ? calculate('amount', [numeric]) : gap('unsupported'));
    check.cited = !!numeric;
    checks.push(check);
    if (!numeric || target) continue;
    const group = amounts.get(numeric.field) ?? [];
    group.push({ ...numeric, ...source });
    amounts.set(numeric.field, group);
  }
  for (const [field, series] of amounts) {
    series.sort((a, b) => b.period.localeCompare(a.period));
    if (series.length < 2) continue;
    const ambiguous = new Set(series.map(s => s.period)).size !== series.length;
    const inputs = series.slice(0, 2);
    checks.unshift(claim('delta-' + field, field, inputs, ambiguous ? gap('version') :
      calculate('change', inputs), 'change'));
  }
  return checks;
}

const patterns = {
  pe: /(?:市盈率 |P\/E )([+-]?\d+(?:\.\d+)?)/,
  pb: /(?:市净率 |P\/B )([+-]?\d+(?:\.\d+)?)/,
  peTtm: /PE-TTM ([+-]?\d+(?:\.\d+)?)/,
  volume: /(?:成交量 |Volume )([+-]?[\d,]+) (?:股|shares)/,
  netAmount: /(?:资金净额 |Net flow )([+-]?[\d,]+(?:\.\d+)?) (?:元|CNY)/,
};

function interfaceChecks(report: ResearchReport, outcomes: RunOutcome[]) {
  const { symbol, sections, summary } = report;
  const checks: CheckedClaim[] = [];
  let trend: ReportChecks['trend'];
  const digests = materialDigests(outcomes);
  function read(key: string) {
    const ref = sections.find(s => s.key === key)?.evidence[0];
    const run = outcomes.find(o => o.record.id === ref?.runId && o.record.capabilityId === key);
    const version = digests.find(s => s.runId === ref?.runId)?.digest;
    if (!ref || !run?.result || !version || !report.materials?.some(m => m.runId === ref.runId && m.digest === version) ||
        run.result.provenance.stale || run.record.provenance?.stale ||
        !report.capabilityRuns.some(r => r.runId === ref.runId && r.capabilityId === key && r.status === 'success')) return;
    const { data, provenance } = run.result;
    const source = { version, symbol, provider: provenance.providerId ?? provenance.provider, runId: ref.runId,
      fetchedAt: ref.fetchedAt, period: new Date(ref.fetchedAt).toISOString() };
    return { data, source };
  }
  for (const [index, section] of sections.entries()) {
    const { key, summary: text } = section;
    const start = checks.length;
    const entry = read(key);
    const row = isRecord(entry?.data) && entry.data.symbol === symbol ? entry.data : undefined;
    const add = (check: CheckedClaim) => checks.push({ ...check, section: index, inSummary: summary.includes(text) });
    const base = entry?.source;
    const money = /\.(SH|SZ)$/.test(symbol) ? 'CNY' : symbol.endsWith('.HK') ? 'HKD' : symbol.endsWith('.SG') ? 'SGD' : 'USD';
    if (key === 'company.valuation') {
      for (const field of ['pe', 'pb'] as const) {
        const value = row?.[field];
        const draft = patterns[field].exec(text)?.[1];
        if (draft === undefined) continue;
        const op: Operand | undefined = base && typeof value === 'number' && Number.isFinite(value)
          ? { ...base, field, basis: 'ratio', unit: '倍', currency: '1', value: String(value) } : undefined;
        add({ ...claim(field, field, op ? [op] : [], op ? calculate('value', [op], draft) : gap()), editable: !!op });
      }
    }
    if (key === 'market.quote' || key === 'market.kline') {
      const bars = Array.isArray(entry?.data) ? entry.data.slice(-60) : [];
      const quote = key === 'market.quote';
      const signed = /[¥$]/.test(text);
      const unsigned = quote ? /(\d+\.\d{2}) \(\d{4}-\d{2}-\d{2} / : /\d{4}-\d{2}-\d{2} (\d+\.\d{2}) → \d{4}-\d{2}-\d{2} (\d+\.\d{2})/;
      const prices = signed ? [...text.matchAll(/(?:¥|\$)([+-]?\d+(?:\.\d+)?)/g)].map(m => m[1]) : unsigned.exec(text)?.slice(1) ?? [];
      const currency = signed ? money : '—';
      const readings: Array<[string, unknown, string | undefined]> = quote
        ? [['lastPrice', row, prices[0]], ['change', row, /(?:较前收 |previous close )([+-]?\d+(?:\.\d+)?)/.exec(text)?.[1]]]
        : [['close', bars[0], prices[0]], ['close', bars.at(-1), prices[1]]];
      for (const [i, [field, item, draft]] of readings.entries()) {
        if (!draft) continue;
        const time = isRecord(item) ? Number(item.timestamp) * 1000 : NaN;
        const op: Operand | undefined = base && isRecord(item) && item.symbol === symbol && Number.isFinite(item[field]) &&
          time > 0 && time <= (report.plan?.cutoffMs ?? report.generatedAt) && !item.timestampUnverified
          ? { ...base, field, period: new Date(time).toISOString(), value: (item[field] as number).toFixed(2),
            basis: 'spot', currency, unit: currency === 'CNY' ? '元' : currency } : undefined;
        add(claim(field + i, field, op ? [op] : [], op ? calculate('value', [op], draft) : gap()));
      }
      const ttm = patterns.peTtm.exec(text)?.[1];
      if (quote && ttm) {
        const profile = read('company.profile');
        const info = profile?.data;
        const at = checks.find(c => c.id === 'lastPrice0')?.sources[0]?.period;
        const ops: Operand[] = profile && base && at && money === 'CNY' && row && isRecord(info) &&
          info.symbol === symbol && info.currency === money && base.provider === profile.source.provider &&
          Number.isFinite(info.epsTtm) && !report.plan?.cutoffMs
          ? [{ ...base, field: 'lastPrice', period: at, value: String(row.lastPrice), basis: 'spot', currency: money, unit: '元' },
            { ...profile.source, field: 'epsTtm', value: String(info.epsTtm), basis: 'ttm', currency: money, unit: '元' }]
          : [];
        const calc = calculate('peTtm', ops, ttm);
        add({ ...claim('peTtm', 'peTtm', ops, calc, 'peTtm'), editable: !!calc.expected });
      }
    }
    if (key === 'market.quote' || key === 'market.capitalFlow') {
      const shares = key === 'market.quote';
      const field = shares ? 'volume' : 'netAmount';
      const draft = patterns[field].exec(text)?.[1];
      if (draft !== undefined) {
        const value = row?.[field];
        const time = typeof row?.timestamp === 'number' ? row.timestamp * 1000 : NaN;
        const valid = typeof value === 'number' && Number.isFinite(value) &&
          (shares ? Number.isSafeInteger(value) && value >= 0 : Math.abs(value) <= Number.MAX_SAFE_INTEGER);
        const op: Operand | undefined = base?.provider === 'tushare' && isMainlandStockSymbol(symbol) &&
          valid && !row?.timestampUnverified && time > 0 && time <= base.fetchedAt &&
          time <= (report.plan?.cutoffMs ?? report.generatedAt)
          ? { ...base, field, period: new Date(time).toISOString(), basis: 'spot', currency: shares ? '1' : 'CNY',
              unit: shares ? '股' : '元', value: shares ? String(value) : value.toFixed(2) } : undefined;
        add(claim(field, field, op ? [op] : [], op ? calculate('value', [op], draft) : gap()));
      }
    }
    if (key === 'company.financials') {
      const zh = text.startsWith('合并报表（');
      if (zh || text.startsWith('Consolidated statements (')) {
        const snapshot = base?.provider === 'tushare' && report.plan
          ? statementSnapshot(row, symbol, report.plan.request.question, base.fetchedAt, report.plan.cutoffMs, zh, text)
          : undefined;
        // Verify the whole sentence with only the amounts substituted. Equal
        // amounts for different fiscal periods, units or labels cannot match.
        const drafts = Array.from(text.matchAll(/(?<!\d)(-?\d+\.\d{2}) (?:亿元|× CNY 100 million)/g), m => m[1]);
        if (!snapshot || !base || describeStatements(snapshot, zh, drafts) !== text) {
          add(claim('financial-period', key, [], gap('invalid')));
        } else {
          let i = 0;
          for (const { field, basis, reading } of snapshot.lines) {
            if (!reading) continue;
            const op = { ...base, field, basis, period: snapshot.period, published: reading.published,
              value: reading.value, unit: '元', currency: 'CNY' };
            add(claim('financial-' + field, field, [op], calculate('amount', [op], drafts[i++])));
          }
          if (summary.includes(text)) {
            const { periods, pairs } = statementSeries(snapshot, base);
            const points = pairs.flatMap(inputs => {
              const calc = calculate('change', inputs);
              if (calc.status !== 'supported') return [];
              const { field, period } = inputs[0];
              return [claim('yoy-' + field + '-' + period, field, inputs, calc, 'change')];
            });
            if (new Set(points.map(c => c.sources[0].period)).size >= 2) trend = { periods, points };
          }
        }
      }
      // Older reports only recorded how many statement types had numeric values.
      const count = /(?<!\d)(\d+) (?:类报表|statement types)/.exec(text)?.[1];
      if (count) {
        const statements = row && isRecord(row.statements) ? row.statements : undefined;
        const value = statements && ['IS', 'BS', 'CF'].filter(k => {
          const statement = statements[k];
          return isRecord(statement) && Array.isArray(statement.indicators) &&
            statement.indicators.some(i => Array.isArray(i?.accounts) && i.accounts.some((a: unknown) =>
              isRecord(a) && Array.isArray(a.values) && a.values.some(v => Number.isFinite(v?.value))));
        }).length;
        const op: Operand | undefined = base && value ? { ...base, field: 'statements', value: String(value),
          basis: 'ratio', unit: '类', currency: '1' } : undefined;
        add(claim('statements', 'statements', op ? [op] : [], op ? calculate('value', [op], count) : gap()));
      }
    }
    // A run ID is provenance, not semantic support for an interpretation.
    if (start === checks.length) {
      const sources = base ? [{ ...base, field: key }] : [];
      add({ ...claim('section-' + index, key, sources, gap('unsupported')), cited: !!base && /\d/.test(text) });
    }
  }
  return { checks, trend };
}

export function verifyReport(report: ResearchReport, outcomes: RunOutcome[], files: FilingSource[]): ReportChecks {
  const { checks, trend } = interfaceChecks(report, outcomes);
  const claims = [...filingChecks(report, files), ...checks];
  const blocked = claims.some(c => c.status === 'contradicted' || (c.status === 'insufficient_evidence' &&
    (c.reason === 'version' || c.reason === 'zero' || c.reason === 'invalid' || c.section != null && c.reason !== 'unsupported')));
  return { reportId: report.id, blocked, claims, ...(!blocked && trend && { trend }) };
}

/** Replace one bound field, never all occurrences of a decimal across the report. */
export function revise(report: ResearchReport, check: CheckedClaim, value: string) {
  if (!check.editable || check.section == null || !Object.hasOwn(patterns, check.id)) return false;
  const section = report.sections[check.section];
  const before = section.summary;
  const after = before.replace(patterns[check.id as keyof typeof patterns], (part, amount) =>
    part.slice(0, -amount.length) + value);
  if (after === before) return false;
  section.summary = after;
  section.evidence.forEach(ref => { ref.claim = after; });
  report.summary = report.summary.replaceAll(before, after);
  return true;
}
