// Usage: node e2e/windows-package-smoke.mjs <installed or unpacked Trail.exe>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { _electron as electron } from 'playwright-core';
import { checkLab, findExample, importExample } from './packaged-research.mjs';
import { assertNoBundledLongBridge } from './longbridge-package.mjs';

async function checkPackagedSkills(invoke) {
  const root = resolve(import.meta.dirname, '../../../skills');
  const catalog = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));
  const ids = catalog.skills.map(s => s.name).sort();
  const skills = await invoke('skills', 'list');
  assert.deepEqual(skills.map(s => s.name).sort(), ids);
  assert.deepEqual(skills.filter(s => s.enabled).map(s => s.id).sort(), ids);
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0').filter(path => path && !/\.test\./.test(path));
  let checked = 0;
  for (const id of ids) {
    const expected = files.filter(path => path.startsWith(id + '/')).map(path => path.slice(id.length + 1));
    assert.ok(expected.includes('SKILL.md'), id);
    const entries = await invoke('skills', 'listResources', id);
    assert.deepEqual(entries.map(entry => entry.path).sort(), expected.sort(), id);
    for (const { path, size, skillId } of entries) {
      assert.equal(skillId, id);
      const source = readFileSync(join(root, id, path));
      assert.equal(size, source.length, id + '/' + path);
      const content = await invoke('skills', 'readResource', id, path);
      assert.ok(Buffer.from(content).equals(source), id + '/' + path);
      checked++;
    }
  }
  console.log('PASS packaged skills via IPC', ids.length, checked);
}

if (process.platform !== 'win32' || !/\.exe$/i.test(process.argv[2] ?? '')) {
  throw new Error('Expected a Windows installed or unpacked Trail executable.');
}

