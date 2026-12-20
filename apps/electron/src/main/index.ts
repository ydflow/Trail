import { app, BrowserWindow, dialog, ipcMain, shell, powerMonitor, screen, systemPreferences } from 'electron';
import { holdingsBook, pickHoldings } from './holdings.ts';
import { dictateOnce } from './offlineDictation.ts';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { AgentKernelHost, toIpcResult } from './kernelHost.ts';
import { registerAboutIpc } from './about.ts';
import { writeSupportBundle } from '@finagent/shared/diagnostics';
import { loadFinagentEnv } from './loadEnv.ts';
import { getRuntimeRoot } from '@finagent/shared/resources';
let mainWindow: BrowserWindow | null = null;
const __dirname = dirname(fileURLToPath(import.meta.url));
const appRoot = join(__dirname, '../..');
if (app.isPackaged) {
  process.env.FINAGENT_PACKAGED = '1';
}
const runtimeRoot = getRuntimeRoot();

if (process.env.FINAGENT_USER_DATA_DIR) {
  app.setPath('userData', process.env.FINAGENT_USER_DATA_DIR);
}

loadFinagentEnv({
  roots: [runtimeRoot, appRoot],
  workspace: app.commandLine.hasSwitch('trail-workspace'),
  workspaceHasPi: Boolean(process.env.FINAGENT_PI_COMMAND),
});
// Only one main process may reconcile/write checkpoints in a userData profile.
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => {
  if (process.env.FINAGENT_E2E_HIDDEN === '1') return;
  void app.whenReady().then(() => {
    if (!mainWindow || mainWindow.isDestroyed()) createWindow();
    if (mainWindow?.isMinimized()) mainWindow.restore();
    // focus() alone does not reveal a window hidden by an earlier launch.
    mainWindow?.show();
    mainWindow?.focus();
  });
});
const agentKernelHost = new AgentKernelHost();
registerAboutIpc();
const isDev = !app.isPackaged;
const devRenderer = isDev && process.env.FINAGENT_FORCE_PROD_LOAD !== '1';
const rendererFile = join(__dirname, '../../dist/renderer/index.html');
let dictation: AbortController | undefined;
const cancelDictation = () => dictation?.abort();

