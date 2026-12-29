import { DecisionModels } from './decisionModels.ts';
import { decisionLabel } from '@finagent/core';
import { validateStudy, buildSeries } from '@finagent/shared/compare';
import { AnnouncementSync, discoverTushare, downloadOriginal, FilingStore } from '@finagent/shared/filings';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { app, dialog, Notification, shell, type BrowserWindow } from 'electron';
import type {
  AgentEvent,
  AlertRule,
  AlertTriggerEvent,
  ApiResult,
  CapabilityRegistry,
  Comparison,
  CredentialInfo,
  CustomProviderConfig,
  ProviderCheck,
  ProviderCheckResult,
  ProviderDraft,
  FinancialProviderStatus,
  InvestmentThesis,
  LlmModel,
  LlmRuntimeState,
  LlmTestResult,
  Message,
  PortfolioRiskReport,
  ProviderCoverage,
  ProviderHealth,
  ProviderStatus,
  ResearchReport,
  ResearchReportVersion,
  ResearchRunSummary,
  ResearchSynthesis,
  ResearchSynthesisInput,
  Run,
  ScreeningRun,
  ScreeningQuery,
  ScreeningStrategy,
  ResearchDiff,
  ResearchOpinion,
  ResearchOutcome,
  PortfolioImportDraft,
  PortfolioImportRow,
  ManualPortfolio,
  ImportSource,
  Holding,
  Kline,
  AutomationRule,
  AutomationRun,
  NotificationEvent,
  SkillPerformance,
  StrategyPerformance,
  SkillCalibration,
  StrategyCalibration,
  PortfolioSnapshot,
  SessionMeta,
  SkillReadiness,
  ThesisImpact,
  ThesisImpactInput,
  ToolDefinition,
  WorkspaceContext,
  StrategyId,
  AgentEventPayload,
  ApiError,
  AppPreferencesSnapshot,
  SupportedLocale,
  EvaluationBaseline,
  EvaluationCase,
  EvaluationExperiment,
  EvaluationResultRecord,
  EvaluationRun,
  EvaluationRunStatus,
  EvaluationSettings,
  LangSmithConnectionStatus,
  LangfuseConnectionStatus,
  PrivacyLevel,
  ToolCall,
  ToolCallRecord,
  TraceReference,
} from '@finagent/core';
import { DEFAULT_INSTRUMENT_CATALOG, DEFAULT_WATCHLIST_SYMBOLS, InstrumentResolver, STRATEGY_IDS } from '@finagent/core';
import { isLocalePreference } from '@finagent/i18n';
import { createAppPreferencesService, type AppPreferencesService } from './app-preferences.ts';
import { accessDialog, researchModel } from './researchAccess.ts';
import { createCapabilityTools, isPublicMarketTool } from '@finagent/shared/capabilities';
import { createMem0Memory } from './mem0-memory.ts';
import { buildImpactPrompt, buildRiskSummaryPrompt, buildSynthesisPrompt } from './research-prompts.ts';
import {
  AgentKernel,
  AlertEngine,
  AlertEventLog,
  AlertRuleRepository,
  buildComparison,
  CapabilityExecutor,
  TushareService,
  computeSkillReadiness,
  createAgentEvaluator,
  createAgentSynthesizer,
  createFullRegistry,
  createLocalThesisEvaluator,
  createRouterFetchers,
  ConnectionStore,
  InstrumentCatalogStore,
  defaultPortfolioRiskSynthesizer,
  FinanceToolRegistry,
  ExperimentService,
  JsonFileStore,
  LocalResearchSynthesizer,
  MarketDataService,
  MassiveFinancialDataProvider,
  parseImpactJson,
  parseSynthesisJson,
  PortfolioRiskService,
  ProviderRouter,
  ResearchReportRepository,
  ResearchService,
  MethodLibrary,
  ReviewService,
  TrackingService,
  ThesisImpactRepository,
  ThesisRepository,
  ThesisService,
  type AnyProvider,
  type PortfolioRiskSynthesisInput,
  OutcomeRepository,
  OutcomeService,
  PulseService,
  PerformanceService,
  AutomationRuleRepository,
  AutomationRunRepository,
  ScreeningService,
  ScreeningRunRepository,
  SCREENING_STRATEGIES,
  ResearchDiffRepository,
  ManualPortfolioRepository,
  buildDiff,
  buildBrief,
  runAutomation,
  runDue,
  DEFAULT_BRIEF_HOUR,
  THESIS_REVIEW_DAY,
  THESIS_REVIEW_HOUR,
  WEEKDAYS,
  createDraft,
  parseCsv,
  parsePaste,
  reportToMarkdown,
  reportToShareCard,
  redactForShare,
  computeSkillCalibrations,
  computeStrategyCalibrations,
  EvaluationStore,
  TraceCorrelationService,
  resolveBackend,
  resolveLangfuseBackend,
  LangfuseEvaluationBackend,
  serializeLangfuseCredential,
  scoresFromAgentRun,
  scoresFromResearchReport,
  currentTrailVersion,
  EvaluationRedactor,
  PiRuntimeAdapter,
  sanitizeSettings,
  embeddedDatasets,
  isRecord,
  type EvaluationBackend,
  type EvaluationBackendKind,
  type HistoryFetcher,
  type HumanFeedback,
  type DailyBrief,
  type BriefPortfolioSummary,
  type MarketPulseSnapshot,
  type ShareCard,
  type StreamReplayResult,
  type WatchlistQuote,
  withDemoDataFallback,
} from '@finagent/shared';
import {
  LongbridgeBrokerAccountProvider,
  LongbridgeFinancialDataProvider,
  logout as longbridgeLogout,
  startLogin,
  testConnection as longbridgeTestConnection,
  type LongbridgeExec,
  type SpawnFn,
} from '@finagent/shared/providers/longbridge';
import { SkillHub, skillCapabilityMap } from '@finagent/skill-hub';
import {
  getPiCwd,
  getPiExtensionEntry,
  getLangSmithExtensionEntry,
  getRuntimeRoot,
  getSkillsDir,
  listBundledPiExtensions,
} from '@finagent/shared/resources';
import {
  collectDiagnostics,
  ErrorLog,
  type DiagnosticsBundle,
  type FinancialProviderSummary,
} from '@finagent/shared/diagnostics';
import { CredentialStore, redactSecrets } from './credentialStore.ts';
import { checkRemoteModel, detectBase, invalid, listRemoteModels, isModelApi, modelId, modelTransport, providerId, validateConfig, validateDraft } from './modelApi.ts';
import { isLlmProvider, providerStatuses } from './llmProviders.ts';
import { executeLongBridge } from '@finagent/longbridge-tools';

/** Renderer-facing mirror of the Connections IPC contract (ui/client/connections.ts). */
interface ConnectionEntry {
  providerId: string;
  kind: 'financial-data' | 'broker-account';
  name: string;
  status: FinancialProviderStatus;
  health: ProviderHealth | null;
  coverage: ProviderCoverage | null;
  configurable: boolean;
  configured: boolean;
  hasAccount: boolean;
  accountLabel: string | null;
  error: { code: string; message: string } | null;
  enabled: boolean;
  endpoint: string | null;
  region: string | null;
  routingRole: 'primary' | 'fallback' | null;
  recentResult: ReturnType<ProviderRouter['lastResultFor']> | null;
}

type AiCheckStatus = 'local' | 'unconfigured' | 'unverified' | 'verified' | 'failed' | 'unavailable';

const MASSIVE_CREDENTIAL_ID = 'financial:massive';
const DEFAULT_PROVIDER_ROUTING = { primary: 'longbridge', fallback: 'massive' } as const;

type IpcSuccess<T> = { ok: true; data: T };

type IpcFailure = {
  ok: false;
  error: {
    code: string;
    message: string;
    action?: string;
  };
};

export type IpcResult<T> = IpcSuccess<T> | IpcFailure;

interface KlineRequest {
  symbol: string;
  period?: '1m' | '5m' | '15m' | '1h' | '1d' | '1w';
  limit?: number;
}

interface StartRunRequest {
  sessionId: string;
  content: string;
  workspaceContext?: WorkspaceContext;
}

/** Experiment id for runs observed outside explicit evaluation experiments. */
const OBSERVABILITY_EXPERIMENT_ID = '__observability__';

interface PendingEvalRun {
  sessionId: string;
  startedAt: number;
  toolCalls: ToolCall[];
  answer: string;
  input?: string;
  error?: ApiError;
}

/**
 * Main-process bridge between the renderer and the agent kernel.
 *
 * Sessions, runs, and agent events live in the kernel; the window only sees
 * the whitelisted IPC surface and the `agent:event` push channel. LLM control
 * and credentials are routed through here as well — secrets never leave the
 * main process.
 */
export class AgentKernelHost {
  private readonly researchMemory: ReturnType<typeof createMem0Memory>;
  private readonly usesPi: boolean;
  private readonly marketData: MarketDataService;
  private readonly kernel: AgentKernel;
  private readonly credentials: CredentialStore;
  private readonly skillHub: SkillHub;
  private readonly skillStateFile: string;
  /** Full Trail V3 capability registry: agent tools + UI + product workflows. */
  private readonly registry: CapabilityRegistry;
  private readonly executor: CapabilityExecutor;
  readonly filings: FilingStore;
  readonly decisionModels: DecisionModels;
  readonly announcements: AnnouncementSync;
  private readonly trackingService: TrackingService;
  private readonly reviewService: ReviewService;
  private readonly methods: MethodLibrary;
  private readonly researchService: ResearchService;
  private readonly outcomeRepository: OutcomeRepository;
  private readonly outcomeService: OutcomeService;
  private readonly screeningService: ScreeningService;
  private readonly diffRepository: ResearchDiffRepository;
  private readonly importRepository: ManualPortfolioRepository;
  private readonly pulseService: PulseService;
  private readonly performanceService: PerformanceService;
  private readonly automationRules: AutomationRuleRepository;
  private readonly automationRuns: AutomationRunRepository;
  private automationTimer: ReturnType<typeof setInterval> | null = null;
  private readonly lastAutomationRunByRule = new Map<string, string>();
  private readonly thesisRepository: ThesisRepository;
  private readonly thesisService: ThesisService;
  private readonly alertRepository: AlertRuleRepository;
  private readonly alertEventLog: AlertEventLog;
  private readonly alertEngine: AlertEngine;
  private readonly portfolioRisk: PortfolioRiskService;
  private readonly connectionStore: ConnectionStore;
  private readonly providerRouter: ProviderRouter;
  private instrumentResolver: InstrumentResolver;
  private activeLogin: { cancel: () => void } | null = null;
  private unsubscribe: (() => void) | null = null;
  private streamUnsubscribe: (() => void) | null = null;
  private connectionsUnsubscribe: (() => void) | null = null;
  private window: BrowserWindow | null = null;

  // V7 evaluation & observability (spec §15, §52-55, §62-63).
  private readonly trialStore: JsonFileStore;
  private readonly evaluationStore: EvaluationStore;

  /** V8: main-owned locale preference (independent of any single store). */
  private readonly appPreferences: AppPreferencesService;
  readonly tushare: TushareService;
  private evaluationSettings: EvaluationSettings;
  private evaluationBackend: EvaluationBackend;
  private langfuseBackend: LangfuseEvaluationBackend | undefined;
  private evaluationRedactor: EvaluationRedactor;
  private traceCorrelation: TraceCorrelationService;
  private readonly evalRuns = new Map<string, PendingEvalRun>();
  private readonly modelTests = new Map<string, boolean>();
  private unsubscribeEval: (() => void) | null = null;

