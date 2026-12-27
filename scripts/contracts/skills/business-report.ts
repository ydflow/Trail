import { collectAnnual, rankIndustry, type SegmentPeriod } from './segments.ts';
import type { FinancialEvidenceEnvelope } from '@finagent/core';

const lengths = {
  brief: [200, 500], ranking: [400, 1000], profile: [600, 1200], single: [300, 700],
  full: [1200, 2500], lookup: [100, 300], comparison: [500, 1200],
} as const;
type Mode = keyof typeof lengths;
type Dimension = 'mix' | 'scale' | 'growth' | 'industry';
type PeerSet = {
  source: 'company' | 'web'; organization: string; period: number; taxonomy: string;
  edition?: string;
  counts?: { primary: number; secondary?: number };
  peers: { symbol: string; amount: number }[]; industryTotal?: number;
};
// Historical editions, not a current issuer-to-industry mapping.
const definitions = [
  { name: 'GICS', edition: '2023-03-17', primary: 11, secondary: 25,
    url: 'https://www.msci.com/downloads/documents/indexes/gics/MSCI%20GICS%20Overview.pdf' },
  { name: '申万行业', edition: '2021', primary: 31, secondary: 134,
    url: 'https://news.cnstock.com/news%2Cbwkx-202106-4720043.htm' },
  { name: '中信行业', edition: '2.0', primary: 30,
    url: 'https://finance.sina.com.cn/stock/stockptd/2021-07-25/doc-ikqcfnca8959940.shtml' },
];

function classify(set: PeerSet) {
  const definition = definitions.find(entry => entry.name === set.taxonomy.trim() && entry.edition === set.edition);
  if (set.counts && (!definition || set.counts.primary !== definition.primary ||
      (set.counts.secondary !== undefined && set.counts.secondary !== definition.secondary))) {
    throw new Error('Unverified classification counts');
  }
  return { edition: set.edition, definition: definition?.url };
}

export interface BusinessInput {
  hasProvidedData?: boolean;
  periods: SegmentPeriod[];
  industry?: PeerSet[];
  reports?: FinancialEvidenceEnvelope[];
}

function verifyStatement(p: SegmentPeriod, reports: FinancialEvidenceEnvelope[]) {
  return reports.some(r => r.kind === 'fundamental' && r.instrumentId === p.symbol && !r.stale &&
    r.values.some(v => v.metric === 'revenue' && v.period === 'FY' + p.year && v.unit === p.unit &&
      v.currency === p.currency && v.normalizedValue === p.revenue));
}

// Generate a reference table from normalized annual observations. No retrieval or generation of prose.
export function businessTables(data: BusinessInput) {
  const view = collectAnnual(data.periods, data.hasProvidedData === true);
  const { rows, last } = view;
  if (data.reports && rows.some(p => p.revenue !== undefined && !verifyStatement(p, data.reports!))) {
    throw new Error('Unmatched issuer, period, amount or unit in revenue evidence');
  }
  const industry = (data.industry ?? []).map(set => {
    if (!['company', 'web'].includes(set.source) || !set.organization.trim() || !set.taxonomy.trim() ||
        !Number.isInteger(set.period) || set.period > last.year || !set.peers.some(p => p.symbol === last.symbol)) {
      throw new Error('Incomplete industry evidence');
    }
    return { period: set.period, source: set.source, organization: set.organization, taxonomy: set.taxonomy,
      ...classify(set), ...rankIndustry(set.peers, set.industryTotal) };
  });
  const recentRanks = industry.filter(item => item.period > last.year - 5)
    .map(item => ({ ...item, rank: item.ranking.find(p => p.symbol === last.symbol)!.rank }))
    .sort((a, b) => a.period - b.period);
  const latest = recentRanks.filter(r => r.period === last.year);
  const rankHistory = latest.map(current => {
    if (!current.edition?.trim() && definitions.some(entry => entry.name === current.taxonomy.trim())) return undefined;
    const aligned = recentRanks.filter(r => r.taxonomy === current.taxonomy && r.edition === current.edition &&
      r.organization === current.organization);
    return aligned.length >= 3 && aligned.every((r, i) => !i || r.period === aligned[i - 1]!.period + 1)
      ? aligned.map(r => ({ year: r.period, rank: r.rank })) : undefined;
  });
  const changes = view.changes;
  const previous = rows.length > 1 && rows.at(-2)!.year === last.year - 1 ? rows.at(-2) : undefined;
  const issues: Dimension[] = [];
  if (!last.mix) issues.push('mix');
  if (!view.scaleReady || last.mainShare === undefined) issues.push('scale');
  if (view.computedYoY === undefined || !changes.some(c => c.contribution !== undefined)) issues.push('growth');
  if (!latest.length) issues.push('industry');
  return {
    symbol: last.symbol, year: last.year, basis: last.basis, dimension: last.dimension, currency: last.currency,
    unit: last.unit, mainShare: last.mainShare, total: last.total, mix: last.mix,
    summary: { segments: last.byName.size, total: last.total, yoy: last.yoy ?? view.computedYoY,
      cagr3: view.cagr3, cagr5: view.cagr5, mainShare: last.mainShare, ...last.mix },
    composition: [...last.byName.values()].sort((a, b) => b.value - a.value),
    history: rows.slice(-5).map(({ year, total, yoy, revenue, mainShare }) => ({ year, total, yoy, revenue, mainShare })),
    changes, changedSegments: !!previous && (
      previous.byName.size !== last.byName.size || changes.some(x => !previous.byName.has(x.name))),
    industry, rankHistory, issues,
    sources: rows.map(p => ({ year: p.year, source: p.source, id: p.sourceId })),
  };
}