function createWindow() {
  // Test-harness window policy (see docs/release-gates.md §Test tiers):
  //   - default (real user): window is visible
  //   - FINAGENT_E2E_HIDDEN=1 (all e2e harnesses): window never appears on
  //     screen — CDP/renderer keep working, nothing flashes on the desktop
  //   - FINAGENT_E2E_VISIBLE=1 (manual debugging): force visible
  const windowVisible =
    process.env.FINAGENT_E2E_VISIBLE === '1' || process.env.FINAGENT_E2E_HIDDEN !== '1';
  const showcase = app.commandLine.hasSwitch('trail-showcase');
  const hash = showcase ? 'showcase' : app.commandLine.hasSwitch('trail-workspace') ? 'workspace' : '';
  const area = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = new BrowserWindow({
    width: showcase ? Math.min(1536, area.width - 32) : 1200,
    height: showcase ? Math.min(960, area.height - 64) : 800,
    useContentSize: showcase,
    autoHideMenuBar: showcase,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: 'hiddenInset',
    show: windowVisible,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Forward kernel agent events to the renderer.
  agentKernelHost.attach(mainWindow);

  // Load the app
  if (devRenderer) {
    mainWindow.loadURL('http://localhost:5173' + (hash ? '/#' + hash : ''));
    if (process.env.FINAGENT_OPEN_DEVTOOLS === '1') {
      mainWindow.webContents.openDevTools();
    }
  } else {
    mainWindow.loadFile(rendererFile, hash ? { hash } : {});
  }

  mainWindow.on('hide', cancelDictation);
  mainWindow.on('minimize', cancelDictation);
  mainWindow.webContents.on('did-start-navigation', cancelDictation);
  mainWindow.webContents.on('render-process-gone', cancelDictation);
  mainWindow.on('closed', () => {
    cancelDictation();
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  agentKernelHost.announcements.start();
  void agentKernelHost.scanTracking();
  powerMonitor.on('resume', () => { void agentKernelHost.scanTracking(); });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  cancelDictation();
  void agentKernelHost.dispose();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC handlers for window controls
ipcMain.handle('window:minimize', () => mainWindow?.minimize());

ipcMain.handle('window:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});

ipcMain.handle('window:close', () => mainWindow?.close());

ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized());

// Only the foreground app document can ask. The renderer cannot supply a
// command, output path, consent message, or grant.
ipcMain.handle('dictation:start', async (event, language: unknown) => {
  const owner = mainWindow;
  if (process.platform !== 'win32' || dictation || !owner) return { status: 'unavailable' };
  const controller = new AbortController();
  dictation = controller;
  const frame = event.senderFrame;
  const access = () => {
    if (!frame || owner.isDestroyed() || !owner.isVisible() || owner.isMinimized() ||
        owner.webContents !== event.sender || frame !== owner.webContents.mainFrame) return false;
    const url = new URL(frame.url);
    url.hash = '';
    const trusted = devRenderer ? url.origin === 'http://localhost:5173' : url.href === pathToFileURL(rendererFile).href;
    return trusted && systemPreferences.getMediaAccessStatus('microphone') === 'granted';
  };
  try {
    if (!owner.isFocused()) return { status: 'denied' };
    return await dictateOnce(language, {
      access, confirm: options => dialog.showMessageBox(owner, options),
    }, controller.signal);
  } catch {
    return { status: 'unavailable' };
  } finally {
    dictation = undefined;
  }
});

ipcMain.handle('dictation:cancel', event => {
  if (mainWindow?.webContents === event.sender && event.senderFrame === event.sender.mainFrame) cancelDictation();
});

// Agent Kernel IPC
ipcMain.handle('kernel:hydrate', async () =>
  toIpcResult(() => agentKernelHost.hydrate())
);

ipcMain.handle('sessions:create', async (_event, title: unknown) =>
  toIpcResult(() => agentKernelHost.createSession(title))
);

ipcMain.handle('sessions:delete', async (_event, sessionId: unknown) =>
  toIpcResult(() => agentKernelHost.deleteSession(sessionId))
);

ipcMain.handle('sessions:rename', async (_event, sessionId: unknown, title: unknown) =>
  toIpcResult(() => agentKernelHost.renameSession(sessionId, title))
);

ipcMain.handle('sessions:getMessages', async (_event, sessionId: unknown) =>
  toIpcResult(() => agentKernelHost.getMessages(sessionId))
);

ipcMain.handle('sessions:listRuns', async (_event, sessionId: unknown) =>
  toIpcResult(() => agentKernelHost.listRuns(sessionId))
);

ipcMain.handle('runs:start', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.startRun(input))
);

ipcMain.handle('runs:cancel', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.cancelRun(input))
);
ipcMain.handle('runs:stream-replay', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.streamReplay(input))
);

ipcMain.handle('agent:getTools', async () =>
  toIpcResult(() => agentKernelHost.getTools())
);

ipcMain.handle('market:getQuote', async (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.getQuote(symbol))
);

ipcMain.handle('market:getKline', async (_event, request: unknown) =>
  toIpcResult(() => agentKernelHost.getKline(request))
);

const holdings=holdingsBook(app.getPath('userData'),agentKernelHost);
ipcMain.handle('market:holdings', (event,input:unknown) => toIpcResult(async()=>{
  const owner=filingOwner(event);
  try { return await holdings.run(input,()=>pickHoldings(owner)); }
  catch { throw Object.assign(new Error('Portfolio operation unavailable'),{code:'HOLDINGS_UNAVAILABLE'}); }
}));

ipcMain.handle('market:getPortfolio', async () =>
  toIpcResult(() => agentKernelHost.getPortfolio())
);

ipcMain.handle('market:getStaticInfo', async (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.getStaticInfo(symbol))
);

ipcMain.handle('market:getCalcIndex', async (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.getCalcIndex(symbol))
);

ipcMain.handle('market:getMarketStatus', async () =>
  toIpcResult(() => agentKernelHost.getMarketStatus())
);

ipcMain.handle('tushare:status', () =>
  toIpcResult(() => agentKernelHost.tushare.status())
);
ipcMain.handle('tushare:setEnabled', (_event, enabled: unknown) =>
  toIpcResult(async () => {
    if (enabled !== false) return agentKernelHost.tushare.setEnabled(enabled);
    const [status] = await Promise.all([
      agentKernelHost.tushare.setEnabled(false), agentKernelHost.announcements.revokeSource('tushare'),
    ]);
    return status;
  })
);
ipcMain.handle('tushare:setToken', (_event, token: unknown) =>
  toIpcResult(async () => {
    const [status] = await Promise.all([
      agentKernelHost.tushare.setToken(token), agentKernelHost.announcements.revokeSource('tushare'),
    ]);
    return status;
  })
);
ipcMain.handle('tushare:test', () =>
  toIpcResult(() => agentKernelHost.tushare.test())
);
ipcMain.handle('tushare:testAndEnable', () =>
  toIpcResult(() => agentKernelHost.tushare.testAndEnable())
);
ipcMain.handle('tushare:stocks', (_event, refresh: unknown) =>
  toIpcResult(() => agentKernelHost.tushare.stocks(refresh))
);
ipcMain.handle('tushare:financials', (_event, symbol: unknown, kind: unknown) =>
  toIpcResult(() => agentKernelHost.tushare.financials(symbol, kind))
);
ipcMain.handle('tushare:reference', (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.tushare.reference(symbol))
);
ipcMain.handle('tushare:moneyflow', (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.tushare.moneyflow(symbol))
);

ipcMain.handle('market:getNews', async (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.getNews(symbol))
);

ipcMain.handle('longbridge:getStatus', async () =>
  toIpcResult(() => agentKernelHost.getLongBridgeStatus())
);

// Trail V3: capabilities, skill readiness, research, thesis, compare, alerts, risk
ipcMain.handle('capabilities:list', async () =>
  toIpcResult(() => agentKernelHost.listCapabilities())
);

ipcMain.handle('skills:readiness', async () =>
  toIpcResult(() => agentKernelHost.listSkillReadiness())
);

ipcMain.handle('memory:status', () =>
  toIpcResult(() => agentKernelHost.mem0Status())
);

ipcMain.handle('memory:list', (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.listMemories(symbol))
);

ipcMain.handle('memory:remember', (_event, symbol: unknown, text: unknown) =>
  toIpcResult(() => agentKernelHost.rememberMemory(symbol, text))
);

ipcMain.handle('memory:forget', (_event, symbol: unknown, id: unknown) =>
  toIpcResult(() => agentKernelHost.forgetMemory(symbol, id))
);

function filingOwner(event: Electron.IpcMainInvokeEvent) {
  const owner = mainWindow;
  const frame = event.senderFrame;
  if (owner && !owner.isDestroyed() && owner.webContents === event.sender && frame === event.sender.mainFrame) {
    const url = new URL(frame.url);
    url.hash = '';
    if (devRenderer ? url.origin === 'http://localhost:5173' : url.href === pathToFileURL(rendererFile).href) return owner;
  }
  throw Object.assign(new Error('Local filing access denied.'), { code: 'FILING_DENIED' });
}

ipcMain.handle('announcements:command', (event, input: unknown) => toIpcResult(async () => {
  filingOwner(event);
  const result = await agentKernelHost.announcements.command(input);
  if (input && typeof input === 'object' && 'action' in input && input.action !== 'status') {
    agentKernelHost.trackingChanged();
    void agentKernelHost.scanTracking();
  }
  return result;
}));

ipcMain.handle('filings:disclosures', (event, symbol: unknown) => toIpcResult(async () => {
  filingOwner(event);
  return agentKernelHost.disclosures(symbol);
}));

ipcMain.handle('filings:study', (event, input: unknown) => toIpcResult(async () => {
  filingOwner(event);
  return agentKernelHost.studyStatements(input);
}));

ipcMain.handle('filings:decisions', (event, input: unknown) => toIpcResult(async () => {
  filingOwner(event);
  return agentKernelHost.decisionModels.command(input);
}));

ipcMain.handle('filings:search', (event, input: unknown) => toIpcResult(async () => {
  filingOwner(event);
  return agentKernelHost.searchFilings(input);
}));

ipcMain.handle('filings:command', (event, input: unknown) => toIpcResult(async () => {
  const owner = filingOwner(event);
  if (input && typeof input === 'object' && 'action' in input && input.action === 'pick') {
    const result = await dialog.showOpenDialog(owner, {
      properties: ['openFile', 'multiSelections'], filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    filingOwner(event);
    return { tickets: result.canceled ? [] : await agentKernelHost.filings.authorize(result.filePaths) };
  }
  const result = await agentKernelHost.filings.command(input);
  if (input && typeof input === 'object' && 'action' in input && (input.action === 'delete' || input.action === 'correct')) {
    agentKernelHost.trackingChanged();
  }
  if (result.job?.state === 'queued') {
    void agentKernelHost.filings.idle().then(() => agentKernelHost.scanTracking()).catch(() => undefined);
  }
  return result;
}));

ipcMain.handle('filings:drop', (event, paths: unknown) => toIpcResult(async () => {
  const owner = filingOwner(event);
  if (!Array.isArray(paths) || !paths.length || paths.length > 12 ||
      paths.some(path => typeof path !== 'string' || !path || /[\r\n\0]/.test(path))) {
    throw Object.assign(new Error('Invalid local PDF selection.'), { code: 'FILING_INVALID' });
  }
  const zh = app.getLocale().startsWith('zh');
  const { response } = await dialog.showMessageBox(owner, {
    type: 'question', defaultId: 0, cancelId: 0,
    buttons: zh ? ['取消', '允许读取'] : ['Cancel', 'Allow access'],
    message: zh ? '允许研迹在本机读取这些 PDF？' : 'Allow Trail to read these PDFs locally?',
    detail: paths.join('\n'),
  });
  filingOwner(event);
  return { tickets: response === 1 ? await agentKernelHost.filings.authorize(paths) : [] };
}));

ipcMain.handle('research:preview', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchPreview(input))
);

ipcMain.handle('research:start', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchStart(input))
);

ipcMain.handle('research:cancel', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchCancel(input))
);

ipcMain.handle('research:listRuns', async () =>
  toIpcResult(() => agentKernelHost.researchListRuns())
);

ipcMain.handle('research:control', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchControl(input))
);
ipcMain.handle('research:resume', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchResume(input))
);
ipcMain.handle('research:restart', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchRestart(input))
);
ipcMain.handle('research:discard', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchDiscard(input))
);