  constructor() {
    // Resource paths come from ResourceLocator: the repo root in dev, the app
    // Resources dir when packaged. The Pi runtime resolves its extension path
    // relative to the spawn cwd (getPiCwd), so both are wired through it.
    // FINAGENT_PI_EXTENSION lets readDefaultPiArgs() supply the correct
    // --extension without duplicating the default arg list.
    process.env.FINAGENT_PI_EXTENSION = getPiExtensionEntry();
    const userData = app.getPath('userData');
    this.credentials = new CredentialStore(join(userData, 'credentials.json'));
    this.skillStateFile = join(userData, 'skills-state.json');
    this.skillHub = new SkillHub({
      skillsDirectory: getSkillsDir(),
      stateFile: this.skillStateFile,
    });

    const provider = readAgentProvider();
    this.usesPi = provider === 'pi-runtime';
    this.researchMemory = createMem0Memory({
      baseUrl: process.env.TRAIL_MEM0_URL,
      apiKey: process.env.TRAIL_MEM0_API_KEY,
      profileId: userData,
    });

    // V8: main-owned app preferences (locale), resolved against the OS locale.
    this.appPreferences = createAppPreferencesService(new JsonFileStore(userData), () => app.getLocale());

    // V4 provider platform: the capability registry is built on top of the
    // provider router, which owns the Longbridge (primary) and Massive
    // (fallback) adapters. Business layers see only the neutral capability
    // surface — vendor specifics stay inside the adapters.
    this.connectionStore = new ConnectionStore(new JsonFileStore(userData));
    this.tushare = new TushareService(
      new JsonFileStore(join(userData, 'tushare')),
      new CredentialStore(join(userData, 'tushare', 'credentials.json')),
      () => this.marketData.clear(),
    );
    this.providerRouter = new ProviderRouter({
      selectExclusive: (id, input) => this.tushare.route(id, input),
      resolveRouting: () => this.connectionStore.getRouting(DEFAULT_PROVIDER_ROUTING),
      isEnabled: async (providerId) =>
        (await this.connectionStore.getConfig(providerId))?.enabled !== false,
    });
    const longbridgeData = new LongbridgeFinancialDataProvider();
    const longbridgeBroker = new LongbridgeBrokerAccountProvider();
    const massive = new MassiveFinancialDataProvider({
      getApiKey: () => this.credentials.getCredential(MASSIVE_CREDENTIAL_ID),
      getEndpoint: async () => (await this.connectionStore.getConfig('massive'))?.endpoint,
    });
    this.providerRouter.register(longbridgeData);
    this.providerRouter.register(longbridgeBroker);
    this.providerRouter.register(massive);
    this.providerRouter.setRouting(DEFAULT_PROVIDER_ROUTING);

    // Keep renderer IPC and agent tools on the same provider gateway.  The
    // service retains its dedicated Longbridge status probe, while market-data
    // capabilities use the router's configured primary/fallback chain.
    this.instrumentResolver = new InstrumentResolver(DEFAULT_INSTRUMENT_CATALOG);
    const routerFetchers = createRouterFetchers(this.providerRouter, {
      resolve: (query, options) => this.instrumentResolver.resolve(query, options),
    });
    void this.hydrateInstrumentCatalog(userData);
    // FINAGENT_DEMO_DATA=1: offline demo mode. When every real provider is
    // unavailable, built-in sample data answers instead; every surface built
    // on it labels its content with source 'demo' (DemoBadge).
    const demoData = process.env.FINAGENT_DEMO_DATA === '1';
    const capabilityFetchers = demoData ? withDemoDataFallback(routerFetchers) : routerFetchers;
    this.marketData = new MarketDataService({ fetchers: capabilityFetchers });
    this.registry = createFullRegistry(capabilityFetchers);
    this.executor = new CapabilityExecutor();

    const roleAdapter = async () => {
      const model = this.usesPi && (await this.requireLlm().getState()).model;
      if (!model) return;
      const custom = await this.credentials.getCustomProvider(model.provider);
      if (!custom) return researchModel(model, await this.credentials.getCredential(model.provider));
      const entry = custom.models.find(item => item.id === model.id);
      if (!entry || custom.enabled === false) return;
      return researchModel({ ...model, ...modelTransport(custom, entry) }, custom.apiKey, custom.headers);
    };
    this.decisionModels = new DecisionModels(userData);
    this.filings = new FilingStore(join(userData, 'filings'));
    this.announcements = new AnnouncementSync(join(userData, 'announcements'), this.filings, {
      connections: async () => {
        const state = await this.tushare.status();
        return { tushare: state.enabled ? 'ready' : state.configured ? 'disabled' : 'missing' };
      },
      confirm: async ({ symbol, from, through, allowHostedPdf }) => {
        const zh = (await this.effectiveRunLocale()) === 'zh-CN';
        const originals = allowHostedPdf
          ? (zh ? '另允许从 static.cninfo.com.cn 保存 Tushare 返回的公开 PDF，每轮最多 12 份，不转发凭据。请确认有自动下载及保存权限。'
            : 'Also save up to 12 public PDFs linked by Tushare from static.cninfo.com.cn per check without forwarding credentials. Confirm your right to automate and retain copies.')
          : (zh ? '只保存 Tushare 公告目录，不访问外站或下载 PDF。' : 'Only save the Tushare catalog. No external hosts or PDF downloads.');
        if (!this.window || this.window.isDestroyed()) return false;
        const { response } = await dialog.showMessageBox(this.window, {
          type: 'question', defaultId: 0, cancelId: 0,
          buttons: zh ? ['取消', '允许更新'] : ['Cancel', 'Allow updates'],
          message: zh ? '允许定期查询 ' + symbol + ' 的公告？' : 'Allow scheduled announcement checks for ' + symbol + '?',
          detail: 'Tushare anns_d (api.tushare.pro)\n' + from + ' – ' + (through ?? (zh ? '持续至今' : 'current date')) + '\n' +
            (zh ? '向 Tushare 发送凭据、证券代码、日期和查询字段。立即查询，应用运行时每 6 小时查询一次，每轮最多一页。可能产生服务费用，请确认有自动查询权限。'
              : 'Send credentials, ticker, dates and requested fields to Tushare now and every six hours while running, up to one page per check. Charges may apply. Confirm your right to automate queries.') +
            '\n' + originals,
        });
        return response === 1;
      },
      discover: (_, input, signal) => discoverTushare(this.tushare, input, signal),
      download: downloadOriginal,
    });
    this.methods = new MethodLibrary(new JsonFileStore(join(userData, 'store')),
      reportId => this.researchService.methodSource(reportId));
    this.researchService = new ResearchService({
      methods: this.methods,
      getDecision: route => this.decisionModels.scorer(route),
      assertFilings: plan => this.filings.assertReferences(plan),
      readSources: plan => this.filings.readSources(plan),
      getRoleModel: async () => (await roleAdapter())?.identity,
      runRole: async (role, identity, prompt, signal) => {
        const adapter = await roleAdapter();
        if (!adapter) throw createCodeError('RESEARCH_MODEL_UNAVAILABLE', 'Research model unavailable.');
        return adapter.run(role, identity, prompt, signal);
      },
      readNotes: this.researchMemory.enabled
        ? async symbol => (await this.researchMemory.list(symbol)).map(note => note.text) : undefined,
      confirmAccess: async plan => {
        if (!this.window || this.window.isDestroyed()) return false;
        const options = accessDialog(plan, await this.effectiveRunLocale());
        return (await dialog.showMessageBox(this.window, options)).response === 1;
      },
      registry: this.registry,
      synthesizer:
        provider === 'local'
          ? new LocalResearchSynthesizer()
          : createAgentSynthesizer(this.runResearchSynthesis, {
              onFallback: (error) => mainErrorLog.push({
                at: Date.now(), source: 'main', stack: null,
                message: 'Research used local synthesis: ' + redactSecrets(error instanceof Error ? error.message : String(error)),
              }),
            }),
      repository: new ResearchReportRepository(new JsonFileStore(join(userData, 'store'))),
      onProgress: (summary) => {
        if (this.window && !this.window.isDestroyed()) {
          this.window.webContents.send('research:progress', summary);
        }
      },
      getSourceConfig: async () => {
        const [routing, longbridge, massive, tushare] = await Promise.all([
          this.connectionStore.getRouting(DEFAULT_PROVIDER_ROUTING),
          this.connectionStore.getConfig('longbridge'),
          this.connectionStore.getConfig('massive'),
          this.tushare.status(),
        ]);
        return createHash('sha256').update(JSON.stringify({
          routing, longbridgeEnabled: longbridge?.enabled !== false,
          massiveEnabled: massive?.enabled !== false, endpoint: massive?.endpoint,
          tushareEnabled: tushare.enabled, demoData,
        })).digest('hex');
      },
      getIdentity: async () => {
        const state = provider === 'local' ? undefined : await this.requireLlm().getState();
        return {
          provider: state?.model?.provider ?? provider,
          model: state?.model?.id ?? 'local',
          config: createHash('sha256').update(JSON.stringify({
            routing: await this.connectionStore.getRouting(DEFAULT_PROVIDER_ROUTING),
            api: state?.model?.api, endpoint: state?.model?.baseUrl, thinking: state?.thinkingLevel,
          })).digest('hex'),
        };
      },
      onReport: async (report) => {
        // A scoped fact summary is not a current investment opinion.
        if (report.plan) return;
        await this.outcomeService.createOpinionFromReport(report);
        await this.saveDiffForReport(report);
      },
      onRunComplete: (result) => this.exportResearchTrace(result),
    });

    // V5 outcome evaluation: opinions snapshotted from reports, outcomes
    // evaluated when their horizon is reached (spec §29–35).
    this.outcomeRepository = new OutcomeRepository(new JsonFileStore(userData));
    this.outcomeService = new OutcomeService({ repository: this.outcomeRepository });

    // V5 screening + import services (spec §5–10, §43–49).
    this.screeningService = new ScreeningService({
      registry: this.registry,
      executor: this.executor,
      repository: new ScreeningRunRepository(new JsonFileStore(userData)),
    });
    this.reviewService = new ReviewService(new JsonFileStore(join(userData, 'store')), this.researchService);
    this.trackingService = new TrackingService(new JsonFileStore(join(userData, 'store')), {
      graph: async reportId => (await this.reviewService.command({ action: 'read', reportId })).pair?.current,
      sources: async (symbol, now, scope) => this.filings.trackingSources(symbol, now,
        scope === 'authorized' ? await this.announcements.trackingIds(symbol) : new Set()),
      history: () => this.reviewService.disclosureHistory(),
      record: (event, graph, reason, text) => this.reviewService.confirmDisclosure(event, graph, reason, text),
      changed: () => this.trackingChanged(),
      notify: async event => {
        if (!Notification.isSupported()) return false;
        const zh = (await this.effectiveRunLocale()) === 'zh-CN';
        const note = new Notification({ title: 'Trail · ' + event.symbol,
          body: zh ? '新披露影响了跟踪中的判断，点击复核。' : 'New filing. Click to review the linked judgment.' });
        note.on('click', () => {
          this.window?.show();
          this.trackingChanged(event.id);
        });
        note.show();
        return true;
      },
    });
    this.diffRepository = new ResearchDiffRepository(new JsonFileStore(userData));
    this.importRepository = new ManualPortfolioRepository(new JsonFileStore(userData));

    // V5 market pulse + performance (spec §50–52, §36–38).
    this.pulseService = new PulseService({
      registry: this.registry,
      screening: this.screeningService,
      executor: this.executor,
    });
    this.performanceService = new PerformanceService(this.outcomeRepository);

    // V5 scheduled research (spec §21–25): five default rules, seeded once.
    this.automationRules = new AutomationRuleRepository(new JsonFileStore(userData));
    this.automationRuns = new AutomationRunRepository(new JsonFileStore(userData));
    void this.seedAutomationRules();

    this.thesisRepository = new ThesisRepository({ storageDir: join(userData, 'thesis') });
    this.thesisService = new ThesisService({
      registry: this.registry,
      repository: this.thesisRepository,
      impactRepository: new ThesisImpactRepository({ storageDir: join(userData, 'thesis') }),
      evaluator:
        provider === 'local'
          ? createLocalThesisEvaluator()
          : createAgentEvaluator(this.runThesisImpact),
    });

    const alertsStore = new JsonFileStore(userData);
    this.alertRepository = new AlertRuleRepository(alertsStore);
    this.alertEventLog = new AlertEventLog(alertsStore);
    this.alertEngine = new AlertEngine({
      registry: this.registry,
      repository: this.alertRepository,
      eventLog: this.alertEventLog,
      onTrigger: (event) => void this.handleAlertTrigger(event),
    });

    this.portfolioRisk = new PortfolioRiskService({
      registry: this.registry,
      executor: this.executor,
      synthesizer: provider === 'local' ? defaultPortfolioRiskSynthesizer : this.runRiskSummary,
    });

    const marketTools = createCapabilityTools(this.registry.list().filter(cap => cap.auth === 'public' && cap.riskLevel === 'read'));
    this.kernel = new AgentKernel({
      searchFilings: input => this.filings.search(input, async query => {
        const route = query.decisionRoute;
        if (!route) return this.decisionModels.scorer();
        const owner = this.window;
        const denied = () => createCodeError('FILING_DENIED', 'Cloud search not authorized.');
        if (!owner || owner.isDestroyed() || !await this.decisionModels.scorer(route)) throw denied();
        const zh = (await this.effectiveRunLocale()) === 'zh-CN';
        const calls = query.decision === 'multi' ? 3 : 1;
        const result = await dialog.showMessageBox(owner, {
          type: 'question', message: zh ? '允许本次查原文使用云端决策模型吗？' : 'Allow cloud scoring for this search?',
          detail: [decisionLabel(route), route.origin, query.symbol, query.query,
            zh ? '将发送问题、检索词和所选 ' + query.documentIds.length + ' 份原件中的候选与已选片段。最多 ' + calls + ' 次，可能产生费用。'
               : 'Send the question, search terms and candidate and retained excerpts from ' + query.documentIds.length +
                 ' selected files. Up to ' + calls + ' calls. Charges may apply.'].join('\n'),
          buttons: zh ? ['拒绝', '仅允许本次'] : ['Deny', 'Allow once'], defaultId: 0, cancelId: 0, noLink: true,
        });
        if (result.response !== 1) throw denied();
        return async (...args) => {
          const score = await this.decisionModels.scorer(route);
          if (!score || owner.isDestroyed() || owner !== this.window) throw denied();
          return score(...args);
        };
      }),
      storageDir: join(userData, 'store'),
      piSessionDir: join(userData, 'pi-sessions'),
      provider,
      marketData: this.marketData,
      demoData,
      registry: new FinanceToolRegistry(this.registry),
      skillHub: this.skillHub,
      rpc: {
        cwd: getPiCwd(),
        requiredEnvKeys: readRequiredLlmEnvKeys(),
        env: () => this.buildRuntimeEnv(),
        preferredModel: () => this.preferredModel(),
        publicMarketTool: async ({ id, toolName, args }, signal) => {
          const tool = marketTools.find(item => item.name === toolName);
          if (!tool || !isPublicMarketTool(toolName, args)) throw new Error('Not a public market read');
          if (!(await this.tushare.status()).enabled) return null;
          return tool.execute(id, args, signal);
        },
      },
    });

    // V7 evaluation & observability: settings load synchronously so the Pi
    // extension list is correct before the first runtime spawn; tracing is
    // off by default (spec §11, §58).
    this.trialStore = new JsonFileStore(join(userData, 'store'));
    this.evaluationStore = new EvaluationStore(new JsonFileStore(userData));
    this.evaluationSettings = this.evaluationStore.getSettingsSync();
    this.evaluationBackend = resolveBackend(this.evaluationSettings, undefined);
    this.evaluationRedactor = new EvaluationRedactor(this.evaluationSettings.privacyLevel);
    this.traceCorrelation = new TraceCorrelationService({
      backend: this.evaluationBackend,
      store: this.evaluationStore,
    });
    this.applyRuntimeExtensions();
    this.unsubscribeEval = this.kernel.runs.subscribe((event) => void this.observeRunEvent(event));
    void this.refreshEvaluationBackend();
    void this.skillHub.loadSkills();
    this.alertEngine.start();
    void this.outcomeService.evaluateDue(undefined, this.fetchOutcomeHistory);
    this.startAutomationScheduler();
  }

  /** Forward kernel events to the window's renderer. */
  attach(window: BrowserWindow): void {
    this.window = window;
    this.unsubscribe?.();
    this.unsubscribe = this.kernel.runs.subscribe((event: AgentEvent) => {
      if (!window.isDestroyed()) {
        window.webContents.send('agent:event', event);
      }
    });
    // Stream Event Protocol v1: parallel transport for the
    // protocol channel, alongside the legacy agent:event delivery.
    this.streamUnsubscribe?.();
    this.streamUnsubscribe = this.kernel.runs.subscribeStream((sessionId, event) => {
      if (!window.isDestroyed()) {
        window.webContents.send('agent:stream', { sessionId, event });
      }
    });
    this.connectionsUnsubscribe?.();
    this.connectionsUnsubscribe = this.connectionStore.subscribe(() => {
      void this.pushConnections();
    });
  }

  async hydrate(): Promise<{ sessions: SessionMeta[] }> {
    return { sessions: await this.kernel.sessions.listSessions() };
  }

  async createSession(title: unknown): Promise<SessionMeta> {
    return this.kernel.sessions.createSession(typeof title === 'string' ? title : undefined);
  }

  async deleteSession(sessionId: unknown): Promise<void> {
    await this.kernel.deleteSession(requireString(sessionId, 'sessionId'));
  }

  async renameSession(sessionId: unknown, title: unknown): Promise<SessionMeta> {
    const id = requireString(sessionId, 'sessionId');
    const name = requireString(title, 'title').trim();
    // These names are reserved for hidden, internal research sessions.
    if (!name || name.length > 100 || name === 'Research' || name.startsWith('__trail_internal_')) {
      throw createCodeError('INVALID_ARGUMENT', 'Use a session name of 1–100 characters that is not reserved.');
    }
    const session = await this.kernel.sessions.renameSession(id, name);
    if (!session) throw createCodeError('SESSION_NOT_FOUND', 'Session no longer exists.');
    return session;
  }

  async getMessages(sessionId: unknown): Promise<Message[]> {
    return this.kernel.sessions.listMessages(requireString(sessionId, 'sessionId'));
  }

  async listRuns(sessionId: unknown): Promise<Run[]> {
    return this.kernel.sessions.listRuns(requireString(sessionId, 'sessionId'));
  }

  mem0Status() {
    return { enabled: this.researchMemory.enabled };
  }

  listMemories(symbol: unknown) {
    return this.researchMemory.list(requireString(symbol, 'symbol'));
  }

  rememberMemory(symbol: unknown, text: unknown) {
    return this.researchMemory.remember(requireString(symbol, 'symbol'), requireString(text, 'text'));
  }

  forgetMemory(symbol: unknown, id: unknown) {
    return this.researchMemory.forget(requireString(symbol, 'symbol'), requireString(id, 'id'));
  }

