// Real Electron, safeStorage, Trail extension and Pi RPC. Only the loopback vendor is simulated.
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';
import { resolveElectronBinary } from './electron-harness.mjs';
import { testProfile, researchControls, closeOffline } from './offline-harness.mjs';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(appRoot, '../..');
const profile = testProfile('zh-CN');
const home = dirname(profile);
const output = process.env.TRAIL_TEST_OUTPUT || home;
mkdirSync(output, { recursive: true });
const key = 'fixture-loopback-secret';
const names = Array.from({ length: 68 }, (_, index) => index === 0 ? 'deepseek-v4.1-flash-1214'
  : index === 1 ? 'kimi-k3' : 'test-' + index);
const requests = [];
// Use the provider SDK's wire format, exercising Pi's real streaming adapters.
function stream(res, events) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const event of events) {
    if (event.type) res.write('event: ' + event.type + '\n');
    res.write('data: ' + JSON.stringify(event) + '\n\n');
  }
  res.end();
}
function responsesStream(res, model) {
  const msg = { type: 'message', id: 'msg_1', role: 'assistant', content: [] };
  const part = { type: 'output_text', text: '', annotations: [] };
  const done = { ...msg, content: [{ ...part, text: 'LOCAL_OK' }] };
  const response = { id: 'resp_1', model, output: [], status: 'in_progress' };
  stream(res, [
    { type: 'response.created', response },
    { type: 'response.output_item.added', output_index: 0, item: msg },
    { type: 'response.content_part.added', output_index: 0, content_index: 0, part },
    { type: 'response.output_text.delta', output_index: 0, content_index: 0, delta: 'LOCAL_OK' },
    { type: 'response.output_item.done', output_index: 0, item: done },
    { type: 'response.completed', response: { ...response, output: [done], status: 'completed',
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } },
  ]);
}
function anthropicStream(res, model) {
  stream(res, [
    { type: 'message_start', message: { type: 'message', id: 'msg_1', model, role: 'assistant',
      content: [], usage: { input_tokens: 1, output_tokens: 0 }, stop_reason: null } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'LOCAL_OK' } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
    { type: 'message_stop' },
  ]);
}
const server = createServer(async (req, res) => {
  let raw = '';
  for await (const part of req) raw += part;
  const body = JSON.parse(raw || '{}');
  const auth = req.headers.authorization ?? req.headers['x-api-key'] ?? req.headers['x-goog-api-key'];
  const [path] = req.url.split('?');
  requests.push({ path, method: req.method, model: body.model, stream: body.stream, marker: req.headers['x-qa-marker'] });
  res.setHeader('content-type', 'application/json');
  if (auth !== 'Bearer ' + key && auth !== key) return res.writeHead(401).end('{}');
  if (path === '/v1/models') return res.end(JSON.stringify({ data: [...names, names[0], 'text-embedding-3'].map(id => ({ id })) }));
  if (path === '/v1/chat/completions') {
    if (!body.stream) return res.end(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }));
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end('data: ' + JSON.stringify({ id: 'r1', model: body.model, object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: { role: 'assistant', content: 'LOCAL_OK' }, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n');
    return;
  }
  if (path === '/v1/responses' && body.stream) return responsesStream(res, body.model);
  if (path === '/v1/messages' && body.stream) return anthropicStream(res, body.model);
  if (path === '/v1beta/models/mock-gemini:streamGenerateContent') {
    return stream(res, [{ candidates: [{ index: 0, content: { role: 'model', parts: [{ text: 'LOCAL_OK' }] },
      finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } }]);
  }
  if (path === '/v1/messages') return res.end(JSON.stringify({ content: [{ type: 'text', text: 'OK' }] }));
  res.writeHead(404).end('{}');
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
const envFile = join(profile, 'trail.env');
writeFileSync(envFile, 'FINAGENT_AGENT_PROVIDER=pi-runtime\nFINAGENT_PI_PROVIDER=antdigital\nFINAGENT_PI_MODEL=deepseek-v4.1-flash-1214\n');
const command = process.env.TRAIL_TEST_BUNX || (process.platform === 'win32'
  ? join(process.env.APPDATA, 'npm/node_modules/bun/bin/bunx.exe') : 'bunx');
const tmp = process.env.TRAIL_TEST_TEMP || home;
const denials = join(home, 'blocked-pi-requests.txt');
const env = {
  TRAIL_TEST_MODEL_ORIGIN: base, TRAIL_TEST_DENIAL_FILE: denials, TEST_NODE: process.execPath,
  ...(process.env.TRAIL_TEST_PI_CLI && { TRAIL_TEST_PI_CLI: resolve(process.env.TRAIL_TEST_PI_CLI) }),
  PATH: dirname(process.execPath),
  ...Object.fromEntries(['SystemRoot','WINDIR','COMSPEC','PATHEXT','DISPLAY','XAUTHORITY']
    .filter(k => process.env[k]).map(k => [k, process.env[k]])),
  HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, TMP: tmp, TEMP: tmp, TMPDIR: tmp,
  BUN_INSTALL_CACHE_DIR: process.env.BUN_INSTALL_CACHE_DIR || join(process.env.USERPROFILE || process.env.HOME, '.bun/install/cache'),
  PI_CODING_AGENT_DIR: join(profile, 'pi'), PI_OFFLINE: '1', PI_SKIP_VERSION_CHECK: '1', PI_TELEMETRY: '0',
  FINAGENT_PI_COMMAND: command, FINAGENT_FORCE_PROD_LOAD: '1', FINAGENT_E2E_HIDDEN: '1', FINAGENT_USER_DATA_DIR: profile,
  FINAGENT_ENV_FILE: envFile, FINAGENT_E2E: '1',
};
let app, page;
const invoke = async (ns, method, input) => {
  const response = await page.evaluate(([ns, method, input]) => window.electronAPI[ns][method](input), [ns, method, input]);
  assert.ok(response.ok, method + ' ' + JSON.stringify(response.error));
  return response.data;
};
const llm = (method, input) => invoke('llm', method, input);
const byId = id => page.getByTestId(id);
const button = name => page.getByRole('button', { name, exact: true });
// The composite text box owns a single focus indicator. The nested input
// must not paint a second outline over the key or search text.
async function assertFieldFocus(input) {
  await input.focus();
  const result = await input.evaluate(el => {
    const inner = getComputedStyle(el);
    const outer = getComputedStyle(el.closest('.ms-key'));
    return [document.activeElement === el, inner.outlineStyle, inner.boxShadow, outer.boxShadow !== 'none'];
  });
  assert.deepEqual(result, [true, 'none', 'none', true]);
}
async function launch() {
  app = await _electron.launch({
    executablePath: resolveElectronBinary(appRoot, root), args: [join(appRoot, 'e2e/offline-main.mjs'), '--trail-workspace',
      '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:1',
      '--disable-background-networking', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-gpu'],
    cwd: root, env, timeout: 30000,
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on('pageerror', err => console.error('Renderer:', err.message));
  await page.waitForFunction(() => !!window.electronAPI?.llm);
  assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(false));
}
try {
  await launch();
  const { capture, resize } = researchControls(app, page, output);
  await resize(1420, 910);
  const start = await llm('getState');
  assert.equal(start.unavailableModel?.provider, 'antdigital');
  assert.ok(!start.model);
  console.log('PASS stale provider no longer terminates Pi');
  await byId('desktop-nav-settings').click();
  if (await byId('desktop-welcome').count()) await byId('disclaimer-accept').click();
  await page.getByRole('tab', { name: '模型服务' }).click();
  await page.locator('.ms-presets button').filter({ hasText: 'DeepSeek' }).click();
  await page.waitForFunction(() => document.activeElement?.id === 'ms-key');
  assert.equal(await page.locator('#ms-url').inputValue(), 'https://api.deepseek.com');
  await page.keyboard.press('Escape');
  await byId('add-provider').click();
  assert.equal(await page.locator('.td-main h1').count(), 1);
  await byId('fetch-models').click();
  await page.waitForFunction(() => document.activeElement?.id === 'ms-url');
  await page.locator('#ms-url').fill(base + '/v1');
  await byId('fetch-models').click();
  await page.waitForFunction(() => document.activeElement?.id === 'ms-key');
  assert.equal(requests.length, 0);
  await page.locator('#ms-url').fill('');
  console.log('PASS preset, address and missing key focus without sending a request');
  await assertFieldFocus(page.locator('#ms-key'));
  await capture('key-focus');
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('.ms-key button').first().evaluate(el =>
    document.activeElement === el && getComputedStyle(el).outlineStyle !== 'none'));
  await page.locator('#ms-url').fill(base + '/v1/chat/completions');
  await page.locator('#ms-key').fill(key);
  await page.locator('#ms-key').press('Enter');
  await byId('model-options').waitFor();
  assert.equal(await byId('model-options').locator('button').count(), 68);
  assert.deepEqual(requests.map(x => x.method), ['GET']);
  await assertFieldFocus(page.getByRole('searchbox', { name: '搜索模型名称或 ID' }));
  await page.getByRole('searchbox', { name: '搜索模型名称或 ID' }).fill('deepseek flash');
  await button('全选结果').click();
  await page.getByRole('searchbox', { name: '搜索模型名称或 ID' }).fill('');
  await button('kimi-k3').click();
  const searchModels = page.getByRole('searchbox', { name: '搜索模型名称或 ID' });
  await searchModels.fill('kimi');
  await button('取消选择结果').click();
  assert.equal(await page.locator('#ms-default').inputValue(), names[0]);
  await button('全选结果').click();
  await searchModels.fill('missing-id');
  await button('重置筛选').click();
  await byId('fetch-models').click();
  await page.getByText('已选 2 / 68').waitFor();
  await page.getByLabel('显示名称', { exact: true }).fill('本地测试网关');
  await capture('model-editor');
  const inView = selector => page.locator(selector).first().evaluate(el => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  });
  await resize(1184, 740);
  assert.equal(await inView('#ms-default'), true);
  assert.equal(await inView('[data-testid="save-models"]'), true);
  await capture('narrow-editor');
  await button('高级设置').click();
  assert.equal(await inView('.ms-advanced input'), true);
  await capture('advanced');
  await page.keyboard.press('Escape');
  await button('继续编辑').click();
  await button('返回模型').click();
  await page.getByText('已选 2 / 68').waitFor();
  assert.equal((await page.locator('#ms-key').inputValue()).length, key.length);
  await page.getByLabel('常用供应商', { exact: true }).selectOption('1');
  await button('继续编辑').click();
  assert.equal(await page.locator('#ms-default').inputValue(), names[0]);
  await resize(1420, 910);
  console.log('PASS visible default, advanced screen, scoped selection, protected draft and preset switch');
  await button('检测协议').click();
  assert.equal(requests.filter(x => x.method === 'POST').length, 0);
  await button('开始测试').click();
  await page.locator('.ms-detections button').first().waitFor();
  const probes = requests.filter(r => r.method === 'POST');
  assert.equal(probes.length, 4);
  assert.equal(new Set(probes.map(r => r.path)).size, 4);
  assert.ok(probes.every(r => r.model === names[0] || r.path.includes('/' + names[0] + ':')));
  assert.equal(await page.locator('.ms-detections button:enabled').count(), 2);
  await button('测试已选').click();
  await button('开始测试').click();
  await page.locator('.ms-grid .ms-ok').nth(1).waitFor();
  await page.getByText('测试通过 2，失败 0', { exact: true }).waitFor();
  await byId('save-models').click();
  await byId('model-editor').waitFor({ state: 'hidden' });
  await page.getByText('正在使用', { exact: true }).first().waitFor({ timeout: 30000 });
  const state = await llm('getState');
  const name = state.model.provider;
  assert.equal(state.model.id, names[0]);
  const encrypted = () => JSON.parse(readFileSync(join(profile, 'credentials.json'), 'utf8')).credentials['custom:' + name].encrypted;
  const ciphertext = encrypted();
  assert.ok(ciphertext.startsWith('v1:'));
  assert.ok(!JSON.stringify(await llm('listCredentials')).includes(key));
  assert.ok(!readFileSync(join(profile, 'credentials.json'), 'utf8').includes(key));
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.ms-presets img')).filter(i => i.naturalWidth).length === 8);
  assert.ok(await page.getByTestId('settings-guide').isVisible());
  await capture('model-services');
  await button('停用').click();
  await page.getByText(/停用后当前默认模型/).waitFor();
  await button('取消').click();
  assert.equal((await llm('getState')).model.id, names[0]);
  const shortcut = id => byId('provider-shortcuts').locator('button').filter({ hasText: id });
  await shortcut(names[1]).click();
  await page.waitForFunction(() => document.querySelector('.ms-shortcuts [aria-pressed=true]')?.textContent === 'kimi-k3');
  assert.equal((await llm('getState')).model.id, names[1]);
  await shortcut(names[0]).click();
  await page.waitForFunction(() => document.querySelector('.ms-shortcuts [aria-pressed=true]')?.textContent?.startsWith('deepseek'));
  assert.equal((await llm('getState')).model.id, names[0]);
  assert.equal(encrypted(), ciphertext);
  console.log('PASS shortcut switches defaults and a cancelled pause preserves the active model');
  await button('管理模型').click();
  assert.equal(await page.locator('#ms-key').inputValue(), '');
  await byId('fetch-models').click();
  await page.getByText('已选 2 / 68').waitFor();
  await byId('model-options').getByRole('button', { name: names[0], exact: true }).click();
  assert.ok(await byId('save-models').isDisabled());
  await page.getByText(/已取消选择当前默认模型/).waitFor();
  await page.locator('#ms-default').selectOption(names[1]);
  await byId('model-options').getByRole('button', { name: names[0], exact: true }).click();
  await byId('save-models').click();
  await byId('model-editor').waitFor({ state: 'hidden' });
  await page.getByText('正在使用', { exact: true }).first().waitFor({timeout:30000});
  assert.equal((await llm('getState')).model.id, names[1]);
  assert.equal(encrypted(), ciphertext);
  console.log('PASS UI fetch 68, case-insensitive search, multiselect, detection, tests, edit, encrypted key reuse');
  const audit = await closeOffline(app); app = null;
  assert.ok(audit.localPi > 0);
  assert.equal(existsSync(denials), false);
  await launch();
  assert.equal((await llm('getState')).model.id, names[1]);
  async function chat(id, path, marker) {
    const before = requests.length;
    const session = await invoke('kernel', 'createSession', 'Local model check');
    const run = await invoke('kernel', 'startRun', { sessionId: session.id, content: 'Reply to the local test.' });
    // A completed run row precedes writing the assistant message and unlocking
    // the session. Do not change providers until the actual session is idle.
    const deadline = Date.now() + 20_000;
    let settled = false;
    while (Date.now() < deadline) {
      const runs = await invoke('kernel', 'listRuns', session.id);
      const result = runs.find(item => item.id === run.id);
      if (result && result.status !== 'running') {
        assert.equal(result.status, 'completed', 'Loopback run did not finish for ' + id + ' on ' + path + ': ' + result.error?.code);
        const { sessions } = await invoke('kernel', 'hydrate');
        if (sessions.some(item => item.id === session.id && item.status === 'idle' && item.messageCount >= 2)) {
          settled = true;
          break;
        }
      }
      await delay(150);
    }
    assert.ok(settled, 'Session did not persist the reply and return to idle');
    const messages = await invoke('kernel', 'getMessages', session.id);
    assert.ok(messages.some(m => m.role === 'assistant' && JSON.stringify(m).includes('LOCAL_OK')),
      'No reply for ' + id + ': ' + JSON.stringify(messages.at(-1))?.slice(0, 350));
    assert.ok(requests.slice(before).some(r => r.path === path && r.marker === marker
      && (r.model === id || r.path.includes('/' + id + ':'))), 'check request routing and headers for ' + id);
    console.log('PASS real Pi reply', id);
  }
  await chat(names[1], '/v1/chat/completions');
  await llm('setProviderEnabled', { name, enabled: false });
  assert.equal((await llm('getState')).model, undefined);
  assert.equal(encrypted(), ciphertext);
  await llm('setProviderEnabled', { name, enabled: true });
  assert.equal((await llm('getState')).model.id, names[1]);
  console.log('PASS Electron restart, real Pi streamed reply, disable/enable, preserved key');
  const variants = [
    ['mock-response', 'openai-responses', '/v1/responses'],
    ['mock-claude', 'anthropic-messages', '/v1/messages'],
    ['mock-gemini', 'google-generative-ai', '/v1beta/models/mock-gemini:streamGenerateContent'],
  ];
  const marker = 'test-custom-header';
  const config = (await llm('listCredentials')).find(c => c.provider === name).config;
  await llm('setCustomProvider', { ...config, headers: { 'x-qa-marker': marker },
    models: [...config.models, ...variants.map(([id, api]) => ({ id, name: id, api }))] });
  assert.equal(encrypted(), ciphertext);
  assert.ok(!readFileSync(join(profile, 'credentials.json'), 'utf8').includes(marker));
  assert.ok(!JSON.stringify(await llm('listCredentials')).includes(marker));
  assert.ok(!JSON.stringify(await llm('listModels')).includes(marker));
  for (const [modelId, , path] of variants) {
    const changed = await llm('setModel', { provider: name, modelId });
    assert.equal(changed.model.id, modelId);
    await chat(modelId, path, marker);
  }
  console.log('PASS per-model protocols, private custom headers');
  // With an existing default, a second provider should not take over.
  await byId('desktop-nav-settings').click();
  await page.getByRole('tab', { name: '模型服务' }).click();
  await page.getByText('正在使用', { exact: true }).first().waitFor();
  await byId('model-services').getByRole('button', { name: '模型', exact: true }).click();
  const picker = page.getByRole('menu');
  await page.waitForFunction(() => document.activeElement?.getAttribute('type') === 'search');
  const second = researchControls(app, page, output);
  await second.capture('picker');
  await page.keyboard.type('unmatched');
  await picker.getByText('没有匹配的模型').waitFor();
  await picker.getByRole('searchbox').fill('网关 gemini');
  assert.equal(await picker.getByRole('menuitem').count(), 1);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-model-id')), 'mock-gemini');
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.activeElement?.getAttribute('type') === 'search');
  await page.keyboard.press('Enter');
  await picker.waitFor({ state: 'hidden' });
  await byId('add-provider').click();
  await page.locator('#ms-url').fill(base + '/no-list');
  await page.locator('#ms-key').fill(key);
  const before = requests.length;
  await byId('fetch-models').click();
  const manual = page.getByLabel('输入模型 ID，多个用逗号或换行分隔');
  await manual.waitFor();
  await manual.fill('model-local，kimi-k3\nmodel-local');
  await button('加入已选').click();
  await page.getByText('已选 2 / 2').waitFor();
  assert.equal(await page.locator('#ms-default').inputValue(), '');
  await button('只看已选').click();
  await button('model-local').click();
  assert.equal(await byId('model-options').locator('button').count(), 1);
  assert.ok(requests.slice(before).every(r => r.method === 'GET'));
  await second.resize(1100, 720);
  await second.capture('manual');
  assert.ok(await byId('model-editor').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await byId('save-models').click();
  await byId('model-editor').waitFor({ state: 'hidden' });
  const added = page.locator('.ms-account').filter({ hasText: '/no-list' });
  await added.waitFor({ timeout: 30000 });
  assert.equal((await llm('getState')).model.id, 'mock-gemini');
  await added.getByRole('button', { name: '移除', exact: true }).click();
  assert.equal((await llm('listCredentials')).filter(info => info.custom).length, 2);
  await added.locator('.ms-ask').getByRole('button', { name: '移除', exact: true }).click();
  await added.waitFor({ state: 'hidden', timeout: 30000 });
  assert.equal((await llm('listCredentials')).filter(info => info.custom).length, 1);
  assert.equal((await llm('getState')).model.id, 'mock-gemini');
  assert.equal(encrypted(), ciphertext);
  console.log('PASS manual fallback, narrow display, two providers, same model ID, explicit removal');
} catch (error) {
  if (app && page && !page.isClosed()) {
    await researchControls(app, page, output).capture('failure').catch(() => {});
    console.log('Local fixture requests', requests.slice(-6));
    console.log('Fixture status', await page.locator('.ms-bad,.ms-ask').allTextContents());
  }
  throw error;
} finally {
  try {
    if (app) await closeOffline(app);
    assert.equal(existsSync(denials), false, 'Pi tried to contact a non-fixture endpoint');
  } finally {
    server.closeAllConnections(); server.close();
  }
}
