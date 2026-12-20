import { createHash } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import type {
  CapabilityRegistry, EffectiveResearchPlan, ResearchExecutionIdentity, ResearchRequestV1, ResearchRole,
} from '@finagent/core';
import { publicDecisionRoute } from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';
import { isStrategyId, RESEARCH_STRATEGIES } from '../strategies/presets.ts';
import { decisionRoute, identifier, segmentId } from '../filings/validation.ts';
import { planForStrategy } from './planner.ts';

const strict = { additionalProperties: false };
const roles = ['market', 'company', 'research', 'report'] as const satisfies ResearchRole[];
const roleModel = Type.Optional(Type.Union([Type.Literal('local'), Type.Literal('configured')]));
const schema = Type.Object({
  version: Type.Literal(1),
  symbol: Type.String({ maxLength: 32 }),
  question: Type.String({ minLength: 1, maxLength: 1000 }),
  cutoff: Type.Optional(Type.String({ maxLength: 16 })),
  timeZone: Type.String({ minLength: 1, maxLength: 100 }),
  mode: Type.Union([Type.Literal('quick'), Type.Literal('standard'), Type.Literal('debate')]),
  allowedSources: Type.Array(Type.Union([Type.Literal('market'), Type.Literal('company'), Type.Literal('research')]),
    { minItems: 1, maxItems: 3, uniqueItems: true }),
  filingRefs: Type.Optional(Type.Array(Type.Object({ documentId: identifier, segmentId }, strict),
    { minItems: 1, maxItems: 12, uniqueItems: true })),
  strategyId: Type.String({ maxLength: 32 }),
  model: Type.Literal('local'),
  options: Type.Optional(Type.Object({
    tools: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 64 }),
      { minItems: 1, maxItems: 16, uniqueItems: true })),
    probe: Type.Optional(Type.Boolean()),
    decisionRoute,
    followUp: Type.Optional(Type.Boolean()),
    decision: Type.Optional(Type.Union([Type.Literal('single'), Type.Literal('multi')])),
    maxMinutes: Type.Optional(Type.Integer({ minimum: 1, maximum: 60 })),
    roles: Type.Optional(Type.Object({
      market: roleModel, company: roleModel, research: roleModel, report: roleModel,
    }, strict)),
  }, strict)),
  permissions: Type.Object({
    personalNotes: Type.Boolean(), portfolio: Type.Literal(false), externalModel: Type.Boolean(),
  }, strict),
  budget: Type.Object({
    toolCalls: Type.Integer({ minimum: 1, maximum: 16 }), modelCalls: Type.Integer({ minimum: 1, maximum: 10 }),
  }, strict),
}, strict);

function denied(): never {
  throw createCodeError('RESEARCH_PERMISSION_DENIED', 'Review the read-only sources and permissions for this plan.');
}

function invalidTime(): never {
  throw createCodeError('RESEARCH_CUTOFF_INVALID', 'Choose a valid, unambiguous local time and IANA time zone.');
}