  /** Resolve only references in the active profile. Never forward renderer-supplied prose. */
  private async researchSelection(input: unknown, symbol?: string): Promise<NonNullable<WorkspaceContext['research']>> {
    const value = requireObject(input);
    const invalid = () => createCodeError('INVALID_ARGUMENT', 'The selected research context is unavailable or inconsistent.');
    const id = (key: string) => {
      const raw = value[key];
      if (raw === undefined) return;
      if (typeof raw !== 'string' || !/^[a-zA-Z0-9_.-]+$/.test(raw)) throw invalid();
      return raw;
    };
    const runId = id('runId');
    const reportId = id('reportId');
    const previousReportId = id('previousReportId');
    const evidenceRunId = id('evidenceRunId');
    const { evidenceIndex } = value;
    if (!symbol || (!runId && !reportId)) throw invalid();
    if (runId) {
      const run = await this.researchService.getRun(runId);
      if (!run || run.id !== runId || run.symbol !== symbol || (reportId && run.reportId !== reportId)) throw invalid();
    }
    const selected = { runId, reportId, previousReportId };
    const withEvidence = evidenceRunId !== undefined || evidenceIndex !== undefined;
    if (!reportId) {
      if (previousReportId || withEvidence) throw invalid();
      return selected;
    }
    if (previousReportId) {
      // The pinned path checks both readable bodies, listing identity and version order without updating the latest diff.
      await this.researchGetDiff({ symbol, previousReportId, currentReportId: reportId });
      if (!withEvidence) return selected;
    }
    const report = await this.researchService.getReport(reportId);
    if (!report || report.id !== reportId || report.symbol !== symbol) throw invalid();
    if (!withEvidence) return selected;
    if (!evidenceRunId || typeof evidenceIndex !== 'number' || !Number.isSafeInteger(evidenceIndex) || evidenceIndex < 0) throw invalid();
    const ref = report.sections.flatMap(section => section.evidence)[evidenceIndex];
    if (ref?.runId !== evidenceRunId || !report.capabilityRuns.some(run =>
      run.runId === evidenceRunId && run.capabilityId === ref.capabilityId && run.status === 'success'
    )) throw invalid();
    return { ...selected, evidenceRunId, evidenceIndex };
  }

  async startRun(input: unknown): Promise<Run> {
    const request = requireObject(input) as Partial<StartRunRequest>;
    let workspaceContext: WorkspaceContext | undefined;
    if (request.workspaceContext && typeof request.workspaceContext === 'object') {
      const context = request.workspaceContext as Record<string, unknown>;
      workspaceContext = {};
      if (typeof context.activeSymbol === 'string') {
        workspaceContext.activeSymbol = context.activeSymbol.toUpperCase();
      }
      if (
        context.activeView === 'overview' ||
        context.activeView === 'chart' ||
        context.activeView === 'financials' ||
        context.activeView === 'news' ||
        context.activeView === 'portfolio'
      ) {
        workspaceContext.activeView = context.activeView;
      }
      if (typeof context.selectedPosition === 'string') {
        workspaceContext.selectedPosition = context.selectedPosition;
      }
      if (
        Array.isArray(context.comparisonSymbols) &&
        context.comparisonSymbols.every((entry) => typeof entry === 'string')
      ) {
        workspaceContext.comparisonSymbols = context.comparisonSymbols.map((entry) =>
          entry.toUpperCase()
        );
      }
      if (context.research !== undefined) {
        const { activeSymbol } = workspaceContext;
        workspaceContext = { activeSymbol, research: await this.researchSelection(context.research, activeSymbol) };
      }
    }
    // V8: new agent responses follow the *effective* app locale unless the
    // user explicitly requests another language in the prompt (spec §41–42).
    // Resolved after validation and with a safe fallback so a prefs failure
    // can never block an agent run (failure-isolation, spec §87).
    const sessionId = requireString(request.sessionId, 'sessionId');
    const content = requireString(request.content, 'content');
    const symbol = workspaceContext?.activeSymbol;
    const recall = this.usesPi && this.researchMemory.enabled && symbol && !workspaceContext?.research
      ? async () => (await this.researchMemory.search(symbol, content)).map(note => note.text)
      : undefined;
    return this.kernel.runs.startRun(
      sessionId,
      content,
      workspaceContext,
      await this.effectiveRunLocale(),
      undefined,
      recall
    );
  }

  private async effectiveRunLocale(): Promise<SupportedLocale> {
    try {
      return (await this.getAppPreferences()).effectiveLocale;
    } catch {
      return 'en-US';
    }
  }

  async cancelRun(input: unknown): Promise<void> {
    const request = requireObject(input);
    await this.kernel.runs.cancelRun(
      requireString(request.sessionId, 'sessionId'),
      requireString(request.runId, 'runId')
    );
  }

  /** Stream Event replay（ADR 0001 §Reconnect）：按 lastSequence 补发或明确不可恢复。 */
  streamReplay(input: unknown): StreamReplayResult {
    const request = requireObject(input);
    const lastSequence = request.lastSequence;
    // 游标必须是非负整数：0 表示从头补发，负数/小数/NaN 都是非法客户端状态。
    if (typeof lastSequence !== 'number' || !Number.isInteger(lastSequence) || lastSequence < 0) {
      throw createCodeError('INVALID_ARGUMENT', 'lastSequence must be a non-negative integer.');
    }
    return this.kernel.runs.replayStream(
      requireString(request.runId, 'runId'),
      lastSequence
    );
  }

  getTools(): Promise<ApiResult<ToolDefinition[]>> {
    return this.kernel.getTools();
  }

  getQuote(symbol: unknown) {
    return this.marketData.getQuote(requireString(symbol, 'symbol').toUpperCase());
  }

  getKline(input: unknown) {
    const request = requireObject(input);
    const payload: KlineRequest = {
      symbol: requireString(request.symbol, 'symbol').toUpperCase(),
    };

    if (typeof request.period === 'string') {
      payload.period = request.period as KlineRequest['period'];
    }

    if (typeof request.limit === 'number' && Number.isFinite(request.limit)) {
      payload.limit = request.limit;
    }

    return this.marketData.getKline({
      symbol: payload.symbol,
      period: payload.period,
      limit: payload.limit,
    });
  }

  getPortfolio() {
    return this.marketData.getPortfolio();
  }

  getStaticInfo(symbol: unknown) {
    return this.marketData.getStaticInfo(requireString(symbol, 'symbol').toUpperCase());
  }

  getCalcIndex(symbol: unknown) {
    return this.marketData.getCalcIndex(requireString(symbol, 'symbol').toUpperCase());
  }

  getMarketStatus() {
    return this.marketData.getMarketStatus();
  }

  getNews(symbol: unknown) {
    return this.marketData.getNews(requireString(symbol, 'symbol').toUpperCase());
  }

  async getLongBridgeStatus() {
    const status = await this.marketData.getLongBridgeStatus();
    const message = status.available
      ? 'LongBridge CLI is installed and authenticated.'
      : status.error?.message ?? 'LongBridge CLI is not ready.';
    const action = status.available
      ? undefined
      : getLongBridgeStatusAction(status.status);

    return {
      ...status,
      authenticated: status.authed,
      message,
      action,
      code: status.error?.code,
    };
  }

  // -------------------------------------------------------------------------
  // Trail V3: capabilities, research, thesis, compare, alerts, portfolio risk
  // -------------------------------------------------------------------------

  /** Capability metadata for UI availability (schemas never cross IPC). */
  listCapabilities() {
    return this.registry.list().map((cap) => ({
      id: cap.id,
      name: cap.name,
      description: cap.description,
      category: cap.category,
      riskLevel: cap.riskLevel,
      auth: cap.auth,
      toolName: cap.toolName,
    }));
  }

  /** Skill readiness: capability requirements × registry coverage. */
  listSkillReadiness(): SkillReadiness[] {
    const readiness: SkillReadiness[] = [];
    for (const skillId of Object.keys(skillCapabilityMap)) {
      const requirements = skillCapabilityMap[skillId];
      if (!requirements) continue;
      readiness.push(computeSkillReadiness(skillId, requirements, this.registry));
    }
    return readiness;
  }

  // -- Deep Research ---------------------------------------------------------

  researchPreview(input: unknown) {
    return this.researchService.preview(input);
  }

  async researchStart(input: unknown): Promise<ResearchRunSummary> {
    const request = requireObject(input);
    const keys = Object.keys(request);
    if ('request' in request && keys.length === 2 && 'planId' in request) {
      return this.researchService.startRequest(request.request, requireString(request.planId, 'planId'), await this.effectiveRunLocale());
    }
    // Only the original symbol/strategy shape may use the legacy execution path.
    if (keys.some(key => key !== 'symbol' && key !== 'strategyId')) {
      throw createCodeError('RESEARCH_REQUEST_INVALID', 'Expected a previewed research request.');
    }
    const symbol = requireString(request.symbol, 'symbol').toUpperCase();
    if (request.strategyId !== undefined && !STRATEGY_IDS.includes(request.strategyId as StrategyId)) {
      throw createCodeError('RESEARCH_STRATEGY_INVALID', 'Unknown research strategy.');
    }
    return this.researchService.start(symbol, request.strategyId as StrategyId | undefined, await this.effectiveRunLocale());
  }

  async researchCancel(input: unknown): Promise<void> {
    const request = requireObject(input);
    await this.researchService.cancel(requireString(request.runId, 'runId'));
  }

  async researchControl(input: unknown): Promise<ResearchRunSummary> {
    const envelope = requireObject(input);
    const command = requireObject(envelope.command);
    const runId = requireString(envelope.runId, 'runId');
    // Approvals are decisions on the main process's pending request. The
    // renderer cannot supply steps, budget amounts, credentials or permissions.
    if (Object.keys(envelope).length === 2 && /^[A-Za-z0-9_-]{1,128}$/.test(runId)) {
      const { action, text } = command;
      if (Object.keys(command).length === 1 &&
          (action === 'pause' || action === 'retry' || action === 'approve' || action === 'decline')) {
        return this.researchService.control(runId, { action });
      }
      if (Object.keys(command).length === 2 && action === 'supplement' &&
          typeof text === 'string' && text.trim() && text.length <= 500) {
        return this.researchService.control(runId, { action, text: text.trim() });
      }
    }
    throw createCodeError('INVALID_ARGUMENT', 'Invalid research control request.');
  }

  async researchResume(input: unknown): Promise<ResearchRunSummary> {
    return this.researchService.resume(requireString(requireObject(input).runId, 'runId'));
  }

  async researchRestart(input: unknown): Promise<ResearchRunSummary> {
    return this.researchService.restart(requireString(requireObject(input).runId, 'runId'));
  }

  async researchDiscard(input: unknown): Promise<void> {
    return this.researchService.discard(requireString(requireObject(input).runId, 'runId'));
  }

  async researchListRuns(): Promise<ResearchRunSummary[]> {
    return this.researchService.listRuns();
  }

  async researchGetRun(input: unknown): Promise<ResearchRunSummary | undefined> {
    const request = requireObject(input);
    return this.researchService.getRun(requireString(request.runId, 'runId'));
  }

  async researchListReports(input: unknown): Promise<ResearchReport[]> {
    const request = requireObject(input);
    const symbol =
      typeof request.symbol === 'string' && request.symbol.length > 0
        ? request.symbol.toUpperCase()
        : undefined;
    return this.researchService.listReports(symbol);
  }

  async researchListReportVersions(input: unknown): Promise<ResearchReportVersion[]> {
    const { symbol } = requireObject(input);
    return this.researchService.listReportVersions(
      symbol === undefined ? undefined : requireString(symbol, 'symbol').toUpperCase()
    );
  }

  async disclosures(input: unknown) {
    const symbol = requireString(input,'symbol');
    if (!/^\d{6}\.(SH|SZ)$/.test(symbol)) throw createCodeError('INVALID_INPUT','Invalid security');
    const files = await this.filings.trackingSources(symbol, Date.now(), await this.announcements.trackingIds(symbol));
    return files.map(({document:{id,period,published,name}}) => ({id,period,published,name}));
  }

  async studyStatements(input: unknown) {
    const { symbols, period, cutoffMs } = validateStudy(input);
    const live = typeof input === 'object' && input !== null && 'cutoffMs' in input && input.cutoffMs === 'now';
    const rows = [];
    for (const symbol of symbols) {
      const scope = await this.announcements.trackingIds(symbol);
      const files = await this.filings.trackingSources(symbol, cutoffMs, scope);
      const row = { symbol, series: buildSeries(symbol, files, period) };
      rows.push(live ? { ...row, cutoffMs } : row);
    }
    return rows;
  }

  searchFilings(input: unknown) {
    return input && typeof input === 'object' && 'reportId' in input
      ? this.researchService.searchReport(input)
      : this.kernel.searchFilings(input);
  }

  trackingChanged(id?: string) {
    if (this.window && !this.window.isDestroyed()) this.window.webContents.send('research:tracking-changed', id);
  }

  researchTracking(input: unknown) {
    return this.trackingService.command(input);
  }

  scanTracking() {
    return this.trackingService.scan().catch(() => undefined);
  }

  researchReview(input: unknown) {
    return this.reviewService.command(input);
  }

  researchMethods(input: unknown) {
    return this.methods.command(input);
  }

  researchCheckReport(input: unknown) {
    return this.researchService.checkReport(input);
  }

  async researchGetReport(input: unknown): Promise<ResearchReport | undefined> {
    const request = requireObject(input);
    return this.researchService.getReport(requireString(request.reportId, 'reportId'));
  }

  // -- Investment Thesis -----------------------------------------------------

  async thesisList(symbol?: unknown): Promise<InvestmentThesis[]> {
    if (typeof symbol === 'string' && symbol.length > 0) {
      return this.thesisRepository.getBySymbol(symbol.toUpperCase());
    }
    return this.thesisRepository.list();
  }

  /** Latest research report for a symbol (used by "Save as Thesis"). */
  async thesisGetReport(symbol: unknown): Promise<ResearchReport | null> {
    const [latest] = await this.researchService.listReportVersions(requireString(symbol, 'symbol').toUpperCase());
    return latest ? await this.researchService.getReport(latest.id) ?? null : null;
  }

  async thesisSaveFromReport(source: unknown): Promise<InvestmentThesis> {
    // Older clients send only a symbol. New callers pin the report they displayed.
    const request = typeof source === 'string' ? null : requireObject(source);
    const symbol = requireString(request ? request.symbol : source, 'symbol').toUpperCase();
    const report = request ? await this.researchGetReport(request) : await this.thesisGetReport(symbol);
    if (!report || report.symbol !== symbol || (request && report.id !== request.reportId)) {
      throw createCodeError(
        'REPORT_NOT_FOUND',
        'No research report for this symbol. Run Deep Research first.'
      );
    }
    if (report.verification) await this.researchService.assertFinal(report);
    return this.thesisService.saveFromReport(report);
  }

  async thesisReEvaluate(symbol: unknown): Promise<ThesisImpact> {
    return this.thesisService.reEvaluate(requireString(symbol, 'symbol').toUpperCase());
  }

  async thesisUpdate(input: unknown): Promise<InvestmentThesis> {
    const request = requireObject(input);
    return this.thesisService.updateThesis(request as unknown as InvestmentThesis);
  }

  async thesisListImpacts(symbol: unknown): Promise<ThesisImpact[]> {
    return this.thesisService.listImpacts(requireString(symbol, 'symbol').toUpperCase());
  }

  // -- Compare ---------------------------------------------------------------

  async compareBuild(input: unknown): Promise<Comparison> {
    const request = requireObject(input);
    if (!Array.isArray(request.symbols) || request.symbols.length < 2) {
      throw createCodeError('INVALID_ARGUMENT', 'Compare needs at least two symbols.');
    }
    const symbols = request.symbols.map((entry) =>
      requireString(entry, 'symbols[]').toUpperCase()
    );
    return buildComparison(symbols, this.registry, { executor: this.executor });
  }

  // -- Portfolio risk --------------------------------------------------------

  async portfolioRiskAnalyze(): Promise<PortfolioRiskReport> {
    return this.portfolioRisk.analyze();
  }

