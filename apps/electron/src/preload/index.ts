import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { OfflineDictationClient } from '@finagent/ui';
import type { ResearchDiffRequest, ResearchRequestV1, ResearchRunCommand, ResearchStartInput } from '@finagent/core';

interface ProviderSettingsInput {
  apiKey?: string;
  enabled?: boolean;
  endpoint?: string;
  region?: string;
  routingRole?: 'primary' | 'fallback';
}

export interface ElectronAPI {
  dictation?: OfflineDictationClient;
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<void>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
  };
  kernel: {
    hydrate: () => Promise<unknown>;
    createSession: (title?: string) => Promise<unknown>;
    renameSession: (sessionId: string, title: string) => Promise<unknown>;
    deleteSession: (sessionId: string) => Promise<unknown>;
    getMessages: (sessionId: string) => Promise<unknown>;
    listRuns: (sessionId: string) => Promise<unknown>;
    startRun: (input: {
      sessionId: string;
      content: string;
      workspaceContext?: unknown;
    }) => Promise<unknown>;
    cancelRun: (input: { sessionId: string; runId: string }) => Promise<unknown>;
    streamReplay: (input: { runId: string; lastSequence: number }) => Promise<unknown>;
    onAgentEvent: (callback: (event: unknown) => void) => () => void;
    onStreamEvent: (callback: (payload: { sessionId: string; event: unknown }) => void) => () => void;
  };
  agent: {
    getTools: () => Promise<unknown>;
  };
  memory: {
    status: () => Promise<unknown>;
    list: (symbol: string) => Promise<unknown>;
    remember: (symbol: string, text: string) => Promise<unknown>;
    forget: (symbol: string, id: string) => Promise<unknown>;
  };
  tushare: {
    status: () => Promise<unknown>;
    setEnabled: (enabled: boolean) => Promise<unknown>;
    setToken: (token: string | null) => Promise<unknown>;
    testAndEnable: () => Promise<unknown>;
    test: () => Promise<unknown>;
    stocks: (refresh: boolean) => Promise<unknown>;
    financials: (symbol: string, kind: 'IS' | 'BS' | 'CF') => Promise<unknown>;
    reference: (symbol: string) => Promise<unknown>;
    moneyflow: (symbol: string) => Promise<unknown>;
  };
  market: {
    getQuote: (symbol: string) => Promise<unknown>;
    getKline: (request: { symbol: string; period?: string; limit?: number }) => Promise<unknown>;
    holdings: (input: import('@finagent/core').HoldingCommand) => Promise<unknown>;
    getPortfolio: () => Promise<unknown>;
    getStaticInfo: (symbol: string) => Promise<unknown>;
    getCalcIndex: (symbol: string) => Promise<unknown>;
    getMarketStatus: () => Promise<unknown>;
    getNews: (symbol: string) => Promise<unknown>;
  };
  longbridge: {
    getStatus: () => Promise<unknown>;
  };
  alerts: {
    loadRules: () => Promise<unknown>;
    saveRules: (rules: unknown) => Promise<unknown>;
    listEvents: () => Promise<unknown>;
    onTriggered: (callback: (event: unknown) => void) => () => void;
  };
  capabilities: {
    list: () => Promise<unknown>;
  };
  announcements?: {
    command: (input: import('@finagent/core').AnnouncementCommand) => Promise<unknown>;
  };
  filings?: {
    decisions: (input: import('@finagent/core').DecisionCommand) => Promise<unknown>;
    disclosures: (symbol: string) => Promise<unknown>;
    study: (input: import('@finagent/core').StudyRequest) => Promise<unknown>;
    search: (input: import('@finagent/core').DocumentQuery) => Promise<unknown>;
    command: (input: import('@finagent/core').FilingCommand) => Promise<unknown>;
    drop: (files: File[]) => Promise<unknown>;
  };
  research: {
    control: (input: { runId: string; command: ResearchRunCommand }) => Promise<unknown>;
    resume: (input: { runId: string }) => Promise<unknown>;
    restart: (input: { runId: string }) => Promise<unknown>;
    discard: (input: { runId: string }) => Promise<unknown>;
    preview: (input: ResearchRequestV1) => Promise<unknown>;
    start: (input: ResearchStartInput) => Promise<unknown>;
    cancel: (input: { runId: string }) => Promise<unknown>;
    listRuns: () => Promise<unknown>;
    getRun: (input: { runId: string }) => Promise<unknown>;
    listReports: (input: { symbol?: string }) => Promise<unknown>;
    listReportVersions: (input: { symbol?: string }) => Promise<unknown>;
    onProgress: (callback: (summary: unknown) => void) => () => void;
    review: (input: import('@finagent/core').ReviewCommand) => Promise<unknown>;
    onTracking: (callback: (id?: string) => void) => () => void;
    tracking: (input: import('@finagent/core').TrackingCommand) => Promise<unknown>;
    methods: (input: import('@finagent/core').MethodCommand) => Promise<unknown>;
    checkReport: (input: import('@finagent/core').CheckCommand) => Promise<unknown>;
    getReport: (input: { reportId: string }) => Promise<unknown>;
    getDiff: (input: ResearchDiffRequest) => Promise<unknown>;
  };
  thesis: {
    list: (symbol?: string) => Promise<unknown>;
    getReport: (symbol: string) => Promise<unknown>;
    saveFromReport: (source: string | { symbol: string; reportId: string }) => Promise<unknown>;
    reEvaluate: (symbol: string) => Promise<unknown>;
    update: (thesis: unknown) => Promise<unknown>;
    listImpacts: (symbol: string) => Promise<unknown>;
    onImpact: (callback: (impact: unknown) => void) => () => void;
  };
  compare: {
    build: (symbols: string[]) => Promise<unknown>;
  };
  portfolioRisk: {
    analyze: () => Promise<unknown>;
  };
  llm: {
    getState: () => Promise<unknown>;
    listModels: () => Promise<unknown>;
    setModel: (input: { provider: string; modelId: string }) => Promise<unknown>;
    listThinkingLevels: () => Promise<unknown>;
    setThinkingLevel: (input: { level: string }) => Promise<unknown>;
    getProviders: () => Promise<unknown>;
    listCredentials: () => Promise<unknown>;
    setCredential: (input: { provider: string; apiKey: string }) => Promise<unknown>;
    removeCredential: (input: { provider: string }) => Promise<unknown>;
    checkProvider: (input: unknown) => Promise<unknown>;
    setProviderEnabled: (input: unknown) => Promise<unknown>;
    setCustomProvider: (input: unknown) => Promise<unknown>;
    removeCustomProvider: (input: { name: string }) => Promise<unknown>;
    testProvider: (input: { provider: string; modelId: string }) => Promise<unknown>;
  };
  skills: {
    list: () => Promise<unknown>;
    setEnabled: (input: { skillId: string; enabled: boolean }) => Promise<unknown>;
    listResources: (skillId: string) => Promise<unknown>;
    readResource: (skillId: string, relativePath: string) => Promise<unknown>;
    readiness: () => Promise<unknown>;
  };
  about: {
    get: () => Promise<unknown>;
  };
  diagnostics: {
    collect: () => Promise<unknown>;
    export: () => Promise<unknown>;
    restartRuntime: () => Promise<unknown>;
  };
  health: {
    check: () => Promise<unknown>;
  };
  openExternal: (url: string) => Promise<unknown>;
  connections: {
    list: () => Promise<unknown>;
    connect: (input: { providerId: string }) => Promise<unknown>;
    cancelConnect: (input: { providerId: string }) => Promise<unknown>;
    disconnect: (input: { providerId: string }) => Promise<unknown>;
    test: (input: { providerId: string }) => Promise<unknown>;
    setConfig: (input: { providerId: string; config: ProviderSettingsInput }) => Promise<unknown>;
    coverage: () => Promise<unknown>;
    onChanged: (callback: (entries: unknown) => void) => () => void;
  };
  onboarding: {
    getCompleted: () => Promise<unknown>;
    setCompleted: (input: { completed: boolean }) => Promise<unknown>;
  };
  appPreferences: {
    get: () => Promise<unknown>;
    update: (input: { locale: unknown }) => Promise<unknown>;
  };
  screening: {
    run: (input: unknown) => Promise<unknown>;
    listRuns: () => Promise<unknown>;
    getRun: (input: { runId: string }) => Promise<unknown>;
  };
  outcome: {
    listOpinions: (input: { symbol?: string }) => Promise<unknown>;
    listOutcomes: (input: { symbol?: string }) => Promise<unknown>;
    evaluateDue: () => Promise<unknown>;
  };
  portfolioImport: {
    parse: (input: { source: string; text: string }) => Promise<unknown>;
    confirm: (input: unknown) => Promise<unknown>;
    listManual: () => Promise<unknown>;
  };
  pulse: {
    snapshot: (input: unknown) => Promise<unknown>;
  };
  performance: {
    skill: (input: { horizon: string }) => Promise<unknown>;
    strategy: (input: { horizon: string }) => Promise<unknown>;
    calibration: (input: { horizon: string }) => Promise<unknown>;
    strategyCalibration: (input: { horizon: string }) => Promise<unknown>;
  };
  automation: {
    listRules: () => Promise<unknown>;
    saveRule: (input: { rule: unknown }) => Promise<unknown>;
    removeRule: (input: { ruleId: string }) => Promise<unknown>;
    runRule: (input: { ruleId: string }) => Promise<unknown>;
    listRuns: () => Promise<unknown>;
    buildBrief: () => Promise<unknown>;
    onNotification: (callback: (event: unknown) => void) => () => void;
  };
  export: {
    markdown: (input: { reportId: string }) => Promise<unknown>;
    shareCard: (input: { reportId: string }) => Promise<unknown>;
  };
  evaluation: {
    getSettings: () => Promise<unknown>;
    setSettings: (input: unknown) => Promise<unknown>;
    setCredential: (input: { apiKey: string }) => Promise<unknown>;
    removeCredential: () => Promise<unknown>;
    testConnection: () => Promise<unknown>;
    setLangfuseCredential: (input: { publicKey: string; secretKey: string }) => Promise<unknown>;
    removeLangfuseCredential: () => Promise<unknown>;
    testLangfuseConnection: () => Promise<unknown>;
    lab: (input: import('@finagent/core').LabInput) => Promise<unknown>;
    rollout: (input: import('@finagent/core').ReleaseInput) => Promise<unknown>;
    tuning: (input: import('@finagent/core').TuneInput) => Promise<unknown>;
    methodTrial: (input: import('@finagent/core').TrialInput) => Promise<unknown>;
    runResearchReplay: () => Promise<unknown>;
    listExperiments: () => Promise<unknown>;
    getExperiment: (input: { id: string }) => Promise<unknown>;
    getCase: (input: { id: string }) => Promise<unknown>;
    listBaselines: () => Promise<unknown>;
    submitFeedback: (input: { caseId: string; verdict: 'good' | 'bad'; note?: string }) => Promise<unknown>;
    listFeedback: () => Promise<unknown>;
    getTraceLink: (input: { runId: string }) => Promise<unknown>;
    status: () => Promise<unknown>;
  };
}