const executablePath = resolve(process.argv[2]);
assert.ok(existsSync(join(dirname(executablePath), 'resources', 'app.asar')), 'Missing packaged app.asar');
assertNoBundledLongBridge(dirname(executablePath));
const home = mkdtempSync(join(tmpdir(), 'trail-win-'));
const profile = join(home, 'legacy');
mkdirSync(profile);
const blank = join(home, 'empty.env');
writeFileSync(blank, '');
const system = ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT'];
const env = {
  ...Object.fromEntries(system.filter(k => process.env[k]).map(k => [k, process.env[k]])),
  PATH: home, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, TEMP: home, TMP: home,
  FINAGENT_E2E_HIDDEN: '1', FINAGENT_AGENT_PROVIDER: 'local', FINAGENT_USER_DATA_DIR: profile,
  FINAGENT_ENV_FILE: blank, TRAIL_PREVIEW_ROOT: home, TRAIL_PREVIEW_ENV_FILE: blank,
};
const args = ['--disable-background-networking', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:1'];
let sessionId, runId, lab, documentId;
for (const restart of [false, true]) {
  const application = await electron.launch({ executablePath, args, cwd: home, env, timeout: 30000 });
  try {
    const page = await application.firstWindow({ timeout: 20000 });
    page.setDefaultTimeout(15000);
    await page.waitForFunction(() => Boolean(window.electronAPI?.kernel));
    const state = await application.evaluate(({ app }) => ({
      packaged: app.isPackaged, name: app.getName(), data: app.getPath('userData'),
      resources: process.resourcesPath, arch: process.arch, root: app.getAppPath(),
    }));
    assert.ok(state.packaged && state.root.endsWith('app.asar') && page.url().startsWith('file:'));
    assert.equal(state.arch, 'x64');
    assert.equal(state.resources, join(dirname(executablePath), 'resources'));
    const invoke = async (group, method, ...inputs) => {
      const reply = await page.evaluate(([g, m, args]) => window.electronAPI[g][m](...args), [group, method, inputs]);
      assert.equal(reply.ok, true, group + '.' + method);
      return reply.data;
    };
    const info = await invoke('about', 'get');
    assert.match(info.build, /^[a-f0-9]{40}$/);
    if (process.env.TRAIL_EXPECT_BUILD) {
      assert.equal(info.build, process.env.TRAIL_EXPECT_BUILD, 'Unexpected packaged build');
      if (!restart) await checkPackagedSkills(invoke);
    }
    if (state.name === 'trail-desktop-v2' || state.name === 'Trail 2') {
      assert.equal(info.channel, 'stable');
      assert.equal(info.version, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
      assert.equal(state.data, join(home, 'Trail 2', 'profile-v2'));
      await page.getByTestId('sample-desk').waitFor();
      assert.equal(await page.getByTestId('desk-source').getAttribute('data-feed'), 'sample');
      const models = await invoke('llm', 'listModels');
      assert.ok(models.length > 0);
      if (restart) {
        // Exercise the shipped personal assistant, without sending a prompt to a provider.
        await page.getByTestId('desk-source').click();
        await page.getByTestId('desk-sample-toggle').click();
        await page.getByTestId('sample-desk').waitFor({ state: 'detached' });
        await page.getByTestId('assistant-expand').or(page.getByTestId('workspace-agent-toggle')).first().click();
        const focus = page.getByTestId('assistant-focus');
        const input = focus.getByTestId('agent-input');
        await input.fill('/');
        await page.getByRole('listbox').getByRole('option').first().waitFor();
        await input.press('Enter');
        assert.ok((await input.inputValue()).trim().length > 1);
        assert.equal(await focus.locator('.trail-chat-turn--user').count(), 0);
        console.log('PASS packaged full-screen assistant and editable research command');
      }
      console.log('PASS Windows stable', { ...info, restart, models: models.length });
      continue;
    }
    const preview = state.name === 'trail-preview' || state.name === 'Trail Preview';
    assert.equal(state.data, preview ? join(home, 'Trail Preview', 'profile-v2') : profile);
    if (preview) assert.equal(info.channel, 'internal');
    if (process.env.TRAIL_EXPECT_BUILD) {
      assert.ok(preview);
      assert.equal(info.version, '2.0.0-internal.1');
    }
    console.log('PASS installed main, preload and renderer', info);
    if (preview && process.env.TRAIL_EXPECT_BUILD) {
      if (!restart) documentId = await importExample(application, invoke, home);
      await findExample(invoke, documentId);
      if (!restart) lab = await checkLab(invoke, page);
      else {
        const { run } = await invoke('evaluation', 'tuning', { ...lab.params, action: 'load' });
        assert.deepEqual(run, lab.result);
        console.log('PASS reopened packaged optimization journal');
      }
    }
    if (!restart) {
      await page.locator('[data-testid="finance-workspace"],[data-testid="onboarding-wizard"]').first().waitFor();
      const skills = await invoke('skills', 'list');
      assert.ok(Array.isArray(skills) && skills.length >= 10);
      const tools = await invoke('agent', 'getTools');
      const names = (tools.data ?? tools).map(tool => tool.name);
      for (const name of ['get_quote', 'get_portfolio', 'get_market_depth', 'get_financials', 'get_calendar_events']) {
        assert.ok(names.includes(name), name);
      }
      console.log('PASS packaged skills and finance tools', skills.length, names.length);
      sessionId = (await invoke('kernel', 'createSession', 'Windows smoke')).id;
      runId = (await invoke('kernel', 'startRun', { sessionId, content: '你好' })).id;
      assert.ok(sessionId && runId);
    }
    await page.waitForFunction(async ([session, id]) => {
      const reply = await window.electronAPI.kernel.listRuns(session);
      if (!reply.ok || !reply.data.some(run => run.id === id && run.status === 'completed')) return false;
      const state = await window.electronAPI.kernel.hydrate();
      return state.ok && state.data.sessions.some(row =>
        row.id === session && row.messageCount === 2 && row.status === 'idle');
    }, [sessionId, runId]);
    console.log(restart ? 'PASS reopened local run' : 'PASS local agent completed', runId);
  } finally {
    await application.close();
  }
}