ipcMain.handle('research:getRun', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchGetRun(input))
);

ipcMain.handle('research:listReports', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchListReports(input))
);

ipcMain.handle('research:listReportVersions', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchListReportVersions(input))
);

ipcMain.handle('research:review', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchReview(input))
);
ipcMain.handle('research:tracking', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchTracking(input))
);
ipcMain.handle('research:methods', (event, input: unknown) => toIpcResult(() => {
  filingOwner(event);
  return agentKernelHost.researchMethods(input);
}));
ipcMain.handle('research:checkReport', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchCheckReport(input))
);

ipcMain.handle('research:getReport', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchGetReport(input))
);

ipcMain.handle('thesis:list', async (_event, symbol?: unknown) =>
  toIpcResult(() => agentKernelHost.thesisList(symbol))
);

ipcMain.handle('thesis:getReport', async (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.thesisGetReport(symbol))
);

ipcMain.handle('thesis:saveFromReport', async (_event, source: unknown) =>
  toIpcResult(() => agentKernelHost.thesisSaveFromReport(source))
);

ipcMain.handle('thesis:reEvaluate', async (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.thesisReEvaluate(symbol))
);

ipcMain.handle('thesis:update', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.thesisUpdate(input))
);

ipcMain.handle('thesis:listImpacts', async (_event, symbol: unknown) =>
  toIpcResult(() => agentKernelHost.thesisListImpacts(symbol))
);

