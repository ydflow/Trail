// Test-only entry. Install the guards before loading the normal compiled main.
// No test data or switches are shipped in src/ or the renderer.
import { app, ipcMain, shell } from 'electron';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { restrictNetwork } from './loopback-only.mjs';
import { fileURLToPath } from 'node:url';

// The motion test collects offscreen bitmaps in this process only.
if (app.commandLine.getSwitchValue('js-flags') === '--expose-gc') app.commandLine.removeSwitch('js-flags');

const audit = globalThis.offlineAudit = { network: 0, rejectedCommands: 0, fixtures: {} };
const deny = () => {
  audit.network++;
  throw new Error('Offline Electron test: network disabled');
};
const modelOrigin = process.env.TRAIL_TEST_MODEL_ORIGIN;
restrictNetwork(modelOrigin, deny);
shell.openExternal = async () => deny();
app.on('session-created', (session) => {
  session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, callback) => {
    audit.network++;
    callback({ cancel: true });
  });
});

// Execa uses cmd.exe on Windows for unresolved programs. Never execute the
// requested command or a shell. Only pass the fixture name and symbol to Node.
const fixture = fileURLToPath(new URL('./offline-market.mjs', import.meta.url));
const spawn = childProcess.spawn;
function rejectCommand() {
  audit.rejectedCommands++;
  throw new Error('Offline Electron test: external commands disabled');
}
childProcess.spawn = (file, args = [], options = {}) => {
  if (modelOrigin && file === process.env.FINAGENT_PI_COMMAND && options.shell === false &&
      args[0] === '@mariozechner/pi-coding-agent' && args[1] === '--mode' && args[2] === 'rpc') {
    audit.localPi = (audit.localPi ?? 0) + 1;
    const guard = new URL('./loopback-only.mjs', import.meta.url).href;
    const env = { ...options.env, TRAIL_PI_TEST_DENIALS: process.env.TRAIL_TEST_DENIAL_FILE };
    const cli = process.env.TRAIL_TEST_PI_CLI;
    if (cli) return spawn(process.env.TEST_NODE, ['--import', guard, cli, ...args.slice(1)], { ...options, env });
    return spawn(file, args, { ...options, env: { ...env, NODE_OPTIONS: '--import=' + guard } });
  }
  // Only the pinned, local CPU scorer may run in the filing decision suite.
  const script = fileURLToPath(new URL('../build/filings/decisions.py', import.meta.url));
  if (process.env.TRAIL_DECISION_PYTHON && file === process.env.TRAIL_DECISION_PYTHON &&
      process.env.TRAIL_DECISION_DIR && options.shell === false &&
      JSON.stringify(args) === JSON.stringify(['-I', '-B', '-X', 'utf8', script, process.env.TRAIL_DECISION_DIR])) {
    audit.localDecisions = (audit.localDecisions ?? 0) + 1;
    return spawn(file, args, options);
  }
  const command = file === 'longbridge' ? [file, ...args].join(' ')
    : process.platform === 'win32' && /cmd(\.exe)?$/i.test(file)
      ? args.at(-1).replace(/["^]/g, '') : '';
  const match = /^longbridge ([\w-]+)(?: ([\w.-]+))?(?: |$)/.exec(command);
  if (!match) return rejectCommand();
  const [, method, symbol = ''] = match;
  audit.fixtures[method] = (audit.fixtures[method] ?? 0) + 1;
  const operation = method === 'quote' && globalThis.offlineQuoteFailure ? 'unavailable' : method;
  return spawn(process.env.TEST_NODE, [fixture, operation, symbol, /--period 1m( |$)/.test(command) ? 'minute' : 'day'], {
    stdio: options.stdio, windowsHide: true, shell: false,
  });
};
for (const method of ['exec', 'execFile', 'execFileSync', 'execSync', 'spawnSync', 'fork']) {
  childProcess[method] = rejectCommand;
}
syncBuiltinESMExports();

// Let the research test hold a metadata read without replacing its result
// or the production handler's ownership and cutoff checks.
const handle = ipcMain.handle;
ipcMain.handle = function (channel, listener) {
  if (channel !== 'filings:command') return handle.call(this, channel, listener);
  return handle.call(this, channel, async (event, input) => {
    const gate = globalThis.offlineCitationGate;
    if (gate && input?.action === 'open' && !input.includeBytes && input.segmentId === gate.segmentId) {
      gate.blocked = true;
      await gate.promise;
    }
    return listener(event, input);
  });
};
try { await import('../src/main/index.js'); }
finally { ipcMain.handle = handle; }