function plainRecord(value: object) {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function configuredRoles(request: Pick<ResearchRequestV1, 'options'>): ResearchRole[] {
  return roles.filter(role => request.options?.roles?.[role] === 'configured');
}

export function parseRequest(input: unknown): ResearchRequestV1 {
  if (!Value.Check(schema, input)) {
    const field = Value.Errors(schema, input).First()?.path.split('/')[1];
    if (field === 'permissions' || field === 'model' || field === 'allowedSources') denied();
    if (field === 'timeZone' || field === 'cutoff') invalidTime();
    throw createCodeError('RESEARCH_REQUEST_INVALID', 'Invalid research request or budget.');
  }
  // TypeBox validates array elements and property values. Also reject named array
  // properties and inherited grants on direct (non-IPC) calls.
  if (!plainRecord(input.permissions) || Object.keys(input.allowedSources).length !== input.allowedSources.length) denied();
  if (!plainRecord(input) || !plainRecord(input.budget)) {
    throw createCodeError('RESEARCH_REQUEST_INVALID', 'Expected plain request and budget records.');
  }
  const symbol = input.symbol.trim().toUpperCase();
  if (!/^(?:[0-9]{6}\.(?:SH|SZ)|[A-Z0-9]{1,6}\.(?:US|HK|SG|HAS))$/.test(symbol)) {
    throw createCodeError('RESEARCH_SYMBOL_INVALID', 'Research requires a valid market symbol.');
  }
  if (!isStrategyId(input.strategyId)) {
    throw createCodeError('RESEARCH_STRATEGY_INVALID', 'Unknown research strategy.');
  }
  const question = input.question.trim();
  if (!question) throw createCodeError('RESEARCH_REQUEST_INVALID', 'A research question is required.');
  const { options, filingRefs } = input;
  if (filingRefs && (!input.allowedSources.includes('company') || Object.keys(filingRefs).length !== filingRefs.length ||
      !filingRefs.every(plainRecord))) denied();
  const { personalNotes, externalModel } = input.permissions;
  if ((options && !plainRecord(options)) || (options?.roles && !plainRecord(options.roles)) ||
      (options?.tools && Object.keys(options.tools).length !== options.tools.length)) denied();
  // A legacy request has no UI for explicitly granting sensitive access.
  if (personalNotes && (!options || input.cutoff !== undefined)) denied();
  if (options?.decisionRoute && (!plainRecord(options.decisionRoute) || !options.decision)) denied();
  const configured = configuredRoles({ options });
  if (externalModel !== (configured.length > 0)) denied();
  if ((options?.decision && !filingRefs?.length) || (options?.probe && !options.decision)) denied();
  const decisions = options?.decision === 'multi' ? 3 : options?.decision ? 1 : 0;
  if (input.budget.modelCalls !== 1 + configured.length + decisions + (options?.probe ? 2 : 0)) {
    throw createCodeError('RESEARCH_REQUEST_INVALID', 'Review the synthesis, role and decision budgets.');
  }

  // Rebuild in canonical field order. No references to renderer-owned objects survive.
  return {
    version: 1, symbol, question, ...(input.cutoff !== undefined ? { cutoff: input.cutoff } : {}),
    timeZone: input.timeZone, mode: input.mode, allowedSources: [...input.allowedSources].sort(),
    ...(filingRefs && { filingRefs: filingRefs.map(({ documentId, segmentId }) => ({ documentId, segmentId })) }),
    strategyId: input.strategyId, model: 'local',
    ...(options && { options: {
      ...(options.tools && { tools: [...options.tools] }),
      ...(options.probe && { probe: true }),
      ...(options.decisionRoute && { decisionRoute: publicDecisionRoute(options.decisionRoute) }),
      ...(options.decision && { decision: options.decision }),
      ...(options.followUp !== undefined && { followUp: options.followUp }),
      ...(options.maxMinutes !== undefined && { maxMinutes: options.maxMinutes }),
      ...(options.roles && { roles: Object.fromEntries(roles.filter(role => options.roles![role] !== undefined)
        .map(role => [role, options.roles![role]])) }),
    } }),
    permissions: { personalNotes, portfolio: false, externalModel },
    budget: { toolCalls: input.budget.toolCalls, modelCalls: input.budget.modelCalls },
  };
}

function resolveCutoff({ cutoff, timeZone }: ResearchRequestV1, now: number): number | undefined {
  // Some runtimes also accept numeric UTC offsets. Requests must name a time zone.
  if (!/^[A-Za-z][A-Za-z0-9_+./-]*$/.test(timeZone)) invalidTime();
  let clock: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat('en-GB', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch {
    invalidTime();
  }
  if (cutoff === undefined) return undefined;

  // A UTC-shaped number for wall-clock arithmetic only. Round-trip to catch date rollover.
  const wall = Date.parse(cutoff + ':00Z');
  if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 16) !== cutoff) invalidTime();
  function localClock(ms: number): number {
    const parts = Object.fromEntries(clock.formatToParts(ms).map(part => [part.type, part.value]));
    const date = new Date(0);
    date.setUTCFullYear(+parts.year, +parts.month - 1, +parts.day);
    date.setUTCHours(+parts.hour, +parts.minute, +parts.second);
    return date.getTime();
  }

  // Try the offsets on either side of a possible transition, including non-hour
  // transitions. A gap has zero matching instants, a fold has more than one.
  const day = 86_400_000;
  const candidates = new Set([wall - day, wall, wall + day].map(t => wall - (localClock(t) - t)));
  const matches = [...candidates].filter(t => localClock(t) === wall);
  if (matches.length !== 1) invalidTime();
  if (!Number.isFinite(now) || matches[0] > now) {
    throw createCodeError('RESEARCH_CUTOFF_FUTURE', 'The research cutoff cannot be in the future.');
  }
  return matches[0];
}