ipcMain.handle('compare:build', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.compareBuild(input))
);

ipcMain.handle('portfolioRisk:analyze', async () =>
  toIpcResult(() => agentKernelHost.portfolioRiskAnalyze())
);

ipcMain.handle('alerts:loadRules', async () =>
  toIpcResult(() => agentKernelHost.loadAlertRules())
);

ipcMain.handle('alerts:saveRules', async (_event, rules: unknown) =>
  toIpcResult(() => agentKernelHost.saveAlertRules(rules))
);

ipcMain.handle('alerts:listEvents', async () =>
  toIpcResult(() => agentKernelHost.listAlertEvents())
);

// LLM control plane
ipcMain.handle('llm:getState', async () =>
  toIpcResult(() => agentKernelHost.getLlmState())
);

ipcMain.handle('llm:listModels', async () =>
  toIpcResult(() => agentKernelHost.listModels())
);

ipcMain.handle('llm:setModel', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setModel(input))
);

ipcMain.handle('llm:listThinkingLevels', async () =>
  toIpcResult(() => agentKernelHost.listThinkingLevels())
);

ipcMain.handle('llm:setThinkingLevel', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setThinkingLevel(input))
);

ipcMain.handle('llm:getProviders', async () =>
  toIpcResult(() => agentKernelHost.getProviders())
);