export interface BusinessDraft {
  mode: Mode; body: string; overview?: string; conclusion?: string; risks?: string[];
  skipped?: Partial<Record<Dimension, string>>; changeNote?: string; growthDriver?: string;
}

export function reviewBusiness(data: BusinessInput, draft: BusinessDraft) {
  const t = businessTables(data);
  const { mode, body } = draft;
  if (!Object.hasOwn(lengths, mode)) throw new Error('Unknown report mode');
  const issues: string[] = [];
  const count = [...body.trim()].length, [low, high] = lengths[mode];
  if (count < low || count > high) issues.push('length');
  const numbers = new Set((body.replaceAll(/(?<=\d),(?=\d{3}\b)/g, '').match(/[-−]?\d+(?:\.\d+)?/g) ?? [])
    .map(token => Number(token.replace('−', '-')).toFixed(2)));
  const hasNumber = (n: number) => numbers.has(n.toFixed(2));
  if (!body.includes(t.symbol) || !hasNumber(t.year)) issues.push('issuer or year');
  if (!hasNumber(t.total) || !body.includes(t.sources.at(-1)!.id)) issues.push('amount or source');
  if (/(?<!\\)\$/.test(body)) issues.push('unescaped dollar');
  if (/建议(?:买入|卖出)|立即(?:买入|卖出)|recommend (?:buying|selling)/i.test(body)) issues.push('advice cue');
  if (/(?:占比|份额)[^\n。]{0,10}(?:变化|提升|下降|增加|减少)\s*[+\-−]?\d+(?:\.\d+)?%/.test(body)) issues.push('percentage points');
  const current = t.industry.filter(r => r.period === t.year);
  if (current.some(r => r.source === 'web') && !/网络公开资料/.test(body)) issues.push('web disclosure');
  if (mode === 'ranking' || mode === 'full' || mode === 'profile') {
    for (const r of current) {
      if (!body.includes(r.taxonomy) || !body.includes(r.organization) ||
          (r.edition && !body.includes(r.edition))) issues.push('ranking provenance');
      if (mode === 'ranking' && r.ranking.some(p => !body.includes(p.symbol))) issues.push('peer symbols');
    }
    if (mode === 'ranking' && !current.length) issues.push('missing ranking');
  }
  if (mode === 'full') {
    for (const [key, text] of [['overview', draft.overview], ['conclusion', draft.conclusion]] as const) {
      if (!text?.trim() || [...text.trim()].length > 150 || /[\r\n]/.test(text) || !body.includes(text)) issues.push(key);
    }
    if (!draft.risks || ![2, 3].includes(draft.risks.length) || new Set(draft.risks).size !== draft.risks.length || draft.risks.some(r => !r.trim() || !body.includes(r))) {
      issues.push('risks');
    }
    if (!body.includes(t.dimension) && !body.includes(({ product: '产品', region: '地区', customer: '客户', division: '板块' })[t.dimension])) {
      issues.push('dimension');
    }
    const hasNote = (text?: string) => !!text?.trim() && body.includes(text);
    for (const issue of t.issues) if (!hasNote(draft.skipped?.[issue])) issues.push('unexplained ' + issue);
    if (t.changedSegments && !hasNote(draft.changeNote)) issues.push('basis change');
    if (!t.issues.includes('growth') && !hasNote(draft.growthDriver)) issues.push('growth driver');
    if (t.sources.some(s => !body.includes(s.id))) issues.push('source appendix');
    if (Object.values(t.summary).filter(x => x !== undefined).length < 6) issues.push('sparse summary');
    if (t.mix && (!/\b(?:CR1|CR3|HHI)\b/i.test(body) || ![t.mix.cr1, t.mix.cr3, t.mix.hhi].some(hasNumber))) {
      issues.push('concentration');
    }
  }
  const tables = mode === 'profile' ? {
    ...t, composition: t.composition.slice(0, 5), omittedCount: Math.max(0, t.composition.length - 5),
  } : t;
  return { issues: [...new Set(issues)], tables };
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) throw new Error('Expected a JSON file containing annual data and an optional draft');
  try {
    const { data, draft } = await Bun.file(file).json();
    const result = draft ? reviewBusiness(data, draft) : { tables: businessTables(data), issues: [] };
    console.log(JSON.stringify(result, null, 2));
    if (result.issues.length) process.exitCode = 1;
  } catch {
    console.error('Invalid or incompatible business evidence');
    process.exitCode = 2;
  }
}
