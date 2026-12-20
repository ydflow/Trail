import type { EffectiveResearchPlan, ResearchRole, ResearchSynthesis, SupportedLocale } from '@finagent/core';
import type { RunOutcome } from '../capabilities/executor.ts';
import { dataForModel } from '../capabilities/model-data.ts';
import { isRecord } from '../guards.ts';
import { configuredRoles, topics } from './request.ts';
import { collections } from './financial-facts.ts';
import { INJECTION_DEFENSE_RULES, sanitizeUntrustedText } from './sanitize.ts';
import { createCodeError } from '../agent/errors.ts';

export interface RoleAccess {
  runRole?: (role: ResearchRole, prompt: string) => Promise<string>;
  readNotes?: () => Promise<string[]>;
}

const fields: Record<string, string[]> = {
  'market.quote': ['timestamp', 'lastPrice', 'change', 'changePercent', 'volume'],
  'market.kline': ['timestamp', 'open', 'close', 'high', 'low', 'volume'],
  'market.intraday': ['timestamp', 'price', 'volume'],
  'market.trades': ['timestamp', 'price', 'volume'],
  'market.capitalFlow': ['timestamp', 'netAmount'],
  'market.sentiment': ['temperature', 'valuation', 'sentiment'],
  'company.profile': ['eps', 'epsTtm', 'bps', 'dividend', 'totalShares'],
  'company.valuation': ['timestamp', 'pe', 'pb', 'peTtm', 'totalMarketValue'],
  'company.dividends': ['exDate', 'paymentDate'],
  'company.earnings': ['startDate', 'endDate', 'epsMean'],
  'company.ratings': ['target', 'updatedAt'],
};

const listingRequired = new Set([
  'market.quote', 'market.kline', 'market.intraday', 'market.capitalFlow',
  'company.profile', 'company.valuation', 'company.ratings',
]);

// Project from admitted data only. Never serialize a provider object, summary,
// provenance, model response, local note, tool argument or error into a prompt.
function excerpt(key: string, data: unknown, symbol: string): unknown[] {
  const rows = Array.isArray(data) ? data : [data];
  const projected: unknown[] = [];
  for (const row of rows.slice(-10)) {
    if (!isRecord(row) || (row.symbol !== undefined && row.symbol !== symbol)) continue;
    if (listingRequired.has(key) && row.symbol !== symbol) continue;
    if (key === 'research.news') {
      if (!Array.isArray(row.symbols) || !row.symbols.includes(symbol) ||
          typeof row.title !== 'string' || !Number.isFinite(row.timestamp)) continue;
      const title = sanitizeUntrustedText(row.title, { mode: 'strict', maxLength: 200 }).text;
      if (title) projected.push({ title, timestamp: row.timestamp });
    } else if (key === 'research.events') {
      if (row.symbol === symbol && Number.isFinite(row.date) && (row.type === 'financial' || row.type === 'report')) {
        projected.push({ date: row.date, type: row.type });
      }
    } else if (key === 'market.depth' && row.symbol === symbol) {
      for (const side of ['bids', 'asks']) {
        const levels = row[side];
        if (Array.isArray(levels) && Number.isFinite(levels[0]?.price) && Number.isFinite(levels[0]?.volume)) {
          projected.push({ side, price: levels[0].price, volume: levels[0].volume });
        }
      }
    } else if (key === 'market.status') {
      if (typeof row.market === 'string' && /^[A-Z]{2,5}$/.test(row.market) &&
          typeof row.status === 'string' && /^[A-Za-z_ -]{1,32}$/.test(row.status)) {
        projected.push({ market: row.market, status: row.status });
      }
    } else if (key === 'company.financials') {
      if (row.symbol !== symbol || !isRecord(row.statements)) continue;
      for (const kind of ['IS', 'BS', 'CF']) {
        const statement = row.statements[kind];
        if (!isRecord(statement) || !Array.isArray(statement.indicators)) continue;
        for (const indicator of statement.indicators) {
          if (!Array.isArray(indicator?.accounts)) continue;
          for (const account of indicator.accounts) {
            if (!Array.isArray(account?.values) || typeof account.field !== 'string' ||
                !/^[A-Za-z0-9_]{1,64}$/.test(account.field)) continue;
            const values = account.values.filter((v: unknown) => isRecord(v) && Number.isFinite(v.value) &&
              Number.isFinite(v.fpEnd)).slice(0, 3).map(({ fpEnd, value }: { fpEnd: number; value: number }) => ({ fpEnd, value }));
            if (values.length) projected.push({ kind, field: account.field, values });
            if (projected.length === 12) return projected;
          }
        }
      }
    } else if (fields[key]) {
      const values = fields[key].filter(field => Number.isFinite(row[field]));
      if (values.some(field => field !== 'timestamp')) {
        projected.push(Object.fromEntries(values.map(field => [field, row[field]])));
      }
    }
  }
  return projected;
}