ipcMain.handle('llm:listCredentials', async () =>
  toIpcResult(() => agentKernelHost.listCredentials())
);

ipcMain.handle('llm:setCredential', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setCredential(input))
);

ipcMain.handle('llm:removeCredential', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.removeCredential(input))
);

ipcMain.handle('llm:checkProvider', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.checkProvider(input))
);
ipcMain.handle('llm:setProviderEnabled', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setProviderEnabled(input))
);

ipcMain.handle('llm:setCustomProvider', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setCustomProvider(input))
);

ipcMain.handle('llm:removeCustomProvider', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.removeCustomProvider(input))
);

ipcMain.handle('llm:testProvider', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.testProvider(input))
);

// Skills
ipcMain.handle('skills:list', async () =>
  toIpcResult(() => agentKernelHost.listSkills())
);

ipcMain.handle('skills:setEnabled', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setSkillEnabled(input))
);

ipcMain.handle('skills:listResources', async (_event, skillId: unknown) =>
  toIpcResult(() => agentKernelHost.listSkillResources(skillId))
);

ipcMain.handle('skills:readResource', async (_event, skillId: unknown, relativePath: unknown) =>
  toIpcResult(() => agentKernelHost.readSkillResource(skillId, relativePath))
);

// V7 Evaluation & observability (spec §61-68)
ipcMain.handle('evaluation:getSettings', async () =>
  toIpcResult(() => agentKernelHost.getEvaluationSettings())
);

ipcMain.handle('evaluation:setSettings', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setEvaluationSettings(input))
);

ipcMain.handle('evaluation:setCredential', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setEvaluationCredential(input))
);

ipcMain.handle('evaluation:removeCredential', async () =>
  toIpcResult(() => agentKernelHost.removeEvaluationCredential())
);

ipcMain.handle('evaluation:testConnection', async () =>
  toIpcResult(() => agentKernelHost.testEvaluationConnection())
);

ipcMain.handle('evaluation:setLangfuseCredential', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setLangfuseCredential(input))
);

ipcMain.handle('evaluation:removeLangfuseCredential', async () =>
  toIpcResult(() => agentKernelHost.removeLangfuseCredential())
);

ipcMain.handle('evaluation:testLangfuseConnection', async () =>
  toIpcResult(() => agentKernelHost.testLangfuseConnection())
);

ipcMain.handle('evaluation:lab', (event, input: unknown) => toIpcResult(() => {
  filingOwner(event);
  return agentKernelHost.runLab(input);
}));

ipcMain.handle('evaluation:rollout', (event, input: unknown) => toIpcResult(() => {
  filingOwner(event);
  return agentKernelHost.runRollout(input);
}));

ipcMain.handle('evaluation:tuning', (event, input: unknown) => toIpcResult(() => {
  filingOwner(event);
  return agentKernelHost.runTuning(input);
}));

ipcMain.handle('evaluation:methodTrial', (event, input: unknown) => toIpcResult(() => {
  filingOwner(event);
  return agentKernelHost.runMethodTrial(input);
}));

ipcMain.handle('evaluation:runResearchReplay', async () =>
  toIpcResult(() => agentKernelHost.runResearchReplay())
);

ipcMain.handle('evaluation:listExperiments', async () =>
  toIpcResult(() => agentKernelHost.listEvaluationExperiments())
);

ipcMain.handle('evaluation:getExperiment', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.getEvaluationExperiment(input))
);

ipcMain.handle('evaluation:listBaselines', async () =>
  toIpcResult(() => agentKernelHost.listEvaluationBaselines())
);

ipcMain.handle('evaluation:getCase', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.getEvaluationCase(input))
);

ipcMain.handle('evaluation:submitFeedback', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.submitEvaluationFeedback(input))
);

ipcMain.handle('evaluation:listFeedback', async () =>
  toIpcResult(() => agentKernelHost.listEvaluationFeedback())
);

ipcMain.handle('evaluation:getTraceLink', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.getEvaluationTraceLink(input))
);

ipcMain.handle('evaluation:status', async () =>
  toIpcResult(() => agentKernelHost.getEvaluationStatus())
);

// Diagnostics (spec §35–36)
ipcMain.handle('diagnostics:collect', async () =>
  toIpcResult(() => agentKernelHost.collectDiagnostics())
);

ipcMain.handle('runtime:restart', async () =>
  toIpcResult(() => agentKernelHost.restartRuntime())
);

