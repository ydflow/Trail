// Windows source launcher. Choose before loading the app, which locks its profile at import.
const { app, BrowserWindow, dialog } = require('electron');
const { existsSync, lstatSync, mkdirSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const desktop = resolve(__dirname, '..');
const root = resolve(desktop, '../..');
const entry = join(desktop, 'src/main/index.js');
const logo = join(root, 'packages/ui/src/assets/trail-logo.png');
const hidden = process.env.FINAGENT_E2E_HIDDEN === '1';

function useProfile(profile) {
  mkdirSync(profile, { recursive: true });
  if (lstatSync(profile).isSymbolicLink()) throw new Error('数据目录指向其他位置，请检查 ' + profile);
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
}

async function choose() {
  useProfile(join(app.getPath('temp'), 'Trail-Launcher'));
  await app.whenReady();
  const win = new BrowserWindow({
    width: 528, height: 412, useContentSize: true, resizable: false, maximizable: false,
    autoHideMenuBar: true, show: false, icon: logo, backgroundColor: '#faf9f8',
    webPreferences: { partition: 'launcher', sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.removeMenu();
  const menu = join(__dirname, 'choose.html');
  const modes = new Map([
    [pathToFileURL(join(__dirname, 'showcase')).href, '--trail-showcase'],
    [pathToFileURL(join(__dirname, 'workspace')).href, '--workspace'],
  ]);
  let chosen = false;
  function select(mode) {
    if (!mode || chosen) return;
    chosen = true;
    // Start with a fresh Electron session so the chooser never owns either app's storage.
    app.relaunch({ args: [__filename, mode] });
    app.quit();
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    select(modes.get(url));
  });
  win.on('closed', () => app.quit());
  await win.loadFile(menu);
  if (!hidden) win.show();
}

async function openDesk(demo) {
  const name = demo ? '研迹2.0-宣传演示' : '研迹2.0';
  const profile = join(process.env.LOCALAPPDATA, name);
  useProfile(profile);
  const title = demo ? '研迹2.0 · 宣传演示' : '研迹2.0 · 我的工作台';
  app.setName(title);
  app.setAppUserModelId(demo ? 'ydflow.Trail2.Showcase' : 'ydflow.Trail2.Local');
  app.on('browser-window-created', (_, win) => {
    win.setIcon(logo);
    win.on('page-title-updated', event => event.preventDefault());
    win.setTitle(title);
  });

  if (demo) {
    // No inherited provider settings, CLI search paths or workspace .env files.
    const system = new Set(['SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'FINAGENT_E2E_HIDDEN']);
    for (const key of Object.keys(process.env)) {
      if (!system.has(key.toUpperCase())) delete process.env[key];
    }
    Object.assign(process.env, {
      HOME: profile, USERPROFILE: profile, APPDATA: profile, LOCALAPPDATA: profile, PATH: profile,
    });
    const prefs = join(profile, 'app-preferences.json');
    if (!existsSync(prefs)) writeFileSync(prefs, JSON.stringify({ locale: 'zh-CN' }), { flag: 'wx' });
  }
  Object.assign(process.env, {
    FINAGENT_FORCE_PROD_LOAD: '1', FINAGENT_USER_DATA_DIR: profile,
    FINAGENT_ENV_FILE: join(profile, demo ? 'demo.env' : 'trail.env'),
    PI_CODING_AGENT_DIR: join(profile, 'pi'),
  });
  // Personal connections are selected in trail.env, after shell overrides.
  // Neither mode should silently fill a missing market result with sample prices.
  if (demo) process.env.FINAGENT_AGENT_PROVIDER = 'local';
  process.env.FINAGENT_DEMO_DATA = '0';
  app.commandLine.appendSwitch(demo ? 'trail-showcase' : 'trail-workspace');
  process.chdir(root);
  await import(pathToFileURL(entry).href);
}

async function start() {
  if (![entry, join(desktop, 'src/preload/index.cjs'), join(desktop, 'dist/renderer/index.html'),
    join(desktop, 'dist/renderer/desk-preview.json')].every(existsSync)) {
    throw new Error('请先在项目根目录用 PowerShell 构建研迹 2.0。\n\n$env:TRAIL_DESK_V2 = "1"\nbun run build');
  }
  if (app.commandLine.hasSwitch('trail-showcase')) return openDesk(true);
  if (app.commandLine.hasSwitch('workspace')) return openDesk(false);
  return choose();
}

start().catch(error => {
  if (hidden) console.error(error.message);
  else dialog.showErrorBox('研迹 2.0 启动失败', error.message);
  app.exit(1);
});