export const topics: Record<string, RegExp> = {
  'market.quote': /行情|股价|报价|现价|收盘价|成交量|涨跌|涨幅|跌幅|quote|price|\b(?:previous close|closing|volume)\b/i,
  'market.kline': /日线|周线|K线|趋势|走势|kline|trend|candlestick/i,
  'market.intraday': /分时|日内|intraday/i,
  'market.capitalFlow': /资金流|资金净额|净流入|净流出|capital flow|net (?:in|out)?flow/i,
  'market.depth': /盘口|买卖盘|order book/i,
  'market.trades': /逐笔|成交明细|trades/i,
  'market.sentiment': /情绪|sentiment/i,
  'market.status': /开市|休市|market status/i,
  'company.profile': /公司概况|公司简介|主营|上市日期|上市时间|profile|listing date/i,
  'company.valuation': /估值|市盈率|市净率|valuation|\b(?:pe|pb)\b/i,
  'company.financials': /财务|财报|报表|负债|利润|营收|收入|总资产|资产总|毛利|现金流|收现|渠道回款|销售商品.{0,12}收到的现金|financial|revenue|cash flow|profit|total (?:assets|liabilities)|contract liabilities|cash received from sales|sales receipts/i,
  'company.dividends': /分红|股息|派息|dividend/i,
  'company.earnings': /盈利|每股收益|业绩预期|eps|earnings/i,
  'company.ratings': /评级|目标价|rating/i,
  'research.news': /新闻|公告|消息|news/i,
  'research.events': /事件|日历|催化|event|calendar/i,
};