ipcMain.handle('diagnostics:export', async () =>
  toIpcResult(async () => {
    const bundle = await agentKernelHost.collectDiagnostics();
    const result = await dialog.showSaveDialog({
      title: 'Export Trail diagnostics',
      defaultPath: join(app.getPath('documents'), `trail-diagnostics-${Date.now()}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    await writeSupportBundle(bundle, result.filePath);
    return { canceled: false, filePath: result.filePath };
  })
);

// Environment health check (onboarding, spec §30)
ipcMain.handle('health:check', async () =>
  toIpcResult(() => agentKernelHost.checkHealth())
);

// Provider connections (spec §8–11)
ipcMain.handle('connections:list', async () =>
  toIpcResult(() => agentKernelHost.listConnections())
);

ipcMain.handle('connections:connect', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.connectProvider(input))
);

ipcMain.handle('connections:cancelConnect', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.cancelConnectProvider(input))
);

ipcMain.handle('connections:disconnect', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.disconnectProvider(input))
);

ipcMain.handle('connections:test', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.testProviderConnection(input))
);

ipcMain.handle('connections:setConfig', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setProviderConfig(input))
);

ipcMain.handle('connections:coverage', async () =>
  toIpcResult(() => agentKernelHost.coverageMatrix())
);

ipcMain.handle('onboarding:getCompleted', async () =>
  toIpcResult(() => agentKernelHost.getOnboardingCompleted())
);

ipcMain.handle('onboarding:setCompleted', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.setOnboardingCompleted(input))
);

// V8: app preferences (locale) — main-owned so the renderer, agent runtime,
// notifications, and dialogs share one effective locale (spec §14–16).
ipcMain.handle('appPreferences:get', async () =>
  toIpcResult(() => agentKernelHost.getAppPreferences())
);

ipcMain.handle('appPreferences:update', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.updateAppPreferences(input))
);

// V5: screening / diff / outcome / import (spec §5–49)
ipcMain.handle('screening:run', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.screeningRun(input))
);

ipcMain.handle('screening:listRuns', async () =>
  toIpcResult(() => agentKernelHost.screeningListRuns())
);

ipcMain.handle('screening:getRun', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.screeningGetRun(input))
);

ipcMain.handle('research:getDiff', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.researchGetDiff(input))
);

ipcMain.handle('outcome:listOpinions', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.outcomeListOpinions(input))
);

ipcMain.handle('outcome:listOutcomes', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.outcomeListOutcomes(input))
);

ipcMain.handle('outcome:evaluateDue', async () =>
  toIpcResult(() => agentKernelHost.outcomeEvaluateDue())
);

ipcMain.handle('import:parse', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.importParse(input))
);

ipcMain.handle('import:confirm', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.importConfirm(input))
);

ipcMain.handle('portfolio:listManual', async () =>
  toIpcResult(() => agentKernelHost.listManualPortfolios())
);

// V5 Phase 2: pulse / performance / automation / export
ipcMain.handle('pulse:snapshot', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.pulseSnapshot(input))
);

ipcMain.handle('performance:skill', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.performanceSkillPerformance(input))
);

ipcMain.handle('performance:strategy', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.performanceStrategyPerformance(input))
);

ipcMain.handle('performance:calibration', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.performanceSkillCalibration(input))
);

ipcMain.handle('performance:strategyCalibration', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.performanceStrategyCalibration(input))
);

ipcMain.handle('automation:listRules', async () =>
  toIpcResult(() => agentKernelHost.automationListRules())
);

ipcMain.handle('automation:saveRule', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.automationSaveRule(input))
);

ipcMain.handle('automation:removeRule', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.automationRemoveRule(input))
);

ipcMain.handle('automation:runRule', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.automationRunRule(input))
);

ipcMain.handle('automation:listRuns', async () =>
  toIpcResult(() => agentKernelHost.automationListRuns())
);

ipcMain.handle('automation:buildBrief', async () =>
  toIpcResult(() => agentKernelHost.automationBuildBrief())
);

ipcMain.handle('export:markdown', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.exportMarkdown(input))
);

ipcMain.handle('export:shareCard', async (_event, input: unknown) =>
  toIpcResult(() => agentKernelHost.exportShareCard(input))
);

// Controlled external open (spec §10): http/https only, never a shell.
ipcMain.handle('openExternal', async (_event, url: unknown) =>
  toIpcResult(async () => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
      throw new Error('Only http(s) URLs may be opened');
    }
    await shell.openExternal(url);
  })
);