const electronAPI: ElectronAPI = {
  dictation: process.platform === 'win32' ? {
    start: language => ipcRenderer.invoke('dictation:start', language),
    cancel: () => ipcRenderer.invoke('dictation:cancel'),
  } : undefined,
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  },
  kernel: {
    hydrate: () => ipcRenderer.invoke('kernel:hydrate'),
    createSession: (title?: string) => ipcRenderer.invoke('sessions:create', title),
    renameSession: (sessionId: string, title: string) => ipcRenderer.invoke('sessions:rename', sessionId, title),
    deleteSession: (sessionId: string) => ipcRenderer.invoke('sessions:delete', sessionId),
    getMessages: (sessionId: string) => ipcRenderer.invoke('sessions:getMessages', sessionId),
    listRuns: (sessionId: string) => ipcRenderer.invoke('sessions:listRuns', sessionId),
    startRun: (input: {
      sessionId: string;
      content: string;
      workspaceContext?: unknown;
    }) => ipcRenderer.invoke('runs:start', input),
    cancelRun: (input: { sessionId: string; runId: string }) => ipcRenderer.invoke('runs:cancel', input),
    streamReplay: (input: { runId: string; lastSequence: number }) =>
      ipcRenderer.invoke('runs:stream-replay', input),
    onAgentEvent: (callback: (event: unknown) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, agentEvent: unknown) => callback(agentEvent);
      ipcRenderer.on('agent:event', listener);
      return () => {
        ipcRenderer.removeListener('agent:event', listener);
      };
    },
    onStreamEvent: (callback: (payload: { sessionId: string; event: unknown }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: { sessionId: string; event: unknown }) =>
        callback(payload);
      ipcRenderer.on('agent:stream', listener);
      return () => {
        ipcRenderer.removeListener('agent:stream', listener);
      };
    },
  },
  agent: {
    getTools: () => ipcRenderer.invoke('agent:getTools'),
  },
  memory: {
    status: () => ipcRenderer.invoke('memory:status'),
    list: (symbol) => ipcRenderer.invoke('memory:list', symbol),
    remember: (symbol, text) => ipcRenderer.invoke('memory:remember', symbol, text),
    forget: (symbol, id) => ipcRenderer.invoke('memory:forget', symbol, id),
  },
  tushare: {
    status: () => ipcRenderer.invoke('tushare:status'),
    setEnabled: (enabled) => ipcRenderer.invoke('tushare:setEnabled', enabled),
    setToken: (token) => ipcRenderer.invoke('tushare:setToken', token),
    test: () => ipcRenderer.invoke('tushare:test'),
    testAndEnable: () => ipcRenderer.invoke('tushare:testAndEnable'),
    stocks: (refresh) => ipcRenderer.invoke('tushare:stocks', refresh),
    financials: (symbol, kind) => ipcRenderer.invoke('tushare:financials', symbol, kind),
    reference: (symbol) => ipcRenderer.invoke('tushare:reference', symbol),
    moneyflow: (symbol) => ipcRenderer.invoke('tushare:moneyflow', symbol),
  },
  market: {
    getQuote: (symbol: string) => ipcRenderer.invoke('market:getQuote', symbol),
    getKline: (request: { symbol: string; period?: string; limit?: number }) =>
      ipcRenderer.invoke('market:getKline', request),
    holdings: input => ipcRenderer.invoke('market:holdings', input),
    getPortfolio: () => ipcRenderer.invoke('market:getPortfolio'),
    getStaticInfo: (symbol: string) => ipcRenderer.invoke('market:getStaticInfo', symbol),
    getCalcIndex: (symbol: string) => ipcRenderer.invoke('market:getCalcIndex', symbol),
    getMarketStatus: () => ipcRenderer.invoke('market:getMarketStatus'),
    getNews: (symbol: string) => ipcRenderer.invoke('market:getNews', symbol),
  },
  longbridge: {
    getStatus: () => ipcRenderer.invoke('longbridge:getStatus'),
  },
  alerts: {
    loadRules: () => ipcRenderer.invoke('alerts:loadRules'),
    saveRules: (rules: unknown) => ipcRenderer.invoke('alerts:saveRules', rules),
    listEvents: () => ipcRenderer.invoke('alerts:listEvents'),
    onTriggered: (callback: (event: unknown) => void) => {
      const listener = (_event: unknown, payload: unknown) => callback(payload);
      ipcRenderer.on('alerts:triggered', listener);
      return () => {
        ipcRenderer.removeListener('alerts:triggered', listener);
      };
    },
  },
  capabilities: {
    list: () => ipcRenderer.invoke('capabilities:list'),
  },
  announcements: {
    command: input => ipcRenderer.invoke('announcements:command', input),
  },
  filings: {
    decisions: input => ipcRenderer.invoke('filings:decisions', input),
    disclosures: symbol => ipcRenderer.invoke('filings:disclosures', symbol),
    study: input => ipcRenderer.invoke('filings:study', input),
    search: input => ipcRenderer.invoke('filings:search', input),
    command: input => ipcRenderer.invoke('filings:command', input),
    drop: files => ipcRenderer.invoke('filings:drop', files.map(file => webUtils.getPathForFile(file))),
  },
  research: {
    control: input => ipcRenderer.invoke('research:control', input),
    resume: (input: { runId: string }) => ipcRenderer.invoke('research:resume', input),
    restart: (input: { runId: string }) => ipcRenderer.invoke('research:restart', input),
    discard: (input: { runId: string }) => ipcRenderer.invoke('research:discard', input),
    preview: (input) => ipcRenderer.invoke('research:preview', input),
    start: (input) => ipcRenderer.invoke('research:start', input),
    cancel: (input: { runId: string }) => ipcRenderer.invoke('research:cancel', input),
    listRuns: () => ipcRenderer.invoke('research:listRuns'),
    getRun: (input: { runId: string }) => ipcRenderer.invoke('research:getRun', input),
    listReports: (input: { symbol?: string }) => ipcRenderer.invoke('research:listReports', input),
    listReportVersions: (input: { symbol?: string }) => ipcRenderer.invoke('research:listReportVersions', input),
    onProgress: (callback) => {
      const listener = (_event: unknown, summary: unknown) => callback(summary);
      ipcRenderer.on('research:progress', listener);
      return () => { ipcRenderer.removeListener('research:progress', listener); };
    },
    review: (input: import('@finagent/core').ReviewCommand) => ipcRenderer.invoke('research:review', input),
    onTracking: callback => {
      const listener = (_event: unknown, id?: string) => callback(id);
      ipcRenderer.on('research:tracking-changed', listener);
      return () => { ipcRenderer.removeListener('research:tracking-changed', listener); };
    },
    tracking: (input: import('@finagent/core').TrackingCommand) => ipcRenderer.invoke('research:tracking', input),
    methods: (input: import('@finagent/core').MethodCommand) => ipcRenderer.invoke('research:methods', input),
    checkReport: (input: import('@finagent/core').CheckCommand) => ipcRenderer.invoke('research:checkReport', input),
    getReport: (input: { reportId: string }) => ipcRenderer.invoke('research:getReport', input),
    getDiff: (input: ResearchDiffRequest) => ipcRenderer.invoke('research:getDiff', input),
  },
  thesis: {
    list: (symbol?: string) => ipcRenderer.invoke('thesis:list', symbol),
    getReport: (symbol: string) => ipcRenderer.invoke('thesis:getReport', symbol),
    saveFromReport: (source) => ipcRenderer.invoke('thesis:saveFromReport', source),
    reEvaluate: (symbol: string) => ipcRenderer.invoke('thesis:reEvaluate', symbol),
    update: (thesis: unknown) => ipcRenderer.invoke('thesis:update', thesis),
    listImpacts: (symbol: string) => ipcRenderer.invoke('thesis:listImpacts', symbol),
    onImpact: (callback: (impact: unknown) => void) => {
      const listener = (_event: unknown, payload: unknown) => callback(payload);
      ipcRenderer.on('thesis:impact', listener);
      return () => {
        ipcRenderer.removeListener('thesis:impact', listener);
      };
    },
  },
  compare: {
    build: (symbols: string[]) => ipcRenderer.invoke('compare:build', { symbols }),
  },
  portfolioRisk: {
    analyze: () => ipcRenderer.invoke('portfolioRisk:analyze'),
  },
  llm: {
    getState: () => ipcRenderer.invoke('llm:getState'),
    listModels: () => ipcRenderer.invoke('llm:listModels'),
    setModel: (input: { provider: string; modelId: string }) => ipcRenderer.invoke('llm:setModel', input),
    listThinkingLevels: () => ipcRenderer.invoke('llm:listThinkingLevels'),
    setThinkingLevel: (input: { level: string }) => ipcRenderer.invoke('llm:setThinkingLevel', input),
    getProviders: () => ipcRenderer.invoke('llm:getProviders'),
    listCredentials: () => ipcRenderer.invoke('llm:listCredentials'),
    setCredential: (input: { provider: string; apiKey: string }) => ipcRenderer.invoke('llm:setCredential', input),
    removeCredential: (input: { provider: string }) => ipcRenderer.invoke('llm:removeCredential', input),
    checkProvider: (input: unknown) => ipcRenderer.invoke('llm:checkProvider', input),
    setProviderEnabled: (input: unknown) => ipcRenderer.invoke('llm:setProviderEnabled', input),
    setCustomProvider: (input: unknown) => ipcRenderer.invoke('llm:setCustomProvider', input),
    removeCustomProvider: (input: { name: string }) => ipcRenderer.invoke('llm:removeCustomProvider', input),
    testProvider: (input: { provider: string; modelId: string }) => ipcRenderer.invoke('llm:testProvider', input),
  },
  skills: {
    list: () => ipcRenderer.invoke('skills:list'),
    setEnabled: (input: { skillId: string; enabled: boolean }) => ipcRenderer.invoke('skills:setEnabled', input),
    listResources: (skillId: string) => ipcRenderer.invoke('skills:listResources', skillId),
    readResource: (skillId: string, relativePath: string) =>
      ipcRenderer.invoke('skills:readResource', skillId, relativePath),
    readiness: () => ipcRenderer.invoke('skills:readiness'),
  },
  about: {
    get: () => ipcRenderer.invoke('app:about'),
  },
  diagnostics: {
    collect: () => ipcRenderer.invoke('diagnostics:collect'),
    export: () => ipcRenderer.invoke('diagnostics:export'),
    restartRuntime: () => ipcRenderer.invoke('runtime:restart'),
  },
  health: {
    check: () => ipcRenderer.invoke('health:check'),
  },
  openExternal: (url: string) => ipcRenderer.invoke('openExternal', url),
  connections: {
    list: () => ipcRenderer.invoke('connections:list'),
    connect: (input: { providerId: string }) => ipcRenderer.invoke('connections:connect', input),
    cancelConnect: (input: { providerId: string }) => ipcRenderer.invoke('connections:cancelConnect', input),
    disconnect: (input: { providerId: string }) => ipcRenderer.invoke('connections:disconnect', input),
    test: (input: { providerId: string }) => ipcRenderer.invoke('connections:test', input),
    setConfig: (input: { providerId: string; config: ProviderSettingsInput }) =>
      ipcRenderer.invoke('connections:setConfig', input),
    coverage: () => ipcRenderer.invoke('connections:coverage'),
    onChanged: (callback: (entries: unknown) => void) => {
      const listener = (_event: unknown, entries: unknown) => callback(entries);
      ipcRenderer.on('connections:changed', listener);
      return () => {
        ipcRenderer.removeListener('connections:changed', listener);
      };
    },
  },
  onboarding: {
    getCompleted: () => ipcRenderer.invoke('onboarding:getCompleted'),
    setCompleted: (input: { completed: boolean }) => ipcRenderer.invoke('onboarding:setCompleted', input),
  },
  appPreferences: {
    get: () => ipcRenderer.invoke('appPreferences:get'),
    update: (input: { locale: unknown }) => ipcRenderer.invoke('appPreferences:update', input),
  },
  screening: {
    run: (input: unknown) => ipcRenderer.invoke('screening:run', input),
    listRuns: () => ipcRenderer.invoke('screening:listRuns'),
    getRun: (input: { runId: string }) => ipcRenderer.invoke('screening:getRun', input),
  },
  outcome: {
    listOpinions: (input: { symbol?: string }) => ipcRenderer.invoke('outcome:listOpinions', input),
    listOutcomes: (input: { symbol?: string }) => ipcRenderer.invoke('outcome:listOutcomes', input),
    evaluateDue: () => ipcRenderer.invoke('outcome:evaluateDue'),
  },
  portfolioImport: {
    parse: (input: { source: string; text: string }) => ipcRenderer.invoke('import:parse', input),
    confirm: (input: unknown) => ipcRenderer.invoke('import:confirm', input),
    listManual: () => ipcRenderer.invoke('portfolio:listManual'),
  },
  pulse: {
    snapshot: (input: unknown) => ipcRenderer.invoke('pulse:snapshot', input),
  },
  performance: {
    skill: (input: { horizon: string }) => ipcRenderer.invoke('performance:skill', input),
    strategy: (input: { horizon: string }) => ipcRenderer.invoke('performance:strategy', input),
    calibration: (input: { horizon: string }) => ipcRenderer.invoke('performance:calibration', input),
    strategyCalibration: (input: { horizon: string }) =>
      ipcRenderer.invoke('performance:strategyCalibration', input),
  },
  automation: {
    listRules: () => ipcRenderer.invoke('automation:listRules'),
    saveRule: (input: { rule: unknown }) => ipcRenderer.invoke('automation:saveRule', input),
    removeRule: (input: { ruleId: string }) => ipcRenderer.invoke('automation:removeRule', input),
    runRule: (input: { ruleId: string }) => ipcRenderer.invoke('automation:runRule', input),
    listRuns: () => ipcRenderer.invoke('automation:listRuns'),
    buildBrief: () => ipcRenderer.invoke('automation:buildBrief'),
    onNotification: (callback: (event: unknown) => void) => {
      const listener = (_event: unknown, event: unknown) => callback(event);
      ipcRenderer.on('notification:event', listener);
      return () => {
        ipcRenderer.removeListener('notification:event', listener);
      };
    },
  },
  export: {
    markdown: (input: { reportId: string }) => ipcRenderer.invoke('export:markdown', input),
    shareCard: (input: { reportId: string }) => ipcRenderer.invoke('export:shareCard', input),
  },
  evaluation: {
    getSettings: () => ipcRenderer.invoke('evaluation:getSettings'),
    setSettings: (input) => ipcRenderer.invoke('evaluation:setSettings', input),
    setCredential: (input) => ipcRenderer.invoke('evaluation:setCredential', input),
    removeCredential: () => ipcRenderer.invoke('evaluation:removeCredential'),
    testConnection: () => ipcRenderer.invoke('evaluation:testConnection'),
    setLangfuseCredential: (input) => ipcRenderer.invoke('evaluation:setLangfuseCredential', input),
    removeLangfuseCredential: () => ipcRenderer.invoke('evaluation:removeLangfuseCredential'),
    testLangfuseConnection: () => ipcRenderer.invoke('evaluation:testLangfuseConnection'),
    lab: (input: import('@finagent/core').LabInput) => ipcRenderer.invoke('evaluation:lab', input),
    rollout: (input: import('@finagent/core').ReleaseInput) => ipcRenderer.invoke('evaluation:rollout', input),
    tuning: (input: import('@finagent/core').TuneInput) => ipcRenderer.invoke('evaluation:tuning', input),
    methodTrial: (input: import('@finagent/core').TrialInput) => ipcRenderer.invoke('evaluation:methodTrial', input),
    runResearchReplay: () => ipcRenderer.invoke('evaluation:runResearchReplay'),
    listExperiments: () => ipcRenderer.invoke('evaluation:listExperiments'),
    getExperiment: (input) => ipcRenderer.invoke('evaluation:getExperiment', input),
    getCase: (input) => ipcRenderer.invoke('evaluation:getCase', input),
    listBaselines: () => ipcRenderer.invoke('evaluation:listBaselines'),
    submitFeedback: (input) => ipcRenderer.invoke('evaluation:submitFeedback', input),
    listFeedback: () => ipcRenderer.invoke('evaluation:listFeedback'),
    getTraceLink: (input) => ipcRenderer.invoke('evaluation:getTraceLink', input),
    status: () => ipcRenderer.invoke('evaluation:status'),
  },
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