const roleTitles = { market: '公开行情', company: '财务分析', research: '公告与事件', report: '报告' };
const assessments = { supports: '支持', challenges: '存在反证', insufficient: '证据不足' } as const;

/** Persist only a choice among admitted identifiers and a bounded assessment.
 * Arbitrary generated claims or echoed private questions cannot become evidence. */
function review(response: string, keys: string[], zh: boolean) {
  try {
    const { focus, assessment } = JSON.parse(response);
    if (keys.includes(focus) && typeof assessment === 'string' && Object.hasOwn(assessments, assessment)) {
      return focus + ' · ' + (zh ? assessments[assessment as keyof typeof assessments] : assessment);
    }
  } catch { /* Invalid replies are a visible gap, never free-text report content. */ }
  return zh ? '模型未提供有效引用，已忽略其判断。' : 'No valid model citation. Assessment omitted.';
}

export async function reviewPlan(
  plan: EffectiveResearchPlan, outcomes: RunOutcome[], synthesis: ResearchSynthesis, locale: SupportedLocale | undefined,
  access: RoleAccess, charge: () => Promise<void>, signal?: AbortSignal,
): Promise<ResearchSynthesis> {
  const { symbol, question, timeZone, cutoff, permissions } = plan.request;
  const zh = locale === 'zh-CN';
  const lines = [synthesis.summary];
  if (plan.request.mode === 'debate' && collections.test(question) && /需求|demand/i.test(question)) {
    lines.push(zh ? '还需对照实际销量、渠道库存和结算条款。'
      : 'Check actual sales volumes, channel inventories and payment terms.');
  } else if (plan.request.mode === 'debate') {
    const positive = synthesis.sections.filter(s => s.verdict === 'positive').map(s => s.title);
    const negative = synthesis.sections.filter(s => s.verdict === 'negative').map(s => s.title);
    lines.push(zh
      ? '交叉核对 · 走高指标：' + (positive.join('、') || '暂无') + '。走低指标：' + (negative.join('、') || '暂无') + '。'
      : 'Cross-check · Rising: ' + (positive.join(', ') || 'none') + '. Falling: ' + (negative.join(', ') || 'none') + '.');
  }
  for (const role of configuredRoles(plan.request)) {
    if (!permissions.externalModel || !plan.externalModel || !access.runRole) {
      throw createCodeError('RESEARCH_PERMISSION_DENIED', 'External role access denied.');
    }
    const facts = new Map<string, unknown[]>();
    for (const { record, result } of outcomes) {
      const key = record.capabilityId;
      if (!plan.capabilityIds.includes(key) || (role !== 'report' && !key.startsWith(role + '.')) ||
          record.status !== 'success' || !result || result.provenance.stale || record.provenance?.stale) continue;
      const values = excerpt(key, dataForModel(key, result), symbol);
      if (values.length) facts.set(key, values);
    }
    const title = zh ? roleTitles[role] : role;
    if (!facts.size) {
      lines.push(title + (zh ? ' · 缺少可核对的公开资料，未调用模型。' : ' · No verifiable facts. Model skipped.'));
      continue;
    }
    const prompt = [
      INJECTION_DEFENSE_RULES,
      'Assess the question using only these facts. Do not infer causation. Return a JSON object with exactly two string fields.',
      'For "focus" copy ONE of these top-level keys exactly, without a field name, array index or prefix: ' +
        JSON.stringify([...facts.keys()]),
      'For "assessment" copy one of ["supports","challenges","insufficient"]. Never translate these identifiers.',
      JSON.stringify({ symbol, question, timeZone, cutoff, facts: Object.fromEntries(facts) }),
    ].join('\n');
    signal?.throwIfAborted();
    await charge();
    signal?.throwIfAborted();
    const response = await access.runRole(role, prompt);
    signal?.throwIfAborted();
    lines.push((zh ? '模型意见 · ' : 'Model assessment · ') + title + ' · ' + review(response, [...facts.keys()], zh));
  }
  if (permissions.personalNotes) {
    if (cutoff !== undefined || !access.readNotes) throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Note access denied.');
    signal?.throwIfAborted();
    const notes = await access.readNotes();
    signal?.throwIfAborted();
    // Notes stay in this stack frame. Only counts can cross into the checkpoint.
    const matching = notes.filter(note => plan.capabilityIds.some(key => topics[key]?.test(note))).length;
    lines.push(zh ? '本机核对个人笔记 ' + notes.length + ' 条，其中 ' + matching + ' 条涉及计划指标。'
      : 'Local note review: ' + matching + ' of ' + notes.length + ' notes mention planned metrics.');
  }
  return { ...synthesis, summary: lines.join('\n') };
}
