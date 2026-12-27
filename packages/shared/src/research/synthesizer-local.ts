import type {
  CapabilityRunStatus,
  ResearchReport,
  ResearchSection,
  ResearchStance,
  ResearchSynthesis,
  ResearchSynthesisInput,
  ResearchSynthesizer,
  ResearchVerdict,
} from '@finagent/core';
import { CAPABILITY_TITLES as SECTION_TITLES } from './planner.ts';
import { topics } from './request.ts';
import { isRecord } from '../guards.ts';
import { formatMarketPrice } from '../capabilities/format-price.ts';
import { isMainlandStockSymbol } from '@finagent/core';
import { collections, describeStatements, statementSnapshot } from './financial-facts.ts';

/**
 * Deterministic, honest synthesizer backing tests and the LocalRuntime path.
 *
 * Verdicts are derived only from the structured `dataBundle` with transparent
 * heuristics; a capability that did not succeed (or has no derivable signal)
 * yields `unavailable` with explicit text. It never fabricates prose or
 * invents values.
 */

export class LocalResearchSynthesizer implements ResearchSynthesizer {
  async synthesize(
    input: ResearchSynthesisInput,
    _signal?: AbortSignal
  ): Promise<ResearchSynthesis> {
    const data = parseBundle(input.dataBundle);
    if (input.plan) return summarizeFacts(input, input.plan, data);
    const runs = new Map(input.runs.map((run) => [run.capabilityId, run]));
    const planned = input.plannedCapabilities;

    const successful = input.runs.filter((run) => run.status === 'success').length;
    const confidence = Math.min(0.8, Math.max(0.2, successful / Math.max(1, planned.length)));

    const verdicts = planned.map((capabilityId) => {
      const run = runs.get(capabilityId);
      return verdictFor(capabilityId, run?.status ?? 'unavailable', data[capabilityId]);
    });

    const stance = majorityStance(verdicts);
    const zh = input.locale === 'zh-CN';
    const bull: string[] = [], bear: string[] = [];
    const sections = planned.map((key, index) => {
      const title = (zh ? titles[key] : SECTION_TITLES[key]) ?? key;
      const verdict = verdicts[index];
      const point = verdictPoint(title, verdict, zh);
      if (point) (verdict === 'positive' ? bull : bear).push(point);
      return { key, title, verdict, summary: sectionSummary(title, verdict, zh, runs.get(key)) };
    });

    return {
      summary: (input.question ? input.question + '\n' : '') + summaryText(input.symbol, verdicts, zh),
      stance,
      confidence,
      sections,
      bullCase: bull,
      bearCase: bear,
      catalysts: [],
      risks: [],
    };
  }
}

function verdictPoint(title: string, verdict: ResearchVerdict, zh: boolean): string | undefined {
  if (verdict === 'positive') return zh ? title + '呈正向信号。' : title + ' is favorable.';
  if (verdict === 'negative') return zh ? title + '呈负向信号。' : title + ' is unfavorable.';
  return undefined;
}

export function isRuleReport({ symbol, summary, sections }: ResearchReport): boolean {
  const verdicts = sections.map((section) => section.verdict);
  return [true, false].some((zh) => summary.endsWith(summaryText(symbol, verdicts, zh)));
}

export function isVerdictPoint(point: string, { title, verdict }: ResearchSection): boolean {
  return [true, false].some((zh) => point === verdictPoint(title, verdict, zh));
}