  // -- Alerts (v2 engine) ----------------------------------------------------

  async loadAlertRules(): Promise<AlertRule[]> {
    return this.alertRepository.list();
  }

  async saveAlertRules(input: unknown): Promise<void> {
    if (!Array.isArray(input)) {
      throw createCodeError('INVALID_ARGUMENT', 'Expected an array of alert rules.');
    }
    const incoming = input as AlertRule[];
    const existing = await this.alertRepository.list();
    const incomingIds = new Set(incoming.map((rule) => rule.id));
    for (const rule of incoming) {
      await this.alertRepository.save(rule);
    }
    for (const stale of existing) {
      if (!incomingIds.has(stale.id)) {
        await this.alertRepository.remove(stale.id);
      }
    }
  }

  async listAlertEvents(): Promise<AlertTriggerEvent[]> {
    return this.alertEventLog.list();
  }

  // -- Agent-backed V3 runners ----------------------------------------------

  /**
   * Run one prompt through the agent kernel and resolve the final answer.
   * Creates a throwaway session; the run settles via the event stream.
   */
  private async runAgentPrompt(content: string, signal?: AbortSignal, recovery?: ResearchSynthesisInput['recovery']): Promise<string> {
    // Keep synthesis runs out of the user's copilot history. The run still
    // uses the normal kernel/runtime contract, but its session is internal.
    const session = await this.kernel.sessions.createSession('__trail_internal_research__');
    let agentRunId: string | undefined;
    let cleanup = () => {};
    try {
      const answer = new Promise<string>((resolve, reject) => {
        const stop = (code: string, message: string) => {
          cleanup();
          if (agentRunId) void this.kernel.runs.cancelRun(session.id, agentRunId).catch(() => undefined);
          reject(createCodeError(code, message));
        };
        const timer = setTimeout(
          () => stop('SYNTHESIS_TIMEOUT', 'Agent synthesis timed out.'),
          240_000
        );
        const abort = () => stop('SYNTHESIS_CANCELLED', 'Synthesis cancelled.');
        signal?.addEventListener('abort', abort, { once: true });
        const unsubscribe = this.kernel.runs.subscribe((event: AgentEvent) => {
          if (event.sessionId !== session.id) return;
          if (event.type === 'run_completed') {
            cleanup();
            resolve(event.payload.answer);
          } else if (event.type === 'run_failed') {
            cleanup();
            reject(createCodeError(event.payload.error.code, event.payload.error.message));
          }
        });
        cleanup = () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', abort);
          unsubscribe();
        };
      });
      // A rejection can precede startRun/onAgentRun returning.
      void answer.catch(() => undefined);
      if (signal?.aborted) throw createCodeError('SYNTHESIS_CANCELLED', 'Synthesis cancelled.');
      const run = await this.kernel.runs.startRun(session.id, content);
      agentRunId = run.id;
      if (signal?.aborted) {
        await this.kernel.runs.cancelRun(session.id, run.id);
        throw createCodeError('SYNTHESIS_CANCELLED', 'Synthesis cancelled.');
      }
      await recovery?.onAgentRun(run.id, session.id);
      return await answer;
    } catch (error) {
      if (agentRunId) await this.kernel.runs.cancelRun(session.id, agentRunId).catch(() => undefined);
      throw error;
    } finally {
      cleanup();
      // Recovery-linked sessions retain their trace and run history.
      if (!recovery) await this.kernel.deleteSession(session.id).catch(() => undefined);
    }
  }

  private runResearchSynthesis = async (
    input: ResearchSynthesisInput,
    signal?: AbortSignal
  ): Promise<ResearchSynthesis> => {
    const answer = await this.runAgentPrompt(buildSynthesisPrompt(input), signal, input.recovery);
    return parseSynthesisJson(answer);
  };

  private runThesisImpact = async (
    input: ThesisImpactInput,
    signal?: AbortSignal
  ): Promise<{ kind: ThesisImpact['kind']; summary: string; updatedThesis: InvestmentThesis }> => {
    const answer = await this.runAgentPrompt(buildImpactPrompt(input), signal);
    return parseImpactJson(answer);
  };

  private runRiskSummary = async (
    input: PortfolioRiskSynthesisInput,
    signal?: AbortSignal
  ): Promise<string> => {
    const answer = await this.runAgentPrompt(buildRiskSummaryPrompt(input), signal);
    return answer.trim();
  };

  /** OS notification + renderer push + thesis-impact hook for alert triggers. */
  private async handleAlertTrigger(event: AlertTriggerEvent): Promise<void> {
    this.window?.webContents.send('alerts:triggered', event);
    if (Notification.isSupported()) {
      new Notification({
        title: `Trail — ${event.title}`,
        body: event.message,
      }).show();
    }
    if (!event.symbol) return;
    const theses = await this.thesisRepository.getBySymbol(event.symbol);
    if (theses.length === 0) return;
    try {
      const impact = await this.thesisService.reEvaluate(event.symbol, {
        ruleId: event.ruleId,
        ruleType: event.ruleType,
        eventId: event.id,
      });
      this.window?.webContents.send('thesis:impact', impact);
    } catch (error) {
      // An alert must never crash the engine tick; the trigger is already logged.
      console.error('thesis impact evaluation failed:', error);
    }
  }

  // -------------------------------------------------------------------------
  // LLM control plane
  // -------------------------------------------------------------------------

  private requireLlm() {
    const api = this.kernel.getLlmApi();
    if (!api) {
      throw createCodeError(
        'LLM_UNAVAILABLE',
        'The LLM control plane is only available with the Pi runtime. Set FINAGENT_AGENT_PROVIDER=pi-runtime.'
      );
    }
    return api;
  }

  getLlmState(): Promise<LlmRuntimeState> {
    return this.requireLlm().getState();
  }

  private async preferredModel() {
    const selected = await this.credentials.getDefaultModel();
    if (selected !== undefined) {
      if (selected && (await this.listCredentials()).some(c => c.provider === selected.provider && c.config?.enabled === false)) return null;
      return selected;
    }
    const { FINAGENT_PI_ARGS, FINAGENT_PI_PROVIDER, FINAGENT_PI_MODEL, ANTHROPIC_MODEL } = process.env;
    const id = FINAGENT_PI_MODEL ?? ANTHROPIC_MODEL;
    if (!FINAGENT_PI_ARGS && id) return { provider: FINAGENT_PI_PROVIDER ?? 'anthropic', id };
  }

  private assertModelIdle() {
    if (this.kernel.runs.isRunning() || this.researchService.hasActiveRuns()) {
      throw createCodeError('MODEL_BUSY', 'Wait for the active run to finish.');
    }
  }

  async listModels(): Promise<LlmModel[]> {
    const disabled = new Set((await this.listCredentials()).filter(c => c.config?.enabled === false).map(c => c.provider));
    return (await this.requireLlm().listModels()).filter(m => !disabled.has(m.provider));
  }

  async setModel(input: unknown): Promise<LlmRuntimeState> {
    const request = requireObject(input);
    const provider = providerId(request.provider);
    const id = modelId(request.modelId);
    if (!(await this.listModels()).some(m => m.provider === provider && m.id === id && !m.api?.startsWith('trail-local-setup-'))) invalid('INVALID_MODEL');
    this.assertModelIdle();
    const state = await this.requireLlm().setModel(provider, id);
    await this.credentials.setDefaultModel({ provider, id });
    return state;
  }

  listThinkingLevels(): Promise<string[]> {
    return this.requireLlm().listThinkingLevels();
  }

  async setThinkingLevel(input: unknown): Promise<LlmRuntimeState> {
    const request = requireObject(input);
    return this.requireLlm().setThinkingLevel(requireString(request.level, 'level'));
  }

  async getProviders(): Promise<ProviderStatus[]> {
    const credentials = await this.listCredentials();
    const configured = (await this.preferredModel())?.provider ??
      (process.env.FINAGENT_PI_ARGS ? undefined : process.env.FINAGENT_PI_PROVIDER);
    try {
      const llm = this.requireLlm();
      const models = await llm.listModels();
      const active = !models.length ? (await llm.getState()).model?.provider : undefined;
      return providerStatuses(models, credentials, configured ?? active).map(status => {
        const config = credentials.find(c => c.provider === status.provider)?.config;
        if (!config) return status;
        return { ...status, custom: true, displayName: config.displayName, modelCount: config.models.length,
          status: config.enabled === false ? 'unavailable' : status.status };
      });
    } catch (error) {
      return providerStatuses([], credentials, configured, toIpcError(error));
    }
  }

  async listCredentials(): Promise<CredentialInfo[]> {
    return (await this.credentials.listCredentials()).filter(info => isLlmProvider(info.provider));
  }

  private async llmCredentialKey(provider: string): Promise<string> {
    if (!isLlmProvider(provider)) throw createCodeError('INVALID_ARGUMENT', 'Invalid LLM provider.');
    const info = (await this.listCredentials()).find(item => item.provider === provider);
    return info?.custom ? `custom:${provider}` : provider;
  }

  async setCredential(input: unknown): Promise<void> {
    const request = requireObject(input);
    this.assertModelIdle();
    const provider = providerId(request.provider);
    const apiKey = requireString(request.apiKey, 'apiKey');
    await this.credentials.setCredential(await this.llmCredentialKey(provider), apiKey);
    // The extension registers providers at Pi startup — respawn to pick up.
    await this.requireLlm().restart();
  }

  async removeCredential(input: unknown): Promise<void> {
    const request = requireObject(input);
    this.assertModelIdle();
    await this.credentials.removeCredential(await this.llmCredentialKey(providerId(request.provider)));
    await this.requireLlm().restart();
  }

  async checkProvider(input: unknown): Promise<ProviderCheckResult> {
    const request = requireObject(input) as unknown as ProviderCheck;
    const name = providerId(request.name);
    const existing = await this.credentials.getCustomProvider(name);
    const draft = validateDraft(request, existing);
    const signal = AbortSignal.timeout(20_000);
    if (request.action === 'list') return listRemoteModels(draft, request.api === 'auto', signal);
    if (request.action !== 'test' && request.action !== 'detect') invalid();
    const id = modelId(request.modelId);
    const result = await checkRemoteModel(draft, id, request.action === 'detect', signal);
    for (const { api, ok } of result.tests ?? []) {
      const baseUrl = draft.endpoints[api] ?? detectBase(draft.baseUrl, api);
      this.modelTests.set(connectionKey({ ...draft, api, baseUrl }, id), ok);
    }
    return result;
  }

  async setCustomProvider(input: unknown): Promise<void> {
    const request = requireObject(input);
    const name = providerId(request.name);
    const existing = await this.credentials.getCustomProvider(name);
    if (!isLlmProvider(name) || (existing && request.create === true) ||
        (!existing && (await this.listCredentials()).some(c => c.provider === name))) invalid('MODEL_DUPLICATE');
    const config = validateConfig(request as unknown as CustomProviderConfig, existing);
    const selected = request.defaultId ? modelId(request.defaultId) : undefined;
    if (selected && (!config.enabled || !config.models.some(m => m.id === selected))) invalid('INVALID_MODEL');
    if (existing && !request.apiKey) delete config.apiKey;
    if (existing && request.headers === undefined && config.headers === existing.headers) delete config.headers;
    this.assertModelIdle();
    await this.credentials.setCustomProvider(config, selected);
    await this.kernel.getLlmApi()?.restart();
  }

  async setProviderEnabled(input: unknown): Promise<void> {
    const request = requireObject(input);
    if (typeof request.enabled !== 'boolean') invalid();
    this.assertModelIdle();
    await this.credentials.setEnabled(providerId(request.name), request.enabled);
    await this.kernel.getLlmApi()?.restart();
  }

  async removeCustomProvider(input: unknown): Promise<void> {
    const request = requireObject(input);
    this.assertModelIdle();
    await this.credentials.removeCustomProvider(providerId(request.name));
    await this.kernel.getLlmApi()?.restart();
  }

  async testProvider(input: unknown): Promise<LlmTestResult> {
    this.assertModelIdle();
    const request = requireObject(input);
    const provider = requireString(request.provider, 'provider');
    const id = requireString(request.modelId, 'modelId');
    const connection = await this.modelConnection(provider, id);
    const result = await this.requireLlm().testProvider(provider, id);
    this.modelTests.set(connection, result.ok);
    return result;
  }

  private async modelConnection(provider: string, id: string): Promise<string> {
    const config = await this.credentials.getCustomProvider(provider);
    const entry = config?.models.find(item => item.id === id);
    if (config && entry) return connectionKey({ ...config, ...modelTransport(config, entry) }, id);
    const credential = (await this.listCredentials()).find(item => item.provider === provider);
    return JSON.stringify([provider, id, credential?.updatedAt]);
  }

  // -------------------------------------------------------------------------
  // Evaluation & observability (V7 spec §15, §52-63)
  // -------------------------------------------------------------------------

  /** Renderer-safe settings + live connection state (never the API key). */
  async getEvaluationSettings(): Promise<{
    settings: EvaluationSettings;
    connection: LangSmithConnectionStatus;
    langfuse: LangfuseConnectionStatus;
  }> {
    return {
      settings: this.evaluationSettings,
      connection: await this.testEvaluationConnection(),
      langfuse: await this.testLangfuseConnection(),
    };
  }

  async setEvaluationSettings(input: unknown): Promise<EvaluationSettings> {
    const request = requireObject(input);
    const sanitized = sanitizeSettings({ ...this.evaluationSettings, ...request });
    const changed =
      sanitized.tracingEnabled !== this.evaluationSettings.tracingEnabled ||
      sanitized.langsmithProject !== this.evaluationSettings.langsmithProject ||
      sanitized.langsmithEndpoint !== this.evaluationSettings.langsmithEndpoint ||
      sanitized.langfuseTracingEnabled !== this.evaluationSettings.langfuseTracingEnabled ||
      sanitized.langfuseHost !== this.evaluationSettings.langfuseHost ||
      sanitized.privacyLevel !== this.evaluationSettings.privacyLevel;
    this.evaluationSettings = sanitized;
    await this.evaluationStore.saveSettings(sanitized);
    if (changed) {
      this.evaluationRedactor = new EvaluationRedactor(sanitized.privacyLevel);
      this.applyRuntimeExtensions();
      await this.refreshEvaluationBackend();
      // Env changes (tracing vars, privacy level) apply at the next Pi spawn.
      if (this.kernel.getLlmApi()) {
        await this.kernel.getLlmApi()!.restart();
      }
    }
    return sanitized;
  }

  /** Store the LangSmith API key via safeStorage; renderer never reads it back. */
  async setEvaluationCredential(input: unknown): Promise<void> {
    const request = requireObject(input);
    const apiKey = requireString(request.apiKey, 'apiKey');
    await this.credentials.setCredential('langsmith', apiKey);
    this.evaluationSettings = { ...this.evaluationSettings, apiKeyConfigured: true, updatedAt: Date.now() };
    await this.evaluationStore.saveSettings(this.evaluationSettings);
    await this.refreshEvaluationBackend();
  }

  async removeEvaluationCredential(): Promise<void> {
    await this.credentials.removeCredential('langsmith');
    this.evaluationSettings = { ...this.evaluationSettings, apiKeyConfigured: false, updatedAt: Date.now() };
    await this.evaluationStore.saveSettings(this.evaluationSettings);
    await this.refreshEvaluationBackend();
  }

  async setLangfuseCredential(input: unknown): Promise<void> {
    const request = requireObject(input);
    const publicKey = requireString(request.publicKey, 'publicKey');
    const secretKey = requireString(request.secretKey, 'secretKey');
    await this.credentials.setCredential('langfuse', serializeLangfuseCredential(publicKey, secretKey));
    this.evaluationSettings = { ...this.evaluationSettings, langfuseConfigured: true, updatedAt: Date.now() };
    await this.evaluationStore.saveSettings(this.evaluationSettings);
    await this.refreshEvaluationBackend();
  }

  async removeLangfuseCredential(): Promise<void> {
    await this.credentials.removeCredential('langfuse');
    this.evaluationSettings = { ...this.evaluationSettings, langfuseConfigured: false, updatedAt: Date.now() };
    await this.evaluationStore.saveSettings(this.evaluationSettings);
    await this.refreshEvaluationBackend();
  }

  async testLangfuseConnection(): Promise<LangfuseConnectionStatus> {
    const raw = await this.credentials.getCredential('langfuse');
    const backend = resolveLangfuseBackend({
      settings: { ...this.evaluationSettings, langfuseTracingEnabled: true },
      storedCredential: raw,
      privacyLevel: this.evaluationSettings.privacyLevel,
    });
    const status = await backend.status();
    return {
      connected: status.available,
      configured: Boolean(raw),
      endpoint: status.endpoint,
      error: status.available ? undefined : status.message,
      message: status.message,
    };
  }

  async testEvaluationConnection(): Promise<LangSmithConnectionStatus> {
    const key = await this.credentials.getCredential('langsmith');
    const backend = resolveBackend(this.evaluationSettings, key);
    const status = await backend.status();
    return {
      connected: status.available,
      configured: Boolean(key && this.evaluationSettings.tracingEnabled),
      project: this.evaluationSettings.langsmithProject,
      endpoint: status.endpoint,
      error: status.available ? undefined : status.message,
      message: status.message,
    };
  }

  // Renderer cannot supply a provider, credentials, a dataset or an execution callback.
  runLab(input: unknown) {
    return ExperimentService.runLab(this.trialStore, this.methods, input);
  }

  runRollout(input: unknown) {
    return ExperimentService.runRollout(this.trialStore, this.methods, input);
  }

  runTuning(input: unknown) {
    return ExperimentService.runTuning(this.trialStore, this.methods, input);
  }

  runMethodTrial(input: unknown) {
    return ExperimentService.runMethodTrial(this.trialStore, this.methods, input);
  }

  runResearchReplay() {
    return ExperimentService.runResearchReplay();
  }

  async listEvaluationExperiments(): Promise<EvaluationExperiment[]> {
    return this.evaluationStore.listExperiments();
  }

  async getEvaluationExperiment(
    input: unknown
  ): Promise<
    | {
        experiment: EvaluationExperiment;
        runs: EvaluationRun[];
        results: EvaluationResultRecord[];
      }
    | undefined
  > {
    const request = requireObject(input);
    const id = requireString(request.id, 'id');
    const experiment = await this.evaluationStore.getExperiment(id);
    if (!experiment) return undefined;
    return {
      experiment,
      runs: await this.evaluationStore.listRuns(id),
      results: await this.evaluationStore.listResults(id),
    };
  }

  async listEvaluationBaselines(): Promise<EvaluationBaseline[]> {
    return this.evaluationStore.listBaselines();
  }

  /** V9.1: persisted trace-link lookup for a trail run id (reuses the store; no new correlation). */
  async getEvaluationTraceLink(input: unknown): Promise<{ runId: string; traceRef?: TraceReference; recordedAt?: number } | undefined> {
    const request = requireObject(input);
    const runId = requireString(request.runId, 'runId');
    const link = await this.evaluationStore.lookupTraceLink(runId);
    if (!link) return undefined;
    return { runId: link.runId, traceRef: link.traceRef, recordedAt: link.recordedAt };
  }

  async submitEvaluationFeedback(input: unknown): Promise<void> {
    const request = requireObject(input);
    const caseId = requireString(request.caseId, 'caseId');
    await this.evaluationStore.addFeedback({
      id: `feedback-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      caseId,
      runId: typeof request.runId === 'string' ? request.runId : undefined,
      verdict: request.verdict === 'bad' ? 'bad' : 'good',
      note: typeof request.note === 'string' ? request.note : undefined,
      createdAt: Date.now(),
    });
  }

  async listEvaluationFeedback(): Promise<HumanFeedback[]> {
    return this.evaluationStore.listFeedback();
  }

  /** Resolve a benchmark case definition for the case-detail view (spec §69). */
  async getEvaluationCase(input: unknown): Promise<EvaluationCase | undefined> {
    const request = requireObject(input);
    const id = requireString(request.id, 'id');
    for (const entry of embeddedDatasets) {
      const found = entry.load().cases.find((case_) => case_.id === id);
      if (found) return found;
    }
    const userDatasets = await this.evaluationStore.listDatasets();
    for (const dataset of userDatasets) {
      const found = dataset.cases.find((case_) => case_.id === id);
      if (found) return found;
    }
    return undefined;
  }

  /** Diagnostics: extension/trace/backend availability without secrets (spec §86). */
  async getEvaluationStatus(): Promise<{
    backend: EvaluationBackendKind;
    tracingEnabled: boolean;
    langfuseTracingEnabled: boolean;
    privacyLevel: PrivacyLevel;
    project: string;
  }> {
    return {
      backend: this.evaluationBackend.kind,
      tracingEnabled: this.evaluationSettings.tracingEnabled,
      langfuseTracingEnabled: this.evaluationSettings.langfuseTracingEnabled,
      privacyLevel: this.evaluationSettings.privacyLevel,
      project: this.evaluationSettings.langsmithProject,
    };
  }

  // -------------------------------------------------------------------------
  // V7 internals
  // -------------------------------------------------------------------------

  /** Keep the runtime extension list in sync with evaluation settings. */
  private applyRuntimeExtensions(): void {
    if (!(this.kernel.runtime instanceof PiRuntimeAdapter)) return;
    const extra: string[] = [];
    if (this.evaluationSettings.tracingEnabled) {
      extra.push(getLangSmithExtensionEntry());
    }
    this.kernel.runtime.setExtensions(listBundledPiExtensions(extra));
  }

  /** Reload LangSmith / Langfuse credentials so the backend reflects storage changes. */
  private async refreshEvaluationBackend(): Promise<void> {
    const key = await this.credentials.getCredential('langsmith');
    const langfuseRaw = await this.credentials.getCredential('langfuse');
    const langfuse = resolveLangfuseBackend({
      settings: this.evaluationSettings,
      storedCredential: langfuseRaw,
      privacyLevel: this.evaluationSettings.privacyLevel,
    });
    this.langfuseBackend = langfuse instanceof LangfuseEvaluationBackend ? langfuse : undefined;
    const backend = this.langfuseBackend ?? resolveBackend(this.evaluationSettings, key);
    this.evaluationBackend = backend;
    this.traceCorrelation = new TraceCorrelationService({
      backend,
      store: this.evaluationStore,
    });
    void backend.status().catch(() => undefined);
  }

  /** Observe run lifecycle events and persist redacted evaluation records. */
  private observeRunEvent(event: AgentEvent): void {
    if (event.type === 'run_started') {
      this.evalRuns.set(event.runId, {
        sessionId: event.sessionId,
        startedAt: event.timestamp,
        toolCalls: [],
        answer: '',
        input: event.payload.userMessage?.content,
      });
      return;
    }
    const pending = this.evalRuns.get(event.runId);
    if (!pending) return;
    if (event.type === 'tool_started') {
      pending.toolCalls.push(event.payload.toolCall);
    } else if (event.type === 'message_completed') {
      pending.answer = event.payload.answer;
    } else if (event.type === 'run_completed' || event.type === 'run_failed') {
      if (event.type === 'run_failed') pending.error = event.payload.error;
      const completed = event.type === 'run_completed';
      void this.settleEvaluationRun(event.runId, event.sessionId, completed, event.timestamp);
    }
  }

  private async settleEvaluationRun(
    runId: string,
    sessionId: string,
    completed: boolean,
    endedAt: number
  ): Promise<void> {
    const pending = this.evalRuns.get(runId);
    this.evalRuns.delete(runId);
    if (!pending) return;
    const status: EvaluationRunStatus = completed ? 'completed' : 'failed';
    const toolCalls: ToolCallRecord[] = pending.toolCalls.map((toolCall) => ({
      id: toolCall.id,
      toolName: toolCall.toolName,
      args: toolCall.args,
      startedAt: toolCall.startedAt,
      completedAt: toolCall.completedAt,
      status: toolCall.status === 'success' ? 'success' : 'error',
      error: toolCall.error,
      result: toolCall.result,
    }));
    const run: EvaluationRun = {
      id: runId,
      experimentId: OBSERVABILITY_EXPERIMENT_ID,
      caseId: '',
      datasetId: '',
      status,
      startedAt: pending.startedAt,
      completedAt: endedAt,
      latencyMs: Math.max(0, endedAt - pending.startedAt),
      answer: this.evaluationRedactor.redactAnswer(pending.answer),
      toolCalls: toolCalls.map((toolCall) => this.evaluationRedactor.redactToolCall(toolCall)),
      failureModes: [],
      error: pending.error,
    };
    try {
      await this.evaluationStore.addRun(run);
    } catch (error) {
      mainErrorLog.push({
        at: Date.now(),
        source: 'main',
        message: `Evaluation store write failed: ${error instanceof Error ? error.message : String(error)}`,
        stack: null,
      });
    }
    const session = await this.kernel.sessions.getSession(sessionId).catch(() => undefined);
    const threadId = session?.runtimeSessionId;
    let ref = await this.exportAgentTrace({
      runId,
      sessionId,
      threadId,
      startedAt: pending.startedAt,
      completedAt: endedAt,
      input: pending.input,
      answer: run.answer,
      toolCalls: run.toolCalls,
      error: pending.error,
      completed,
    });
    if (ref) {
      await this.persistTraceLink(runId, ref);
    } else {
      ref = await this.traceCorrelation.recordRun({
        trailRunId: runId,
        trailSessionId: sessionId,
        threadId,
        startedAt: pending.startedAt,
        completedAt: endedAt,
      });
    }
    if (ref.backend === 'none' && this.evaluationSettings.tracingEnabled) {
      mainErrorLog.push({
        at: Date.now(),
        source: 'main',
        message: 'Trace correlation: no LangSmith trace matched the finished run.',
        stack: null,
      });
    }
    if (this.evaluationSettings.langfuseTracingEnabled && !this.langfuseBackend) {
      mainErrorLog.push({
        at: Date.now(),
        source: 'main',
        message: 'Langfuse tracing is enabled but credentials are missing or the exporter failed to initialize.',
        stack: null,
      });
    }
  }

  private async persistTraceLink(
    runId: string,
    ref: import('@finagent/core').TraceReference
  ): Promise<void> {
    try {
      await this.evaluationStore.recordTraceLink({ runId, traceRef: ref, recordedAt: Date.now() });
    } catch (error) {
      mainErrorLog.push({
        at: Date.now(),
        source: 'main',
        message: `Trace link persist failed: ${error instanceof Error ? error.message : String(error)}`,
        stack: null,
      });
    }
  }

  private async exportAgentTrace(input: {
    runId: string;
    sessionId: string;
    threadId?: string;
    startedAt: number;
    completedAt: number;
    input?: string;
    answer?: string;
    toolCalls: ToolCallRecord[];
    error?: ApiError;
    completed: boolean;
  }): Promise<import('@finagent/core').TraceReference | undefined> {
    if (!this.langfuseBackend) return undefined;
    try {
      const ref = await this.langfuseBackend.exportAgentRun({
        trailRunId: input.runId,
        sessionId: input.sessionId,
        threadId: input.threadId,
        startedAt: input.startedAt,
        completedAt: input.completedAt,
        input: input.input,
        output: input.answer,
        toolCalls: input.toolCalls,
        error: input.error,
        metadata: {
          trailRunId: input.runId,
          trailSessionId: input.sessionId,
          threadId: input.threadId,
          runKind: 'normal',
          trailVersion: currentTrailVersion(),
        },
      });
      if (ref.traceId) {
        const scores = scoresFromAgentRun({
          completed: input.completed,
          toolCalls: input.toolCalls,
          latencyMs: Math.max(0, input.completedAt - input.startedAt),
        });
        await this.langfuseBackend.submitScores(ref.traceId, scores);
      }
      return ref;
    } catch (error) {
      mainErrorLog.push({
        at: Date.now(),
        source: 'main',
        message: `Langfuse agent export failed: ${error instanceof Error ? error.message : String(error)}`,
        stack: null,
      });
      return undefined;
    }
  }

  private async exportResearchTrace(result: import('@finagent/shared').ResearchRunResult): Promise<void> {
    if (!this.langfuseBackend) {
      if (this.evaluationSettings.langfuseTracingEnabled) {
        mainErrorLog.push({
          at: Date.now(),
          source: 'main',
          message: 'Langfuse tracing is enabled but no exporter is available; Deep Research completed without a remote trace.',
          stack: null,
        });
      }
      return;
    }
    try {
      const finishedAt = result.summary.finishedAt ?? Date.now();
      const ref = await this.langfuseBackend.exportResearchRun({
        trailRunId: result.summary.id,
        startedAt: result.summary.startedAt,
        completedAt: finishedAt,
        symbol: result.summary.symbol,
        strategyId: result.report?.strategyId,
        query: `Deep research ${result.summary.symbol}`,
        capabilities: result.report?.capabilityRuns.map((run) => ({
          capabilityId: run.capabilityId,
          status: run.status,
          startedAt: run.fetchedAt,
          finishedAt: run.fetchedAt,
          error: run.error,
        })) ?? result.summary.plannedCapabilities.map((id) => ({
          capabilityId: id,
          status: result.summary.completedCapabilities.includes(id) ? 'success' : 'unavailable',
        })),
        report: result.report,
        model: this.evaluationSettings.langfuseTracingEnabled ? 'trail-synthesizer' : undefined,
        metadata: {
          trailRunId: result.summary.id,
          runKind: 'normal',
          trailVersion: currentTrailVersion(),
          symbol: result.summary.symbol,
          strategyId: result.report?.strategyId,
        },
      });
      const scores = scoresFromResearchReport(result.report, undefined, Math.max(0, finishedAt - result.summary.startedAt));
      if (ref.traceId && scores.length > 0) {
        await this.langfuseBackend.submitScores(ref.traceId, scores);
      }
      if (ref.traceId) await this.persistTraceLink(result.summary.id, ref);
    } catch (error) {
      mainErrorLog.push({
        at: Date.now(),
        source: 'main',
        message: `Langfuse Deep Research export failed: ${error instanceof Error ? error.message : String(error)}`,
        stack: null,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Diagnostics (spec §35–36)
  // -------------------------------------------------------------------------

  async collectDiagnostics(): Promise<DiagnosticsBundle> {
    let llmState: LlmRuntimeState | null = null;
    try {
      llmState = await this.requireLlm().getState();
    } catch {
      // Local provider (no Pi runtime) — llm fields stay null.
    }
    // V8.1 §40: Pi runtime facts (sanitized). Local backend → all nulls.
    let piDiag = {
      status: 'unknown' as 'idle' | 'running' | 'exited' | 'unknown',
      command: null as string | null,
      cwd: null as string | null,
      extensions: [] as string[],
      providersConfigured: [] as string[],
      model: null as string | null,
      lastExitCode: null as number | null,
      lastExitSignal: null as string | null,
      stderrTail: null as string | null,
      observabilityDegraded: null as boolean | null,
    };
    if (this.kernel.runtime instanceof PiRuntimeAdapter) {
      try {
        piDiag = await this.kernel.runtime.getRuntimeDiagnostics(llmState);
      } catch {
        // Diagnostics must never fail because the runtime object slipped.
      }
    }
    let providerSummaries: FinancialProviderSummary[] = [];
    try {
      providerSummaries = this.listFinancialProviders();
    } catch {
      // Provider wiring lands with the connector slice; empty until then.
    }
    return collectDiagnostics({
      version: app.getVersion(),
      os: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron ?? null,
      agentProviderId: readAgentProvider(),
      agentState: llmState?.runtimeProvider ?? null,
      llmProviderId: llmState?.model?.provider ?? null,
      llmModel: llmState?.model?.id ?? null,
      financialProviders: providerSummaries,
      brokerConnected: providerSummaries.some((p) => p.id === 'longbridge-broker'),
      brokerAccountCount: providerSummaries.some((p) => p.id === 'longbridge-broker') ? 1 : 0,
      skillsLoadedCount: this.skillHub.listSkills().length,
      capabilities: this.registry,
      resources: { dev: !app.isPackaged, root: getRuntimeRoot() },
      evaluation: {
        backend: this.evaluationBackend.kind,
        tracingEnabled: this.evaluationSettings.tracingEnabled,
        privacyLevel: this.evaluationSettings.privacyLevel,
        project: this.evaluationSettings.langsmithProject,
        // Connection liveness is probed on demand (testEvaluationConnection);
        // the bundle only records configured/disabled state (spec §86).
        connected: null,
        traceStatus: this.evaluationSettings.tracingEnabled ? 'configured' : 'disabled',
        datasets: this.evaluationStore
          ? await this.listEvaluationDatasetIds()
          : [],
      },
      errors: mainErrorLog.recent(20),
      pi: {
        status: piDiag.status,
        command: piDiag.command,
        cwd: piDiag.cwd,
        extensions: piDiag.extensions,
        providersConfigured: piDiag.providersConfigured,
        model: piDiag.model,
        lastExitCode: piDiag.lastExitCode,
        lastExitSignal: piDiag.lastExitSignal,
        stderrTail: piDiag.stderrTail,
        observabilityDegraded: piDiag.observabilityDegraded,
      },
    });
  }

  /** V8.1 §40: restart the Pi runtime from Diagnostics. Best-effort. */
  async restartRuntime(): Promise<void> {
    if (!(this.kernel.runtime instanceof PiRuntimeAdapter)) {
      throw createCodeError('RUNTIME_RESTART_UNSUPPORTED', 'Only the Pi runtime can be restarted.');
    }
    this.assertModelIdle();
    await this.kernel.runtime.restart();
  }

  /** Embedded + user dataset ids for diagnostics (spec §86). */
  private async listEvaluationDatasetIds(): Promise<string[]> {
    const ids: string[] = [];
    for (const entry of embeddedDatasets) {
      try {
        ids.push(entry.load().id);
      } catch {
        // A broken embedded dataset must not break diagnostics.
      }
    }
    try {
      const user = await this.evaluationStore.listDatasets();
      ids.push(...user.map((dataset) => dataset.id));
    } catch {
      // Store failures are already logged elsewhere.
    }
    return [...new Set(ids)];
  }

  // -------------------------------------------------------------------------
  // Environment health check (onboarding step 4, spec §30)
  // -------------------------------------------------------------------------

  async checkHealth(): Promise<{
    ai: {
      status: AiCheckStatus;
      ok: boolean;
      detail: string | null;
      error: { code: string; message: string } | null;
    };
    marketData: { ok: boolean; detail: string | null; error: { code: string; message: string } | null };
    skills: { ok: boolean; detail: string | null; error: { code: string; message: string } | null };
    agentRuntime: { ok: boolean; detail: string | null; error: { code: string; message: string } | null };
  }> {
    const item = (ok: boolean, detail: string | null, error: { code: string; message: string } | null = null) => ({
      ok,
      detail,
      error,
    });

    const aiItem = (status: AiCheckStatus, ...rest: Parameters<typeof item>) => ({ status, ...item(...rest) });
    let ai = aiItem('unavailable', false, null, { code: 'LLM_UNAVAILABLE', message: 'LLM control plane unavailable' });
    try {
      const state = this.usesPi ? await this.requireLlm().getState() : undefined;
      if (!state || state.runtimeProvider === 'local') {
        ai = aiItem('local', true, 'Local agent runtime (no online model needed)');
      } else if (state.model) {
        const { provider, id } = state.model;
        const detail = `${provider} · ${id}`;
        const passed = this.modelTests.get(await this.modelConnection(provider, id));
        if (passed === undefined) ai = aiItem('unverified', true, detail);
        else if (passed) ai = aiItem('verified', true, detail);
        else ai = aiItem('failed', false, detail, { code: 'LLM_TEST_FAILED', message: 'Connection test failed' });
      } else {
        ai = aiItem('unconfigured', false, null, { code: 'LLM_NO_MODEL', message: 'No model selected' });
      }
    } catch {
      // ai stays failed.
    }

    let marketData = item(false, null, { code: 'MARKET_DATA_UNAVAILABLE', message: 'Market data check failed' });
    try {
      const quoteCapability = this.registry.get('market.quote');
      if (!quoteCapability) {
        marketData = item(false, null, { code: 'CAPABILITY_MISSING', message: 'market.quote capability missing' });
      } else {
        const symbol = DEFAULT_WATCHLIST_SYMBOLS[0];
        const outcome = await this.executor.run(quoteCapability, { symbol }, { timeoutMs: 20_000 });
        marketData =
          outcome.record.status === 'success'
            ? item(true, `Quote check passed (${symbol})`)
            : item(false, null, { code: 'QUOTE_FAILED', message: outcome.record.error ?? 'Quote check failed' });
      }
    } catch (error) {
      marketData = item(false, null, {
        code: 'QUOTE_FAILED',
        message: error instanceof Error ? error.message : 'Quote check failed',
      });
    }

    const skillsCount = this.skillHub.listSkills().length;
    const skills = item(
      skillsCount > 0,
      skillsCount > 0 ? `${skillsCount} skills loaded` : null,
      skillsCount > 0 ? null : { code: 'NO_SKILLS', message: 'No skills loaded' }
    );

    const agentRuntime = item(true, 'Agent kernel running', null);

    return { ai, marketData, skills, agentRuntime };
  }

  private async hydrateInstrumentCatalog(userData: string): Promise<void> {
    try {
      const store = new InstrumentCatalogStore(new JsonFileStore(userData));
      this.instrumentResolver = await store.load();
    } catch {
      // Keep the in-memory seed catalog if persistence is unavailable.
    }
  }

  // -------------------------------------------------------------------------
  // Provider connections (spec §8–11)
  // -------------------------------------------------------------------------

  private async providerHealth(provider: AnyProvider): Promise<ProviderHealth | null> {
    try {
      return await provider.status();
    } catch {
      return null;
    }
  }

  /** Renderer-facing mirror of the Connections IPC contract (ui/client/connections.ts). */
  private async entryFor(provider: AnyProvider): Promise<ConnectionEntry> {
    const state = await this.connectionStore.get(provider.id);
    const health = await this.providerHealth(provider);
    const coverage =
      this.providerRouter.coverage().find((c) => c.providerId === provider.id) ?? null;
    const config = await this.connectionStore.getConfig(provider.id);
    const routing = await this.connectionStore.getRouting(DEFAULT_PROVIDER_ROUTING);
    // Installation and interrupted-login state can change outside this process.
    // A saved not-installed result must not hide a newly installed CLI.
    const useLiveHealth = (state?.status === 'connecting' && !this.activeLogin)
      || (state?.status === 'not-installed' && health !== null && health.status !== 'not-installed');
    let hasAccount = false;
    let accountLabel: string | null = null;
    if (provider.kind === 'broker-account') {
      try {
        const accounts = await provider.accounts();
        if (accounts.ok) {
          hasAccount = accounts.data.length > 0;
          accountLabel = accounts.data[0]?.name ?? null;
        }
      } catch {
        // No account info — entry still renders with hasAccount=false.
      }
    }
    return {
      providerId: provider.id,
      kind: provider.kind,
      name: provider.name,
      status: useLiveHealth
        ? health?.status ?? 'not-connected'
        : state?.status ?? health?.status ?? 'not-connected',
      health,
      coverage,
      configurable: provider.id === 'massive',
      configured:
        provider.id === 'massive'
          ? Boolean(await this.credentials.getCredential(MASSIVE_CREDENTIAL_ID))
          : health?.status === 'connected',
      hasAccount,
      accountLabel,
      error: useLiveHealth ? null : state?.error ?? null,
      enabled: config?.enabled !== false,
      endpoint: config?.endpoint ?? null,
      region: config?.region ?? health?.region ?? null,
      routingRole:
        routing.primary === provider.id
          ? 'primary'
          : routing.fallback === provider.id
            ? 'fallback'
            : null,
      recentResult: this.providerRouter.lastResultFor(provider.id) ?? null,
    };
  }

  async listConnections(): Promise<ConnectionEntry[]> {
    return Promise.all(this.providerRouter.list().map((provider) => this.entryFor(provider)));
  }

  async connectProvider(input: unknown): Promise<{ status: 'connecting' | 'connected'; verificationUrl?: string }> {
    const request = requireObject(input);
    const providerId = requireString(request.providerId, 'providerId');
    if (providerId !== 'longbridge') {
      throw createCodeError('CONFIG_UNSUPPORTED', 'Connect is only supported for the Longbridge CLI.');
    }
    if (this.activeLogin) {
      throw createCodeError('LOGIN_IN_PROGRESS', 'A Longbridge login is already in progress.');
    }
    const controller = new AbortController();
    const login = { cancel: () => controller.abort() };
    this.activeLogin = login;
    await this.connectionStore.update({ providerId, status: 'connecting', lastCheck: Date.now() });
    let resolveUrl: (uri: string | undefined) => void;
    const urlPromise = new Promise<string | undefined>((resolve) => {
      resolveUrl = resolve;
    });
    let startupTimedOut = false;
    const urlTimer = setTimeout(() => {
      startupTimedOut = true;
      controller.abort();
    }, 30_000);

    const outcomePromise = startLogin({
      exec: executeLongBridgeCli,
      spawn: spawnLongbridge,
      openUrl: (uri) => shell.openExternal(uri),
      onVerificationUri: (uri) => {
        clearTimeout(urlTimer);
        resolveUrl(uri);
      },
      signal: controller.signal,
    });
    // The device flow continues in the background; completion updates the
    // connection store and pushes `connections:changed` to the renderer.
    const completion = outcomePromise
      .then(async (outcome) => {
        this.marketData.clear();
        if (startupTimedOut) {
          outcome = { status: 'error', error: {
            code: 'LOGIN_START_FAILED',
            message: 'Longbridge did not provide an authorization URL. Check the CLI and network, then retry.',
          } };
        }
        if (outcome.status === 'connected') {
          await this.connectionStore.update({
            providerId,
            status: 'connected',
            lastCheck: Date.now(),
            connectedAt: Date.now(),
          });
        } else if (outcome.status === 'cancelled') {
          await this.connectionStore.update({ providerId, status: 'not-connected', lastCheck: Date.now() });
        } else {
          await this.connectionStore.update({
            providerId,
            status: outcome.status === 'error' && outcome.error.code === 'LONGBRIDGE_NOT_INSTALLED'
              ? 'not-installed' : 'error',
            lastCheck: Date.now(),
            error: outcome.status === 'error' ? outcome.error
              : { code: 'LOGIN_TIMEOUT', message: 'Authorization timed out. Try again.' },
          });
        }
        return outcome;
      })
      .finally(() => {
        clearTimeout(urlTimer);
        resolveUrl(undefined);
        if (this.activeLogin === login) this.activeLogin = null;
        void this.pushConnections();
      });

    // Subscribe to completion immediately: missing binaries / CLI failures
    // must resolve the request instead of leaving a persisted Connecting card.
    void completion.catch(() => undefined);
    const verificationUrl = await urlPromise;
    if (!verificationUrl) {
      const outcome = await completion;
      if (outcome.status === 'connected') return { status: 'connected' };
      const error = outcome.status === 'error' ? outcome.error
        : { code: 'LOGIN_CANCELLED', message: 'Longbridge authorization was cancelled.' };
      throw createCodeError(error.code, error.message);
    }
    return { status: 'connecting', verificationUrl };
  }

  async cancelConnectProvider(input: unknown): Promise<void> {
    const request = requireObject(input);
    const providerId = requireString(request.providerId, 'providerId');
    if (providerId !== 'longbridge') throw createCodeError('CONFIG_UNSUPPORTED', 'Unsupported login provider.');
    if (this.activeLogin) this.activeLogin.cancel();
    else await this.connectionStore.update({ providerId, status: 'not-connected', lastCheck: Date.now() });
  }

  async disconnectProvider(input: unknown): Promise<ConnectionEntry | null> {
    const request = requireObject(input);
    const providerId = requireString(request.providerId, 'providerId');
    const provider = this.providerRouter.get(providerId);
    if (!provider) return null;
    if (providerId === 'longbridge') {
      await longbridgeLogout({ exec: executeLongBridgeCli });
    } else if (providerId === 'massive') {
      await this.credentials.removeCredential(MASSIVE_CREDENTIAL_ID);
    }
    this.marketData.clear();
    await this.connectionStore.update({ providerId, status: 'not-connected', lastCheck: Date.now() });
    return this.entryFor(provider);
  }

  async testProviderConnection(input: unknown): Promise<ProviderHealth> {
    const request = requireObject(input);
    const providerId = requireString(request.providerId, 'providerId');
    if (providerId === 'longbridge') {
      const health = await longbridgeTestConnection({ exec: executeLongBridgeCli });
      const diagnostic: ProviderHealth['diagnostic'] =
        health.status === 'connected'
          ? 'healthy'
          : health.status === 'permission-limited'
            ? 'partial-failure'
            : health.status === 'not-connected'
              ? 'missing-credential'
              : 'unhealthy';
      const result = { ...health, diagnostic };
      await this.persistProviderHealth(providerId, result);
      return result;
    }
    const provider = this.providerRouter.get(providerId);
    if (!provider) throw createCodeError('UNKNOWN_PROVIDER', 'Unknown provider.');
    const startedAt = Date.now();
    if (provider.kind !== 'financial-data') {
      throw createCodeError('CONFIG_UNSUPPORTED', 'This provider uses the Longbridge connection test.');
    }
    const probe = await provider.execute(
      'market.quote',
      { symbol: 'AAPL.US' },
      AbortSignal.timeout(10_000),
      { skipCache: true }
    );
    const health: ProviderHealth = probe.ok
      ? {
          status: 'connected',
          diagnostic: 'healthy',
          lastCheck: Date.now(),
          latencyMs: Date.now() - startedAt,
          message: 'Production data request succeeded.',
        }
      : this.healthFromProviderError(probe.error, startedAt);
    await this.persistProviderHealth(providerId, health);
    return health;
  }

  async setProviderConfig(input: unknown): Promise<ConnectionEntry> {
    const request = requireObject(input);
    const providerId = requireString(request.providerId, 'providerId');
    const config = requireObject(request.config);
    const provider = this.providerRouter.get(providerId);
    if (!provider) throw createCodeError('UNKNOWN_PROVIDER', 'Unknown provider.');
    const existing = await this.connectionStore.getConfig(providerId);
    const apiKey = typeof config.apiKey === 'string' ? config.apiKey.trim() : undefined;
    if (apiKey !== undefined) {
      if (providerId !== 'massive') {
        throw createCodeError('CONFIG_UNSUPPORTED', 'This provider does not accept API keys.');
      }
      if (!apiKey) throw createCodeError('INVALID_ARGUMENT', 'An API key is required.');
      await this.credentials.setCredential(MASSIVE_CREDENTIAL_ID, apiKey);
    }
    const enabled = typeof config.enabled === 'boolean' ? config.enabled : existing?.enabled;
    const endpoint =
      typeof config.endpoint === 'string'
        ? config.endpoint.trim() || undefined
        : existing?.endpoint;
    const region =
      typeof config.region === 'string' ? config.region.trim() || undefined : existing?.region;
    if (endpoint && !endpoint.startsWith('https://')) {
      throw createCodeError('INVALID_ARGUMENT', 'Provider endpoint must use HTTPS.');
    }
    await this.connectionStore.setConfig(providerId, { enabled, endpoint, region });
    let sourceChanged = apiKey !== undefined || (enabled ?? true) !== (existing?.enabled ?? true) ||
      endpoint !== existing?.endpoint || region !== existing?.region;
    const routingRole = config.routingRole;
    if (routingRole === 'primary' || routingRole === 'fallback') {
      const current = await this.connectionStore.getRouting(DEFAULT_PROVIDER_ROUTING);
      const next =
        routingRole === 'primary'
          ? {
              primary: providerId,
              fallback: current.primary === providerId ? current.fallback : current.primary,
            }
          : {
              primary:
                current.primary === providerId ? (current.fallback ?? providerId) : current.primary,
              fallback: providerId,
            };
      await this.connectionStore.setRouting(next);
      this.providerRouter.setRouting(next);
      sourceChanged ||= next.primary !== current.primary || next.fallback !== current.fallback;
    }
    // Cached data and requests still running belong to the previous route.
    if (sourceChanged) this.marketData.clear();
    await this.connectionStore.update({ providerId, status: 'not-connected', lastCheck: Date.now() });
    const massive = this.providerRouter.get('massive');
    if (massive instanceof MassiveFinancialDataProvider) {
      massive.clearCache();
    }
    return this.entryFor(provider);
  }

  private healthFromProviderError(error: { code: string; message: string }, startedAt: number): ProviderHealth {
    const diagnostic =
      error.code === 'CONFIG_MISSING'
        ? 'missing-credential'
        : error.code === 'AUTH_EXPIRED'
          ? 'authentication-failed'
          : error.code === 'RATE_LIMITED'
            ? 'rate-limited'
            : error.code === 'ACCESS_DENIED'
              ? 'partial-failure'
              : error.code === 'TIMEOUT' || error.code === 'UNKNOWN'
                ? 'unreachable'
                : 'unhealthy';
    return {
      status:
        error.code === 'AUTH_EXPIRED'
          ? 'expired'
          : error.code === 'ACCESS_DENIED'
            ? 'permission-limited'
            : 'error',
      diagnostic,
      diagnosticCode: error.code,
      lastCheck: Date.now(),
      latencyMs: Date.now() - startedAt,
      message: redactSecrets(error.message),
    };
  }

  private async persistProviderHealth(providerId: string, health: ProviderHealth): Promise<void> {
    await this.connectionStore.update({
      providerId,
      status: health.status,
      lastCheck: health.lastCheck,
      connectedAt: health.status === 'connected' ? health.lastCheck : undefined,
      error:
        health.diagnosticCode && health.status !== 'connected'
          ? {
              code: health.diagnosticCode,
              message: redactSecrets(health.message ?? 'Provider check failed.'),
            }
          : undefined,
    });
    void this.pushConnections();
  }

  async coverageMatrix(): Promise<ProviderCoverage[]> {
    return this.providerRouter.coverage();
  }

  // -------------------------------------------------------------------------
  // V5: screening / diff / outcome / import (spec §5–49)
  // -------------------------------------------------------------------------

  async screeningRun(input: unknown): Promise<ScreeningRun> {
    const request = requireObject(input);
    const strategy = requireString(request.strategy, 'strategy');
    if (!SCREENING_STRATEGIES.some((def) => def.id === strategy)) {
      throw createCodeError('SCREENING_STRATEGY_INVALID', `Unknown screening strategy: ${strategy}`);
    }
    const query: ScreeningQuery = {
      strategy: strategy as ScreeningStrategy,
      universe: Array.isArray(request.universe) ? request.universe.map(String) : undefined,
      market: typeof request.market === 'string' ? request.market : undefined,
      filters: isRecord(request.filters) ? request.filters : undefined,
      limit: typeof request.limit === 'number' ? request.limit : 20,
    };
    return this.screeningService.runScreening(query);
  }

  async screeningListRuns(): Promise<ScreeningRun[]> {
    return this.screeningService.listRuns();
  }

  async screeningGetRun(input: unknown): Promise<ScreeningRun | undefined> {
    const request = requireObject(input);
    return this.screeningService.getRun(requireString(request.runId, 'runId'));
  }

  async researchGetDiff(input: unknown): Promise<ResearchDiff | undefined> {
    const request = requireObject(input);
    const symbol = requireString(request.symbol, 'symbol').toUpperCase();
    const pinned = 'previousReportId' in request || 'currentReportId' in request;
    const versions = await this.researchService.listReportVersions(symbol);
    if (!pinned && versions.length < 2) return undefined;
    const previousId = pinned ? requireString(request.previousReportId, 'previousReportId') : versions[1]!.id;
    const currentId = pinned ? requireString(request.currentReportId, 'currentReportId') : versions[0]!.id;
    const before = versions.findIndex(({ id }) => id === previousId);
    const after = versions.findIndex(({ id }) => id === currentId);
    if (before < 0 || after < 0) {
      throw createCodeError('REPORT_NOT_FOUND', 'The selected reports are not available for this symbol.');
    }
    if (before <= after) {
      throw createCodeError('INVALID_ARGUMENT', 'Select two distinct reports in chronological order.');
    }

    // Read both indexed versions before considering a cached result. A missing
    // middle report must never turn A → B → C into an implicit A → C diff.
    const [previous, current] = await Promise.all([
      this.researchService.getReport(previousId),
      this.researchService.getReport(currentId),
    ]);
    if (!previous || previous.id !== previousId || previous.symbol !== symbol ||
        !current || current.id !== currentId || current.symbol !== symbol ||
        previous.generatedAt !== versions[before].generatedAt || current.generatedAt !== versions[after].generatedAt ||
        (previous.instrumentId && current.instrumentId && previous.instrumentId !== current.instrumentId)) {
      throw createCodeError('REPORT_NOT_FOUND', 'The selected report versions are unavailable or incompatible.');
    }
    // Explicit comparisons are read-only. Today's thesis and the automation
    // cache describe the latest state, never a historical snapshot.
    if (pinned || previous.plan || current.plan) return buildDiff(previous, current);
    const cached = await this.diffRepository.getBySymbol(symbol);
    if (cached?.previousReportId === previousId && cached.currentReportId === currentId) return cached;
    const diff = buildDiff(previous, current, { thesis: await this.latestThesisFor(symbol) });
    await this.diffRepository.save(diff);
    return diff;
  }

  async outcomeListOpinions(input: unknown): Promise<ResearchOpinion[]> {
    const request = isRecord(input) ? input : {};
    return this.outcomeRepository.listOpinions(
      typeof request.symbol === 'string' ? request.symbol.toUpperCase() : undefined
    );
  }

  async outcomeListOutcomes(input: unknown): Promise<ResearchOutcome[]> {
    const request = isRecord(input) ? input : {};
    return this.outcomeRepository.listOutcomes(
      typeof request.symbol === 'string' ? request.symbol.toUpperCase() : undefined
    );
  }

  async outcomeEvaluateDue(): Promise<ResearchOutcome[]> {
    return this.outcomeService.evaluateDue(undefined, this.fetchOutcomeHistory);
  }

  async importParse(input: unknown): Promise<PortfolioImportDraft> {
    const request = requireObject(input);
    const source = requireString(request.source, 'source');
    const text = requireString(request.text, 'text');
    let rows: PortfolioImportRow[];
    if (source === 'csv') {
      rows = parseCsv(text);
    } else if (source === 'paste') {
      rows = parsePaste(text);
    } else {
      throw createCodeError('IMPORT_SOURCE_INVALID', 'Unsupported import source.');
    }
    return createDraft(source as ImportSource, rows);
  }

  async importConfirm(input: unknown): Promise<ManualPortfolio> {
    const request = requireObject(input);
    const draft = requireObject(request.draft) as unknown as PortfolioImportDraft;
    const name = requireString(request.name, 'name');
    const rows = Array.isArray(draft.rows) ? draft.rows : [];
    if (rows.length === 0) {
      throw createCodeError('IMPORT_EMPTY', 'Nothing to import — the draft has no rows.');
    }
    const unterminated = rows.find((row) => row.unterminatedQuoteLine !== undefined);
    if (unterminated) {
      throw createCodeError(
        'IMPORT_UNTERMINATED_QUOTE',
        `The record starting at line ${unterminated.unterminatedQuoteLine} has an unclosed quote. Fix the file and import it again.`
      );
    }
    const holdings: Holding[] = rows
      .filter((row) => row.symbol && row.issues.length === 0)
      .map((row) => ({
        symbol: row.symbol.toUpperCase(),
        name: row.name ?? '',
        currency: row.currency,
        quantity: row.quantity,
        costPrice: row.costPrice,
      }));
    if (holdings.length === 0) {
      throw createCodeError('IMPORT_EMPTY', 'No valid holdings. Fix the highlighted rows and import again.');
    }
    return this.importRepository.create({ name, holdings });
  }

  async listManualPortfolios(): Promise<ManualPortfolio[]> {
    return this.importRepository.list();
  }

  private async latestThesisFor(symbol: string): Promise<InvestmentThesis | undefined> {
    try {
      const theses = await this.thesisRepository.getBySymbol(symbol);
      return theses[0];
    } catch {
      return undefined;
    }
  }

  /** Persist a diff when a symbol gets a NEW report over an older one (spec §17–19). */
  private async saveDiffForReport(report: ResearchReport): Promise<void> {
    try {
      await this.researchGetDiff({ symbol: report.symbol });
    } catch {
      // Diff persistence is best-effort; the UI can build on demand.
    }
  }

  /** Historical daily bars for outcome evaluation (spec §32). */
  private fetchOutcomeHistory: HistoryFetcher = async (symbol) => {
    const capability = this.registry.get('market.kline');
    if (!capability) return null;
    const outcome = await this.executor.run(
      capability,
      { symbol, period: '1d', limit: 200 },
      { timeoutMs: 20_000 }
    );
    if (outcome.record.status !== 'success' || !outcome.result) return null;
    return (outcome.result.data as Kline[] | undefined) ?? null;
  };

  // -------------------------------------------------------------------------
  // V5 Phase 2: pulse / performance / automation / export (spec §21–55)
  // -------------------------------------------------------------------------

  async pulseSnapshot(input: unknown): Promise<MarketPulseSnapshot> {
    const request = isRecord(input) ? input : {};
    const watchlistRaw = Array.isArray(request.watchlist) ? request.watchlist : undefined;
    const watchlist: WatchlistQuote[] = Array.isArray(watchlistRaw)
      ? (watchlistRaw as unknown as WatchlistQuote[])
      : [];
    const portfolioSummary = isRecord(request.portfolioSummary)
      ? (request.portfolioSummary as unknown as PortfolioSnapshot)
      : undefined;
    return this.pulseService.snapshot({
      watchlist,
      portfolioSummary,
      market: 'CN',
    });
  }

  async performanceSkillPerformance(input: unknown): Promise<SkillPerformance[]> {
    const request = isRecord(input) ? input : {};
    const horizon = request.horizon;
    if (horizon !== '1w' && horizon !== '1m' && horizon !== '3m') {
      throw createCodeError('PERFORMANCE_HORIZON_INVALID', 'Horizon must be 1w, 1m, or 3m.');
    }
    return this.performanceService.skillPerformance(horizon);
  }

  async performanceStrategyPerformance(input: unknown): Promise<StrategyPerformance[]> {
    const request = isRecord(input) ? input : {};
    const horizon = request.horizon;
    if (horizon !== '1w' && horizon !== '1m' && horizon !== '3m') {
      throw createCodeError('PERFORMANCE_HORIZON_INVALID', 'Horizon must be 1w, 1m, or 3m.');
    }
    return this.performanceService.strategyPerformance(horizon);
  }

  async performanceSkillCalibration(input: unknown): Promise<SkillCalibration[]> {
    const request = isRecord(input) ? input : {};
    const horizon = request.horizon;
    if (horizon !== '1w' && horizon !== '1m' && horizon !== '3m') {
      throw createCodeError('PERFORMANCE_HORIZON_INVALID', 'Horizon must be 1w, 1m, or 3m.');
    }
    const opinions = await this.outcomeRepository.listOpinions();
    const outcomes = await this.outcomeRepository.listOutcomes();
    return computeSkillCalibrations(opinions, outcomes, horizon);
  }

  async performanceStrategyCalibration(input: unknown): Promise<StrategyCalibration[]> {
    const request = isRecord(input) ? input : {};
    const horizon = request.horizon;
    if (horizon !== '1w' && horizon !== '1m' && horizon !== '3m') {
      throw createCodeError('PERFORMANCE_HORIZON_INVALID', 'Horizon must be 1w, 1m, or 3m.');
    }
    const opinions = await this.outcomeRepository.listOpinions();
    const outcomes = await this.outcomeRepository.listOutcomes();
    return computeStrategyCalibrations(opinions, outcomes, horizon);
  }

  async automationListRules(): Promise<AutomationRule[]> {
    return this.automationRules.list();
  }

  async automationSaveRule(input: unknown): Promise<AutomationRule> {
    const request = requireObject(input);
    const rule = request.rule as unknown as AutomationRule;
    if (!rule || typeof rule.type !== 'string') {
      throw createCodeError('AUTOMATION_RULE_INVALID', 'A valid automation rule is required.');
    }
    return this.automationRules.save(rule);
  }

  async automationRemoveRule(input: unknown): Promise<void> {
    const request = requireObject(input);
    await this.automationRules.remove(requireString(request.ruleId, 'ruleId'));
  }

  async automationRunRule(input: unknown): Promise<AutomationRun> {
    const request = requireObject(input);
    const ruleId = requireString(request.ruleId, 'ruleId');
    const rule = (await this.automationRules.list()).find((r) => r.id === ruleId);
    if (!rule) throw createCodeError('AUTOMATION_RULE_NOT_FOUND', 'Unknown automation rule.');
    const run = await this.executeAutomation(rule);
    await this.automationRuns.record(run);
    return run;
  }

  async automationListRuns(): Promise<AutomationRun[]> {
    return this.automationRuns.list();
  }

  async automationBuildBrief(): Promise<DailyBrief> {
    const [runs, alerts, diffs] = await Promise.all([
      this.automationRuns.list(),
      this.alertEventLog.list(),
      this.diffRepository.list(),
    ]);
    let portfolio: BriefPortfolioSummary[] = [];
    try {
      const snapshot = await this.marketData.getPortfolio();
      const holdings = snapshot.holdings ?? [];
      const total = snapshot.totalAssets;
      portfolio = holdings
        .filter((holding) => typeof holding.marketValue === 'number' && typeof total === 'number')
        .map((holding) => ({
          label: `${holding.symbol} · ${(((holding.marketValue ?? 0) / (total ?? 1)) * 100).toFixed(1)}% of portfolio`,
          symbol: holding.symbol,
        }));
    } catch {
      // No portfolio — brief renders without the portfolio section.
    }
    return buildBrief({ runs, alerts, diffs, portfolio, movers: [] }, Date.now());
  }

  async exportMarkdown(input: unknown): Promise<string> {
    const request = requireObject(input);
    const report = await this.researchService.getReport(requireString(request.reportId, 'reportId'));
    if (!report) throw createCodeError('REPORT_NOT_FOUND', 'Unknown research report.');
    const checks = await this.researchService.assertFinal(report);
    return reportToMarkdown(redactForShare(report), { checks });
  }

  async exportShareCard(input: unknown): Promise<ShareCard> {
    const request = requireObject(input);
    const report = await this.researchService.getReport(requireString(request.reportId, 'reportId'));
    if (!report) throw createCodeError('REPORT_NOT_FOUND', 'Unknown research report.');
    await this.researchService.assertFinal(report);
    return reportToShareCard(redactForShare(report));
  }

  private async seedAutomationRules(): Promise<void> {
    try {
      const existing = await this.automationRules.list();
      if (existing.length > 0) return;
      const now = Date.now();
      const defaults: AutomationRule[] = [
        {
          id: 'watchlist-daily-review',
          type: 'watchlist-daily-review',
          enabled: true,
          hour: DEFAULT_BRIEF_HOUR,
          days: [...WEEKDAYS],
          symbols: [...DEFAULT_WATCHLIST_SYMBOLS],
          strategyId: 'comprehensive',
          notify: 'material-only',
          createdAt: now,
        },
        {
          id: 'portfolio-daily-brief',
          type: 'portfolio-daily-brief',
          enabled: true,
          hour: DEFAULT_BRIEF_HOUR,
          days: [...WEEKDAYS],
          strategyId: 'comprehensive',
          notify: 'material-only',
          createdAt: now,
        },
        {
          id: 'weekly-thesis-review',
          type: 'weekly-thesis-review',
          enabled: true,
          hour: THESIS_REVIEW_HOUR,
          days: [THESIS_REVIEW_DAY],
          strategyId: 'risk-review',
          notify: 'material-only',
          createdAt: now,
        },
        {
          id: 'pre-earnings-research',
          type: 'pre-earnings-research',
          enabled: true,
          strategyId: 'earnings',
          notify: 'material-only',
          createdAt: now,
        },
        {
          id: 'post-earnings-research',
          type: 'post-earnings-research',
          enabled: true,
          strategyId: 'earnings',
          notify: 'material-only',
          createdAt: now,
        },
      ];
      for (const rule of defaults) {
        await this.automationRules.save(rule);
      }
    } catch {
      // Seeding is best-effort; rules can be created in the UI.
    }
  }

  private startAutomationScheduler(): void {
    this.automationTimer = setInterval(() => {
      void this.scanTracking();
      void this.tickAutomations();
    }, 60_000);
  }

  private async tickAutomations(): Promise<void> {
    try {
      const rules = await this.automationRules.list();
      const now = Date.now();
      const todayKey = new Date(now).toDateString();
      for (const rule of runDue(rules, now)) {
        if (this.lastAutomationRunByRule.get(rule.id) === todayKey) continue;
        try {
          const run = await this.executeAutomation(rule);
          await this.automationRuns.record(run);
          this.lastAutomationRunByRule.set(rule.id, todayKey);
        } catch {
          // A failing rule never blocks the other rules.
        }
      }
    } catch {
      // Scheduler tick is best-effort.
    }
  }

  private async executeAutomation(rule: AutomationRule): Promise<AutomationRun> {
    return runAutomation(rule, {
      registry: this.registry,
      diffRepo: this.diffRepository,
      locale: await this.effectiveRunLocale(),
      researchStart: async (symbol, strategyId) => this.researchService.start(symbol, strategyId, await this.effectiveRunLocale()),
      notify: (event) => void this.dispatchNotification(event),
      portfolioSnapshot: async () => {
        try {
          const snapshot = await this.marketData.getPortfolio();
          return {
            symbols: (snapshot.holdings ?? []).map((holding) => holding.symbol),
            fetchedAt: snapshot.fetchedAt,
          };
        } catch {
          return null;
        }
      },
      thesisSymbols: async () => {
        try {
          const summaries = await this.thesisRepository.list();
          return summaries.map((thesis) => thesis.symbol);
        } catch {
          return [];
        }
      },
    });
  }

  /** Unified V5 notification dispatcher (spec §56–57): OS + in-app push. */
  private dispatchNotification(event: NotificationEvent): void {
    try {
      if (Notification.isSupported()) {
        new Notification({ title: event.title, body: event.message }).show();
      }
    } catch {
      // OS notification best-effort.
    }
    if (this.window && !this.window.isDestroyed()) {
      this.window.webContents.send('notification:event', event);
    }
  }

  // -------------------------------------------------------------------------
  // Onboarding persistence (spec §27–30, §42) — main-side so the flag
  // survives restarts regardless of web-storage behavior in packaged builds.
  // -------------------------------------------------------------------------

  async getOnboardingCompleted(): Promise<boolean> {
    const store = new JsonFileStore(app.getPath('userData'));
    const file = await store.read<{ completed?: boolean }>('onboarding.json', {});
    return file.completed === true;
  }

  async setOnboardingCompleted(input: unknown): Promise<void> {
    const request = requireObject(input);
    const completed = request.completed === true;
    const store = new JsonFileStore(app.getPath('userData'));
    await store.write('onboarding.json', { completed });
  }

  // -------------------------------------------------------------------------
  // App preferences (V8 spec §14–16): main-owned so the effective locale is
  // known by OS notifications, dialogs, and the agent runtime — not just the
  // renderer. Stored alongside onboarding in userData (JsonFileStore).
  // -------------------------------------------------------------------------

  async getAppPreferences(): Promise<AppPreferencesSnapshot> {
    return this.appPreferences.get();
  }

  async updateAppPreferences(input: unknown): Promise<AppPreferencesSnapshot> {
    const request = requireObject(input);
    if (!isLocalePreference(request.locale)) {
      throw createCodeError('INVALID_ARGUMENT', 'Invalid locale preference.');
    }
    return this.appPreferences.update(request.locale);
  }

  private async pushConnections(): Promise<void> {
    try {
      const entries = await this.listConnections();
      if (this.window && !this.window.isDestroyed()) {
        this.window.webContents.send('connections:changed', entries);
      }
    } catch {
      // Push is best-effort; the UI can re-list on demand.
    }
  }

  private listFinancialProviders(): FinancialProviderSummary[] {
    return this.providerRouter.list().map((provider) => {
      const coverage = this.providerRouter.coverage().find((c) => c.providerId === provider.id);
      return {
        id: provider.id,
        status: provider.kind,
        coverage: {
          capabilities: coverage?.capabilities ?? [],
          markets: (coverage?.markets ?? []).map((m) => m.id),
        },
      };
    });
  }

  // -------------------------------------------------------------------------
  // Skills
  // -------------------------------------------------------------------------

  async listSkills() {
    const metadataById = new Map(this.skillHub.listSkillMetadata().map((m) => [m.id, m]));
    return this.skillHub.listSkills().map((skill) => {
      const meta = metadataById.get(skill.id);
      return {
        id: skill.id,
        name: skill.name,
        keywords: skill.trigger.keywords,
        enabled: skill.metadata.enabled,
        description: meta?.description ?? '',
        riskLevel: meta?.riskLevel,
        tier: meta?.tier,
        version: meta?.version,
        author: meta?.author,
      };
    });
  }

  async setSkillEnabled(input: unknown): Promise<void> {
    const request = requireObject(input);
    await this.skillHub.setEnabled(
      requireString(request.skillId, 'skillId'),
      request.enabled === true
    );
  }

  async listSkillResources(skillId: unknown) {
    return this.skillHub.listSkillResources(requireString(skillId, 'skillId'));
  }

  async readSkillResource(skillId: unknown, relativePath: unknown) {
    return this.skillHub.readSkillResource(
      requireString(skillId, 'skillId'),
      requireString(relativePath, 'relativePath')
    );
  }

  // -------------------------------------------------------------------------

  /** Runtime env for each Pi spawn: Trail-owned provider overrides + skills dir. */
  private async buildRuntimeEnv(): Promise<NodeJS.ProcessEnv> {
    const overrides: Array<Record<string, unknown>> = [];
    const baseUrlEnv = process.env.ANTHROPIC_BASE_URL;
    if (baseUrlEnv) {
      overrides.push({ provider: 'anthropic', baseUrl: baseUrlEnv });
    }
    for (const provider of await this.credentials.listCustomProviders()) {
      // Pi rejects model definitions without an API key during extension loading.
      if (!provider.apiKey || provider.enabled === false || (provider.api && !isModelApi(provider.api))
        || !Array.isArray(provider.models) || !provider.models.length) continue;
      // An unusable legacy entry must not prevent other providers from starting.
      const models = provider.models.filter(model => model && (!model.api || isModelApi(model.api)));
      if (!models.length) continue;
      overrides.push({
        provider: provider.name, baseUrl: provider.baseUrl, apiKey: provider.apiKey,
        headers: provider.headers, api: provider.api ?? 'openai-completions',
        models: models.map(model => ({ ...model, ...modelTransport(provider, model) })),
      });
    }
    for (const info of await this.listCredentials()) {
      if (info.custom) continue;
      const apiKey = await this.credentials.getCredential(info.provider);
      if (!apiKey) continue;
      overrides.push({ provider: info.provider, apiKey });
    }
    const env: NodeJS.ProcessEnv = {
      // The local memory service is called by Electron main, not Pi or its tools.
      TRAIL_MEM0_API_KEY: undefined,
      FINAGENT_SKILLS_DIR: getSkillsDir(),
      FINAGENT_SKILLS_STATE_FILE: this.skillStateFile,
      FINAGENT_PROVIDER_OVERRIDES: overrides.length > 0 ? JSON.stringify(overrides) : '',
      // V7: the Finagent extension enforces tool-output privacy from this flag
      // (spec §60) — always set so the level is unambiguous.
      FINAGENT_PRIVACY_LEVEL: this.evaluationSettings.privacyLevel,
    };
    // The Windows beta ships a pinned Pi CLI. Only its child runs Electron as Node.
    if (app.isPackaged && process.env.FINAGENT_PI_COMMAND === process.execPath) {
      env.ELECTRON_RUN_AS_NODE = '1';
    }
    // V7: LangSmith tracing env (spec §13). Config comes from safeStorage-backed
    // settings; the extension reads these at Pi process start, so toggling
    // tracing restarts the runtime (see setEvaluationSettings). Trace metadata
    // is app-level only — run-level data flows through TraceCorrelationService.
    if (this.evaluationSettings.tracingEnabled) {
      const key = await this.credentials.getCredential('langsmith');
      if (key) {
        env.TRACE_TO_LANGSMITH = 'true';
        env.LANGSMITH_PI_API_KEY = key;
        env.LANGSMITH_PI_PROJECT = this.evaluationSettings.langsmithProject;
        if (this.evaluationSettings.langsmithEndpoint) {
          env.LANGSMITH_PI_ENDPOINT = this.evaluationSettings.langsmithEndpoint;
        }
        env.LANGSMITH_PI_METADATA = JSON.stringify({
          app: 'trail',
          environment: 'production',
          privacyLevel: this.evaluationSettings.privacyLevel,
        });
      }
    }
    return env;
  }

  async dispose() {
    if (this.automationTimer) clearInterval(this.automationTimer);
    this.announcements.dispose();
    this.decisionModels.dispose();
    this.filings.dispose();
    this.tushare.dispose();
    this.alertEngine.stop();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.unsubscribeEval?.();
    this.unsubscribeEval = null;
    this.streamUnsubscribe?.();
    this.streamUnsubscribe = null;
    this.window = null;
    await this.kernel.dispose();
  }
}

function getLongBridgeStatusAction(status: string) {
  switch (status) {
    case 'not_installed':
      return 'Install the LongBridge CLI (longbridge --help) and authenticate with longbridge auth login.';
    case 'not_authed':
      return 'Run longbridge auth login to authenticate the LongBridge CLI.';
    case 'rate_limited':
      return 'LongBridge is rate-limited; market data requests are paused. Try again later.';
    default:
      return undefined;
  }
}

export function toIpcError(error: unknown): IpcFailure['error'] {
  if (isCodeError(error)) {
    return {
      code: error.code,
      message: redactSecrets(error.message),
      action: typeof error.action === 'string' ? redactSecrets(error.action) : undefined,
    };
  }
  if (error instanceof Error) {
    return {
      code: 'INTERNAL_ERROR',
      message: redactSecrets(error.message),
    };
  }
  return {
    code: 'INTERNAL_ERROR',
    message: redactSecrets(String(error)),
  };
}

/**
 * Main-process error ring buffer (spec §43). IPC failures and service errors
 * are pushed here already redacted; the diagnostics collector ships the last
 * 20 entries. Renderer-side errors stay renderer-side.
 */
export const mainErrorLog = new ErrorLog();

export async function toIpcResult<T>(operation: () => Promise<T> | T): Promise<IpcResult<T>> {
  try {
    const data = await operation();
    return { ok: true, data };
  } catch (error) {
    const ipcError = toIpcError(error);
    mainErrorLog.push({
      at: Date.now(),
      source: 'main',
      message: ipcError.message,
      stack: error instanceof Error ? (error.stack ?? null) : null,
    });
    return { ok: false, error: ipcError };
  }
}

function connectionKey(connection: ProviderDraft, id: string): string {
  const { name, baseUrl, api, apiKey, headers = {} } = connection;
  return createHash('sha256').update(JSON.stringify([name, id, api, baseUrl, apiKey, headers])).digest('hex');
}

function readAgentProvider() {
  const value = process.env.FINAGENT_AGENT_PROVIDER;
  return value === 'local' ? 'local' : 'pi-runtime';
}

/** Real CLI exec for the Longbridge providers (main process only). */
const executeLongBridgeCli: LongbridgeExec = (args, options) =>
  executeLongBridge(args, { timeout: options?.timeout });

/** Spawn the Longbridge CLI; stdout chunks stream to the login flow. */
const spawnLongbridge: SpawnFn = (args, onOutput, onError) => {
  const child = spawn('longbridge', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk: Buffer) => onOutput(chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => onOutput(chunk.toString()));
  child.on('error', onError);
  child.on('close', (code) => {
    if (code !== 0) onError(new Error('Longbridge login exited before authorization completed.'));
  });
  return { kill: () => child.kill() };
};

function readRequiredLlmEnvKeys() {
  return process.env.FINAGENT_LLM_ENV_KEYS?.split(',')
    .map((key) => key.trim())
    .filter(Boolean) ?? [];
}

function isApiResult<T>(value: unknown): value is ApiResult<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'ok' in value
  );
}

function requireString(value: unknown, field: string) {
  if (typeof value !== 'string' || value.length === 0) {
    throw createCodeError('INVALID_ARGUMENT', `${field} must be a non-empty string.`);
  }
  return value;
}

function requireObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw createCodeError('INVALID_ARGUMENT', 'Expected an object payload.');
  }
  return value as Record<string, unknown>;
}

function createCodeError(code: string, message: string, action?: string) {
  const error = new Error(message) as Error & { code: string; action?: string };
  error.code = code;
  if (action) error.action = action;
  return error;
}

function isCodeError(error: unknown): error is Error & { code: string; action?: string } {
  return error instanceof Error && typeof (error as { code?: unknown }).code === 'string';
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && typeof (error as NodeJS.ErrnoException).code === 'string';
}

// -- V3 prompt builders ------------------------------------------------------
// Pure builders live in ./research-prompts.ts (imported at the top) so the
// security guard-rail contract is unit-testable without the electron shell.

export { isApiResult };