function digest(value: unknown): string {
  return 'sha256:' + createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function publicScope(
  input: unknown, registry: CapabilityRegistry, identity: ResearchExecutionIdentity, now: number,
  notesAvailable: boolean,
) {
  const request = parseRequest(input);
  if (request.permissions.personalNotes && !notesAvailable) denied();
  if (identity.provider !== 'local' || identity.model !== 'local-research-v1') denied();
  const model = { provider: identity.provider, model: identity.model, config: identity.config };
  const cutoffMs = resolveCutoff(request, now);

  // First mention wins, keeping the preset's order for ties and unmentioned topics.
  const inScope = (id: string) => request.allowedSources.some(source => id.startsWith(source + '.'));
  const plan = planForStrategy(request.strategyId, registry)
    .filter(step => inScope(step.capabilityId))
    .map(step => {
      const pattern = topics[step.capabilityId];
      const index = pattern ? request.question.search(pattern) : -1;
      return { ...step, priority: index < 0 ? Infinity : index };
    })
    .sort((a, b) => a.priority - b.priority);
  const tools = request.options?.tools;
  const availableTools = plan.filter(step => {
    const cap = registry.get(step.capabilityId);
    return !cap || (cap.riskLevel === 'read' && cap.auth === 'public');
  }).map(step => step.capabilityId);
  if (tools?.some(id => !availableTools.includes(id))) denied();
  if (tools && request.mode === 'quick' && tools.length > 3) {
    throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Quick research allows at most three tools.');
  }
  const selected = tools ? tools.map(id => plan.find(step => step.capabilityId === id)!)
    : request.mode === 'quick' ? plan.slice(0, 3) : plan;
  if (!selected.length) {
    throw createCodeError('RESEARCH_SOURCE_UNAVAILABLE', 'No allowed source matches this strategy.');
  }
  for (const step of selected) {
    const cap = registry.get(step.capabilityId);
    if (cap && (cap.auth !== 'public' || cap.riskLevel !== 'read')) denied();
  }
  if (selected.length > request.budget.toolCalls) {
    throw createCodeError('RESEARCH_BUDGET_EXHAUSTED', 'Tool budget is smaller than the selected plan.');
  }

  const capabilityIds = selected.map(step => step.capabilityId);
  for (const role of configuredRoles(request)) {
    if (role !== 'report' && !capabilityIds.some(id => id.startsWith(role + '.'))) denied();
  }
  const strategyVersion = digest(RESEARCH_STRATEGIES[request.strategyId]);
  const snapshotId = digest({
    symbol: request.symbol, sources: request.allowedSources, config: model.config, cutoffMs,
    ...(request.filingRefs && { filingRefs: request.filingRefs }),
    // The same source configuration remains comparable across questions and strategies.
    capabilities: registry.list()
      .filter(cap => inScope(cap.id) && cap.auth === 'public' && cap.riskLevel === 'read')
      .map(cap => cap.id).sort(),
  });
  return {
    version: 1 as const, request, ...(cutoffMs !== undefined ? { cutoffMs } : {}),
    strategyVersion, model, snapshotId, capabilityIds,
    ...(request.options && { availableTools, notesAvailable }),
  };
}

/** Rebuild the public plan without consulting any revoked model or note adapter.
 * External route matching is separately mandatory before dispatch. */
export function verifyPublicScope(saved: EffectiveResearchPlan, registry: CapabilityRegistry, now: number) {
  const { id, externalModel, availableModel: _picker, ...scope } = saved;
  const expected = { ...publicScope(saved.request, registry, saved.model, now, saved.notesAvailable === true),
    ...(saved.methodPin && { methodPin: saved.methodPin }) };
  if (JSON.stringify(scope) !== JSON.stringify(expected) || !!externalModel !== saved.request.permissions.externalModel ||
      (!externalModel && id !== digest(expected))) {
    throw createCodeError('RESEARCH_PLAN_CHANGED', 'The saved public research scope is inconsistent.');
  }
}

/** Main-process authority for both preview and execution, including recovery. */
export function resolveResearchPlan(
  input: unknown, registry: CapabilityRegistry, identity: ResearchExecutionIdentity, now: number,
  roleModel?: ResearchExecutionIdentity, notesAvailable = false, methodPin?: string,
): EffectiveResearchPlan {
  const scope = publicScope(input, registry, identity, now, notesAvailable);
  const { request } = scope;
  if (request.permissions.externalModel && (!roleModel?.provider || !roleModel.model || !roleModel.config)) {
    throw createCodeError('RESEARCH_MODEL_UNAVAILABLE', 'No configured model is available for this plan.');
  }
  const external = request.permissions.externalModel ? roleModel : undefined;
  const planData = {
    ...scope,
    ...(methodPin && { methodPin }),
    ...(external && { externalModel: { provider: external.provider, model: external.model } }),
  };
  // The private route fingerprint binds preview to execution without exposing
  // provider settings in reports or changing existing local-only plan ids.
  return { ...planData, id: digest(external ? [planData, external.config] : planData),
    ...(request.options && roleModel?.provider && roleModel.model && roleModel.config &&
      { availableModel: { provider: roleModel.provider, model: roleModel.model } }) };
}