function parseBundle(dataBundle: string): Record<string, unknown> {
  if (!dataBundle) return {};
  try {
    const parsed = JSON.parse(dataBundle);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const titles: Record<string, string> = {
  'market.quote': '报价', 'market.kline': '日线', 'market.intraday': '分时', 'market.trades': '逐笔成交',
  'market.capitalFlow': '资金流向', 'market.sentiment': '市场情绪', 'market.status': '交易状态',
  'market.depth': '盘口', 'company.valuation': '估值', 'company.financials': '财报', 'company.profile': '公司概况',
  'company.dividends': '分红', 'company.earnings': '盈利预期', 'company.ratings': '机构评级',
  'research.news': '新闻', 'research.events': '事件', 'portfolio.positions': '持仓', 'portfolio.summary': '组合概览',
};

/** Only render structured facts. Neither the question nor provider prose belongs in Markdown. */
function summarizeFacts(
  input: ResearchSynthesisInput, plan: NonNullable<ResearchSynthesisInput['plan']>, data: Record<string, unknown>,
): ResearchSynthesis {
  const zh = input.locale === 'zh-CN';
  const { symbol, question, timeZone } = plan.request;
  const clock = new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const stamp = (item: unknown) => {
    const ms = (field(item, 'timestamp') ?? 0) * 1000;
    return ms > 0 && ms <= (plan.cutoffMs ?? 8.64e15) ? ms : 0;
  };
  const price = (v: number) => symbol.endsWith('.HK') ? 'HK$' + v.toFixed(2)
    : symbol.endsWith('.SG') ? 'S$' + v.toFixed(2) : formatMarketPrice(symbol, v);
  const runs = new Map(input.runs.map(run => [run.capabilityId, run]));
  const sections = plan.capabilityIds.map(key => {
    const title = (zh ? titles[key] : key === 'market.quote' ? 'Quote' : SECTION_TITLES[key]) ?? key;
    const fact = (summary: string, verdict: ResearchVerdict = 'unavailable') => ({ key, title, summary, verdict });
    const run = runs.get(key);
    if (run?.status !== 'success') {
      if (run?.error === 'AS_OF_FUTURE') {
        return fact(zh ? '数据晚于截止时点，已排除。' : 'The data falls after the cutoff and was excluded.');
      }
      if (run?.error?.startsWith('AS_OF_')) {
        return fact(zh ? '无法核实该时点的资料，已排除。' : 'No verifiable data at the cutoff.');
      }
      return fact(run?.status === 'failed'
        ? (zh ? '取数失败，无法判断。' : 'Retrieval failed.')
        : (zh ? '没有可用资料。' : 'No data available.'));
    }
    const item = data[key];
    if (isRecord(item) && item.symbol !== undefined && item.symbol !== symbol) {
      return fact(zh ? '证券不匹配，已排除。' : 'Listing mismatch. Data excluded.');
    }
    const source = run.provenance;
    const mainland = source && !source.stale && (source.providerId ?? source.provider) === 'tushare' &&
      isMainlandStockSymbol(symbol) && isRecord(item) && item.symbol === symbol;
    const daily = mainland && !item.timestampUnverified && stamp(item) > 0 && stamp(item) <= source.fetchedAt;
    if (key === 'company.profile' && mainland) {
      // Only use exchange codes and an ISO calendar date, never provider prose.
      const exchange = symbol.endsWith('.SH') ? 'SSE' : 'SZSE';
      if (item.exchange !== exchange) return fact(zh ? '无法核实上市交易所。' : 'Listing exchange unavailable.');
      const name = zh ? (exchange === 'SSE' ? '上交所' : '深交所') : exchange;
      const date = item.listDate;
      const listed = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Date.parse(date) <= source.fetchedAt && new Date(date).toISOString().startsWith(date);
      const detail = listed ? (zh ? '，上市日期 ' : ', listed on ') + date : '';
      return fact(name + detail + (zh ? '。' : '.'), 'neutral');
    }
    if (key === 'market.capitalFlow' && mainland) {
      const amount = field(item, 'netAmount');
      if (!daily || amount === null || Math.abs(amount) > Number.MAX_SAFE_INTEGER) {
        return fact(zh ? '缺少可核实的资金净额或交易时间。' : 'Net flow or trading time unavailable.');
      }
      // The adapter has already converted net_mf_amount into yuan. The size buckets are independent.
      const value = amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const at = clock.format(stamp(item)) + ' ' + timeZone;
      return fact(zh ? '资金净额 ' + value + ' 元（' + at + '）。' : 'Net flow ' + value + ' CNY (' + at + ').', 'neutral');
    }
    if (key === 'market.quote') {
      const last = field(item, 'lastPrice');
      const at = stamp(item);
      if (!at || (mainland && !daily)) return fact(zh ? '缺少可核实的报价时间。' : 'Quote time unavailable.');
      if (last === null || last <= 0) return fact(zh ? '缺少有效价格。' : 'Price unavailable.');
      const change = field(item, 'change');
      const move = change === null ? '' : (zh ? '，较前收 ' : ', change vs. previous close ') +
        (change > 0 ? '+' : '') + change.toFixed(2);
      const info = data['company.profile'];
      // Current snapshot only. Never substitute annual EPS or the provider's unqualified P/E.
      const eps = isRecord(info) && info.symbol === symbol && info.currency === 'CNY' &&
        !plan.cutoffMs && /^\d{6}\.(SH|SZ)$/.test(symbol) ? field(info, 'epsTtm') : null;
      const ratio = eps != null && eps > 0 ? ' · PE-TTM ' + (last / eps).toFixed(2) : '';
      const volume = field(item, 'volume');
      const shares = daily && volume !== null && Number.isSafeInteger(volume) && volume >= 0
        ? (zh ? '，成交量 ' : ', Volume ') + volume.toLocaleString('en-US') + (zh ? ' 股' : ' shares') : '';
      const label = daily ? (zh ? '收盘价 ' : 'Close ') : '';
      return fact(label + `${price(last)} (${clock.format(at)} ${timeZone})${move}${shares}${ratio}` + (zh ? '。' : '.'),
        verdictFor(key, 'success', item));
    }
    if (key === 'market.kline') {
      const bars = Array.isArray(item) ? item : [];
      const valid = bars.every((bar, i) => isRecord(bar) && bar.symbol === symbol &&
        (field(bar, 'close') ?? 0) > 0 && stamp(bar) > (i ? stamp(bars[i - 1]) : 0));
      if (!valid || bars.length < 2) return fact(zh ? '可比收盘价不足两条。' : 'Fewer than two comparable closes.');
      const point = (bar: typeof bars[number]) => clock.format(stamp(bar)).slice(0, 10) + ' ' + price(bar.close);
      const range = point(bars[0]) + ' → ' + point(bars.at(-1));
      return fact(zh ? `${bars.length} 根日线的首尾收盘价为 ${range}。` : `First and last closes over ${bars.length} bars: ${range}.`,
        verdictFor(key, 'success', bars));
    }
    if (key === 'company.valuation') {
      if (!isRecord(item) || item.symbol !== symbol) {
        return fact(zh ? '缺少可核实的证券标识。' : 'Listing identifier unavailable.');
      }
      const pe = field(item, 'pe');
      const pb = field(item, 'pb');
      const earnings = pe !== null && pe > 0
        ? (zh ? '市盈率 ' : 'P/E ') + pe : (zh ? '缺少有效的正市盈率' : 'No positive P/E available');
      return fact(earnings + (pb === null ? '' : (zh ? '，市净率 ' : ', P/B ') + pb) + (zh ? '。' : '.'));
    }
    if (key === 'company.financials') {
      if (mainland) {
        const snapshot = statementSnapshot(item, symbol, question, source.fetchedAt, plan.cutoffMs, zh);
        if (!snapshot) return fact(zh ? '缺少可核实的合并报表或披露日期。' : 'No dated consolidated statements available.');
        return fact(describeStatements(snapshot, zh), snapshot.lines.some(s => s.reading) ? 'neutral' : 'unavailable');
      }
      const statements = isRecord(item) && isRecord(item.statements) ? item.statements : {};
      const count = ['IS', 'BS', 'CF'].filter(k => {
        const s = statements[k];
        return isRecord(s) && Array.isArray(s.indicators) && s.indicators.some(indicator =>
          Array.isArray(indicator?.accounts) && indicator.accounts.some((a: unknown) =>
            isRecord(a) && Array.isArray(a.values) && a.values.some(v => field(v, 'value') !== null)));
      }).length;
      return fact(count === 0 ? (zh ? '缺少可核实的报表数值。' : 'No verifiable statement values.')
        : zh ? `可查 ${count} 类报表，具体科目和财期仍需核对。`
          : `${count} statement types contain data. Verify the line items and fiscal periods.`);
    }
    return fact(zh ? '本地规则无法对这项资料作出判断。' : 'Local rules cannot assess this source.');
  });
  const requested = sections.filter(section => topics[section.key]?.test(question));
  const summary = requested.map(s => s.title + (zh ? ' · ' : ' — ') + s.summary);
  if (!requested.length) {
    summary.push(zh ? '本次计划未识别到对应的研究指标，请核对问题与资料范围。'
      : 'No requested metric matched the plan. Check the question and sources.');
  }
  if (collections.test(question) && /需求|demand/i.test(question) &&
      requested.some(s => s.key === 'company.financials' && s.verdict !== 'unavailable')) {
    summary.unshift(zh ? '仅凭合同负债和销售收现，无法判断终端需求强弱。'
      : 'Contract liabilities and sales receipts alone cannot establish end demand.');
  } else if (/原因|为何|为什么|导致|能否?说明|意味着|归因|因果|引发|证明|why|caus|imply|explain|prove/i.test(question)) {
    summary.unshift(zh ? '现有资料不足以判断因果关系。' : 'The available evidence cannot establish causation.');
  }
  // The legacy wire format requires a stance even for facts-only reports.
  return { summary: summary.join(' '), stance: 'neutral', confidence: 0, sections,
    bullCase: [], bearCase: [], catalysts: [], risks: [] };
}

function verdictFor(
  capabilityId: string,
  status: CapabilityRunStatus,
  data: unknown
): ResearchVerdict {
  if (status !== 'success') return 'unavailable';

  switch (capabilityId) {
    case 'market.quote': {
      const change = field(data, 'change');
      if (change === null) return 'unavailable';
      return change > 0 ? 'positive' : change < 0 ? 'negative' : 'neutral';
    }
    case 'market.kline': {
      if (!Array.isArray(data) || data.length < 2) return 'unavailable';
      const first = field(data[0], 'close');
      const last = field(data[data.length - 1], 'close');
      if (first === null || last === null) return 'unavailable';
      return last > first ? 'positive' : last < first ? 'negative' : 'neutral';
    }
    case 'company.valuation': {
      const pe = field(data, 'pe');
      if (pe === null) return 'unavailable';
      if (pe < 18) return 'positive';
      if (pe > 40) return 'negative';
      return 'neutral';
    }
    default:
      // Data is present but there is no honest, deterministic directional
      // signal to extract for this dimension.
      return 'neutral';
  }
}

function majorityStance(verdicts: ResearchVerdict[]): ResearchStance {
  let positive = 0;
  let negative = 0;
  for (const verdict of verdicts) {
    if (verdict === 'positive') positive += 1;
    else if (verdict === 'negative') negative += 1;
  }
  if (positive > negative) return 'bullish';
  if (negative > positive) return 'bearish';
  return 'neutral';
}

function sectionSummary(
  title: string,
  verdict: ResearchVerdict,
  zh: boolean,
  run?: { error?: string }
): string {
  if (zh) {
    const labels = { positive: '呈正向信号。', negative: '呈负向信号。', neutral: '信号中性。', unavailable: '数据不足，无法判断。' };
    return title + labels[verdict];
  }
  switch (verdict) {
    case 'unavailable':
      return run?.error ? `${title} unavailable: ${run.error}` : `${title} data unavailable.`;
    case 'positive':
      return `${title} reads positive.`;
    case 'negative':
      return `${title} reads negative.`;
    default:
      return `${title} reads neutral.`;
  }
}

function summaryText(symbol: string, verdicts: ResearchVerdict[], zh: boolean): string {
  const positive = verdicts.filter((v) => v === 'positive').length;
  const negative = verdicts.filter((v) => v === 'negative').length;
  const unavailable = verdicts.filter((v) => v === 'unavailable').length;
  if (zh) return `${symbol} 正向信号 ${positive} 项，负向信号 ${negative} 项，无法判断 ${unavailable} 项。`;
  return `${symbol}: ${positive} positive, ${negative} negative, ${unavailable} unavailable signals.`;
}

function field(data: unknown, key: string): number | null {
  if (data && typeof data === 'object') {
    const value = (data as Record<string, unknown>)[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return key === 'pe' && value <= 0 ? null : value;
    }
  }
  return null;
}
