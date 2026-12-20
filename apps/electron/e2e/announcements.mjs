// Offline Electron acceptance, not a live-provider check. The test profile is
// empty, receives a single ephemeral marker and cannot contact either domain.
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';
import { writeFixtures } from './filings-fixtures.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT ?? 'artifacts/announcements');
mkdirSync(output, { recursive: true });
const symbol = '600519.SH';
const profile = testProfile();
const files = writeFixtures(join(dirname(profile), 'samples'));
const save = (name, data) => writeFileSync(join(output, name + '.json'), JSON.stringify(data, null, 2));

const marker = randomUUID();
const fileHash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const from = '2026-10-20';
const through = '2026-10-31';
const originalId = '9911000001';
const revisionId = '9911000002';
const lateId = '9911000003';
const repostId = '9911000004';
const layout = {};

// Test-only transport. No pass-through to Node fetch, Electron net or a server.
// The built application still owns consent, discovery, download, retries,
// filtering, parsing, storage, rendering and the real synchronisation clock.
async function installReplay(application) {
  const bytes = path => readFileSync(path).toString('base64');
  await application.evaluate(({ app, dialog }, input) => {
    if (app.getPath('userData') !== input.profile || process.env.TRAIL_OFFLINE_PROBE !== 'isolated'
      || !globalThis.offlineAudit) throw new Error('Not the isolated offline test profile');

    const requests = { confirmations: [], queries: [], downloads: [] };
    const started = Date.now();
    const scenario = globalThis.noticeReplay = { phase: 'locked', requests };
    const deny = () => {
      globalThis.offlineAudit.network++;
      throw new Error('Unexpected outbound request in offline replay');
    };
    const row = (id, date, title, time = '00:00:00') => [
      input.symbol, date.replaceAll('-', ''), '贵州茅台', '离线验收样例 · ' + title,
      id && 'https://static.cninfo.com.cn/finalpage/' + date + '/' + id + '.PDF', date + ' ' + time,
    ];
    const first = row(9911000001, '2026-10-30', '2026年半年度报告', '16:02:31');
    const revision = row(9911000002, '2026-10-31', '2026年半年度报告（更正后）', '09:35:00');
    const late = row(9911000003, '2026-10-26', '晚到公告');
    const repost = row(9911000004, '2026-10-31', '同源转载');
    const unsupported = row(null, '2026-10-31', '没有公开原文的公告');
    const disclosures = {
      directory: [first], first: [first], repeat: [first], interrupted: [first, revision], resumed: [first, revision],
      mixed: [first, revision, repost, late, unsupported], expired: [], renewed: [first],
    };
    const originals = new Map([
      [first[4], input.original], [revision[4], input.revision], [late[4], input.late], [repost[4], input.original],
    ]);
    dialog.showMessageBox = async (...args) => {
      const options = args.at(-1);
      const text = [options.message, options.detail].join(' ');
      const hosted = scenario.phase === 'first' || scenario.phase === 'renewed';
      if (![input.symbol, 'anns_d', 'api.tushare.pro', input.from, input.through]
        .every(value => text.includes(value)) || text.includes(input.marker) || options.cancelId !== 0
        || options.defaultId !== 0 || text.includes('static.cninfo.com.cn') !== hosted) return deny();
      const accepted = scenario.phase === 'directory' || hosted;
      requests.confirmations.push(accepted);
      return { response: accepted ? 1 : 0 };
    };

    globalThis.fetch = async (url, options = {}) => {
      const phase = scenario.phase;
      const source = String(url);
      if (!Object.hasOwn(disclosures, phase) || options.redirect !== 'manual' || options.credentials !== 'omit') return deny();
      if (source === 'https://api.tushare.pro') {
        const body = JSON.parse(options.body);
        const fields = 'ts_code,ann_date,name,title,url,rec_time';
        const query = body.params;
        if (options.method !== 'POST' || body.api_name !== 'anns_d' || body.token !== input.marker
          || body.fields !== fields || Object.keys(body).sort().join() !== 'api_name,fields,params,token'
          || Object.keys(query).sort().join() !== 'end_date,start_date,ts_code' || query.ts_code !== input.symbol
          || !['20261020', '20261024'].includes(query.start_date) || query.end_date !== '20261031') return deny();
        requests.queries.push({ phase, elapsedMs: Date.now() - started, ...query });
        if (phase === 'expired') return Response.json({ code: -2001, msg: 'token 无效' });
        return Response.json({ code: 0, data: { fields: fields.split(','), items: disclosures[phase] } });
      }
      const headers = new Headers(options.headers);
      if (phase === 'directory' || !originals.has(source) || !disclosures[phase].some(row => row[4] === source)
        || (options.method ?? 'GET') !== 'GET' || options.body
        || headers.has('cookie') || headers.has('authorization') || JSON.stringify([...headers]).includes(input.marker)) return deny();
      const data = Buffer.from(originals.get(source), 'base64');
      const range = headers.get('range');
      const offset = Math.floor(data.length / 2);
      requests.downloads.push({ phase, id: source.split('/').at(-1), range });
      const base = { 'Content-Type': 'application/pdf', 'Content-Length': String(data.length), ETag: '"v1"' };
      if (phase === 'interrupted' && source === revision[4] && !range) {
        let sent = false;
        return new Response(new ReadableStream({
          pull(controller) {
            if (sent) return controller.error(new TypeError('Offline replay: connection lost'));
            controller.enqueue(data.subarray(0, offset));
            sent = true;
          },
        }, { highWaterMark: 0 }), { headers: base });
      }
      if (phase === 'resumed' && source === revision[4]) {
        if (range !== 'bytes=' + offset + '-' || headers.get('if-range') !== '"v1"') return deny();
        return new Response(data.subarray(offset), { status: 206, headers: {
          ...base, 'Content-Length': String(data.length - offset),
          'Content-Range': 'bytes ' + offset + '-' + (data.length - 1) + '/' + data.length,
        } });
      }
      if (range) return deny();
      return new Response(data, { headers: base });
    };
  }, { symbol, profile, marker, from, through, original: bytes(files.original), revision: bytes(files.revision), late: bytes(files.gap) });
}


const { application, page } = await launchOffline(profile);
const { resize, capture } = researchControls(application, page, output);
const id = key => page.getByTestId(key);
const ann = key => id('announcement-' + key);
const item = key => page.locator('[data-testid=announcement-item][data-id="' + key + '"]');
const status = state => page.locator('[data-testid=announcement-status][data-symbol="' + symbol + '"][data-state="' + state + '"]');
const phase = value => application.evaluate((_, phase) => { globalThis.noticeReplay.phase = phase; }, value);
const audit = () => application.evaluate(() => globalThis.noticeReplay?.requests);
const errors = [];
page.on('pageerror', error => errors.push(error.message));

async function invoke(api, input, denied) {
  const response = await page.evaluate(([api, cmd]) => window.electronAPI[api].command(cmd), [api, input]);
  assert.ok(!JSON.stringify(response).includes(marker), 'credential returned by IPC');
  if (denied) {
    assert.equal(response.ok, false);
    assert.equal(response.error.code, denied);
    return;
  }
  assert.equal(response.ok, true, response.error?.code);
  return response.data;
}

async function connection(method, value) {
  const response = await page.evaluate(([method, value]) => window.electronAPI.tushare[method](value), [method, value]);
  assert.equal(response.ok, true, response.error?.code);
  return response.data;
}

const current = () => invoke('announcements', { action: 'status', symbol });
const documents = async () => (await invoke('filings', { action: 'list', symbol })).documents;
const noAccess = (ticker = symbol) => invoke('announcements', { action: 'refresh', symbol: ticker }, 'PERMISSION_DENIED');

async function shot(file) {
  await capture(file);
  const metrics = await page.evaluate(() => {
    const overflow = [];
    for (const el of document.querySelectorAll('body, .td-main, .td-scroll, [data-testid=announcements], [data-testid=announcement-item], [role=dialog], .tf-preview, .tf-index, .tf-viewer')) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) overflow.push(el.className || el.tagName);
    }
    return { width: innerWidth, height: innerHeight, dark: document.documentElement.classList.contains('dark'), overflow };
  });
  layout[file] = metrics;
  save('layout', layout);
  assert.deepEqual(metrics.overflow, [], file + ' horizontal overflow');
  assert.equal(await id('error-boundary-fallback').count(), 0);
}

async function navigate(route, state) {
  await id('desktop-nav-' + route).click();
  await ann('symbol').waitFor();
  if (await ann('symbol').inputValue() !== symbol) {
    await ann('symbol').fill(symbol);
    await ann('symbol').press('Enter');
  }
  await status(state).waitFor();
}

async function configure() {
  if (!await ann('source').isVisible()) await ann('configure').click();
  assert.ok(await ann('source').evaluate(el => el instanceof HTMLInputElement && el.readOnly));
  assert.equal(await ann('source').getAttribute('data-source'), 'tushare');
  assert.equal(await ann('connection').count(), 1);
  assert.equal(await ann('connection').getAttribute('data-source'), 'tushare');
  assert.ok(!await ann('hosted-pdf').isChecked());
  await ann('from').fill(from);
  await ann('through').fill(through);
  assert.ok(await ann('enable').isDisabled());
}

let lastFinished = 0;
async function sync(stage, expectedError) {
  const enable = stage === 'directory' || stage === 'first' || stage === 'renewed';
  const previous = await current();
  await delay(Math.max(0, lastFinished + 10_150 - Date.now()));
  await phase(stage);
  if (enable) {
    if (stage !== 'directory') await ann('hosted-pdf').check();
    await ann('consent').check();
    if (stage === 'first') await shot('10-pdf-consent');
  }
  await ann(enable ? 'enable' : 'refresh').click();
  const deadline = Date.now() + 45_000;
  let result;
  do {
    assert.ok(Date.now() < deadline, 'No result for ' + stage + ' (' + result?.state + ', ' + result?.error + ')');
    await delay(160);
    result = await current();
  } while (result.state === 'syncing' || (result.lastSuccess === previous.lastSuccess && result.error === previous.error));
  lastFinished = Date.now();
  assert.equal(result.error, expectedError);
  assert.equal(result.state, expectedError ? 'error' : 'idle');
  await status(result.state).waitFor();
  if (expectedError) await page.locator('[data-testid=announcement-error][data-code="' + expectedError + '"]').waitFor();
  assert.ok(!JSON.stringify(result).includes('https://'), 'raw URL exposed to the renderer');
  console.log('Replay', stage, result.state, result.error ?? '', 'added', result.added, 'duplicates', result.duplicates);
  return result;
}

async function openSource(button, documentId, amount) {
  await button.click();
  await page.locator('[data-testid=filing-viewer][data-document-id="' + documentId + '"]').waitFor();
  await page.locator('[data-testid=filing-canvas][data-ready=true]').waitFor();
  await id('filing-next').click();
  await page.locator('[data-testid=filing-canvas][data-page="2"][data-ready=true]').waitFor();
  await id('filing-segment').filter({ hasText: amount }).click();
  await id('filing-highlight').waitFor();
  assert.equal(await id('filing-location').locator('p').innerText(), amount);
  // Verify the automatic scroll, without scrolling the viewer from the test.
  await page.waitForFunction(() => {
    const mark = document.querySelector('[data-testid="filing-highlight"]');
    if (!mark) return false;
    const box = mark.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return hit?.closest('[data-testid="filing-paper"]') === mark.parentElement;
  });
}


try {
  await installReplay(application);
  await resize(1536, 960);
  await id('enable-trail-desktop').waitFor();
  if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
  await id('enable-trail-desktop').click();
  await navigate('thesis', 'off');
  await configure();
  assert.deepEqual((await current()).connections, { tushare: 'missing' });
  assert.ok(await ann('consent').isDisabled() && await ann('hosted-pdf').isDisabled());
  await noAccess();
  await shot('10-no-connection');

  // A blank test watchlist keeps the independent 30-second quote poller out
  // of this test. The transport rejects non-announcement requests regardless.
  await page.locator('.td-watch-row button.td-icon').evaluateAll(nodes => nodes.forEach(button => button.click()));
  assert.equal(await page.locator('.td-watch-row').count(), 0);
  await connection('setToken', marker);
  assert.equal((await current()).connections.tushare, 'disabled');
  await connection('setEnabled', true);
  await navigate('archive', 'off');
  await navigate('thesis', 'off');
  await configure();
  assert.equal((await current()).connections.tushare, 'ready');
  const invalidGrant = { action: 'enable', symbol, source: 'tushare', from, through, consent: true };
  await invoke('announcements', invalidGrant, 'INVALID_INPUT'); // missing explicit hosted PDF decision
  await invoke('announcements', { ...invalidGrant, source: 'other', allowHostedPdf: false }, 'INVALID_INPUT');
  await ann('consent').check();
  await ann('hosted-pdf').check();
  assert.ok(!await ann('consent').isChecked() && await ann('enable').isDisabled());
  await ann('consent').check();
  await ann('through').fill('2026-10-30');
  assert.ok(!await ann('consent').isChecked() && !await ann('hosted-pdf').isChecked());
  await ann('through').fill(through);
  await ann('consent').check();
  await shot('10-authorization');
  await ann('enable').click();
  await page.locator('[data-testid=announcement-error][data-code=PERMISSION_DENIED]').waitFor();
  await noAccess();
  assert.ok(!await ann('consent').isChecked() && !await ann('hosted-pdf').isChecked());
  await shot('10-declined');
  assert.deepEqual(await audit(), { confirmations: [false], queries: [], downloads: [] });

  // A directory-only grant must not fetch any hosted original. Later explicit
  // consent must backfill that very same notice rather than skip or duplicate it.
  const directory = await sync('directory');
  assert.equal(directory.allowHostedPdf, false);
  assert.equal(directory.added, 0);
  assert.equal(directory.source, 'tushare');
  assert.equal(directory.items.length, 1);
  assert.equal(directory.items[0].id, originalId);
  assert.equal(directory.items[0].state, 'link_only');
  assert.ok(!directory.items[0].documentId);
  assert.deepEqual(await documents(), []);
  assert.equal((await audit()).downloads.length, 0);
  assert.equal(await status('idle').getAttribute('data-allow-hosted-pdf'), 'false');
  assert.equal(await item(originalId).getByTestId('announcement-open').count(), 0);
  await shot('10-directory-only');
  await phase('locked');
  await ann('revoke').click();
  await status('off').waitFor();
  await noAccess();
  await configure();
  const first = await sync('first');
  assert.equal(first.allowHostedPdf, true);
  assert.equal(first.source, 'tushare');
  assert.equal(await status('idle').getAttribute('data-allow-hosted-pdf'), 'true');
  assert.ok(first.enabled && first.nextRun > Date.now());
  assert.deepEqual(first.enabledSymbols, [symbol]);
  assert.deepEqual([first.added, first.duplicates, first.items.length], [1, 0, 1]);
  const [original] = first.items;
  assert.equal(original.id, originalId);
  assert.equal(original.published, '2026-10-30T16:02:31');
  await invoke('announcements', { action: 'refresh', symbol }, 'RATE_LIMITED');
  await noAccess('300750.SZ');
  const [doc] = await documents();
  assert.equal(original.documentId, doc.id);
  assert.equal(doc.period, '2026-06-30');
  assert.equal(doc.access, 'local-only');
  assert.equal(doc.source, 'tushare');
  assert.equal(doc.announcementId, originalId);
  assert.equal(doc.hash, fileHash(files.original));
  await item(originalId).waitFor();
  await shot('10-first-sync');
  const repeat = await sync('repeat');
  assert.deepEqual([repeat.added, repeat.duplicates, repeat.items.length], [0, 1, 1]);
  assert.deepEqual(await documents(), [doc]);
  assert.equal((await audit()).downloads.length, 1);
  await shot('10-no-duplicates');

  const failure = await sync('interrupted', 'NETWORK_ERROR');
  assert.equal(failure.lastSuccess, repeat.lastSuccess);
  assert.equal(failure.items.find(entry => entry.id === revisionId).state, 'failed');
  assert.deepEqual(await documents(), [doc]);
  const partialDir = join(profile, 'announcements', symbol + '.partial');
  const partial = readdirSync(partialDir).find(name => name.endsWith('.part'));
  assert.ok(partial);
  const revisedBytes = readFileSync(files.revision);
  const offset = Math.floor(revisedBytes.length / 2);
  assert.deepEqual(readFileSync(join(partialDir, partial)), revisedBytes.subarray(0, offset));
  await shot('10-interrupted');
  const resumed = await sync('resumed');
  assert.equal(resumed.added, 1);
  const revision = resumed.items.find(entry => entry.id === revisionId);
  assert.equal(revision.previousId, doc.id);
  assert.notEqual(revision.documentId, doc.id);
  assert.equal((await documents()).find(d => d.id === revision.documentId).hash, fileHash(files.revision));
  assert.equal((await audit()).downloads.at(-1).range, 'bytes=' + offset + '-');
  await shot('10-resumed');

  const mixed = await sync('mixed');
  assert.deepEqual([mixed.added, mixed.duplicates], [1, 3]);
  assert.equal(mixed.items.find(x => x.id === lateId).published, '2026-10-26');
  assert.equal(mixed.items.filter(x => x.documentId === doc.id).length, 1);
  assert.equal(mixed.items.some(x => x.id === repostId), false);
  assert.ok((await audit()).downloads.some(x => x.id === repostId + '.PDF'));
  assert.equal(mixed.items.filter(x => x.state === 'unsupported').length, 1);
  assert.equal((await documents()).length, 3);
  await shot('10-late-reposted');
  await navigate('archive', 'idle');
  const newCard = item(revisionId);
  assert.equal(await newCard.getAttribute('data-previous-id'), doc.id);
  assert.equal(await page.locator('[data-testid=announcement-item][data-state=unsupported] button').count(), 0);
  await shot('14-archive');
  await openSource(newCard.getByTestId('announcement-open'), revision.documentId, '13888');
  await shot('21-revision');
  await id('filing-viewer-close').click();
  await openSource(newCard.getByTestId('announcement-previous'), doc.id, '12345');
  await shot('21-previous');
  await id('filing-viewer-close').click();
  await id('workspace-theme-toggle').click();
  await resize(900, 700);
  await shot('14-dark-narrow');
  assert.ok(layout['14-dark-narrow'].dark);
  await openSource(newCard.getByTestId('announcement-open'), revision.documentId, '13888');
  await page.getByRole('dialog').getByTestId('filing-viewer').waitFor();
  await shot('21-dark-narrow');
  await id('filing-viewer-close').click();
  await navigate('thesis', 'idle');
  await shot('10-dark-narrow');
  await resize(1536, 960);
  await id('workspace-theme-toggle').click();

  const expired = await sync('expired', 'AUTH_EXPIRED');
  assert.equal(expired.enabled, false);
  await noAccess();
  await shot('10-expired');
  await configure();
  await sync('renewed');
  await phase('revoked');
  await ann('revoke').click();
  await status('off').waitFor();
  await noAccess();
  const off = await current();
  assert.ok(!off.enabled && !off.nextRun);
  assert.deepEqual(off.enabledSymbols, []);
  await shot('10-revoked');
  await connection('setToken', null);
  assert.equal((await current()).connections.tushare, 'missing');
  await noAccess();

  // The user may still review an already retained local copy after stopping.
  await id('desktop-nav-entry').click();
  await id('entry-ticker').fill(symbol);
  await id('entry-question').fill('验收样例中的合同负债有什么变化？');
  await id('entry-attachment').click();
  await id('entry-filings').click();
  const retained = page.locator('[data-testid=filing-document][data-document-id="' + doc.id + '"]');
  await retained.getByTestId('filing-open').click();
  await id('filing-page').fill('2');
  await id('filing-page').press('Enter');
  const passage = id('filing-segment').filter({ hasText: '经销商预收款' });
  await passage.click();
  const segmentId = await passage.getAttribute('data-segment-id');
  await id('filing-toggle').click();
  await id('filing-close').click();
  await id('entry-options').click();
  await id('entry-strategy').selectOption('value');
  await id('entry-submit').click();
  await id('plan-start').click();
  await id('report-filing-ref').waitFor({ timeout: 45000 });
  assert.equal(await id('report-filing-ref').getAttribute('data-document-id'), doc.id);
  assert.equal(await id('report-filing-ref').getAttribute('data-segment-id'), segmentId);
  await id('report-filing-ref').click();
  await page.locator('[data-testid=filing-highlight][data-page="2"]').waitFor();
  assert.match(await id('filing-location').innerText(), /经销商预收款/);
  await shot('21-offline-reference');

  const requests = await audit();
  assert.deepEqual(requests.confirmations, [false, true, true, true]);
  assert.deepEqual(requests.queries.map(q => q.phase),
    ['directory', 'first', 'repeat', 'interrupted', 'resumed', 'mixed', 'expired', 'renewed']);
  assert.equal(requests.queries[0].start_date, '20261020');
  assert.equal(requests.queries[1].start_date, '20261020');
  assert.equal(requests.queries[2].start_date, '20261024');
  for (let i = 1; i < requests.queries.length; i++) {
    assert.ok(requests.queries[i].elapsedMs - requests.queries[i - 1].elapsedMs >= 10_000);
  }
  assert.deepEqual(requests.downloads.map(d => d.phase), ['first', 'interrupted', 'resumed', 'mixed', 'mixed']);
  assert.deepEqual(errors, []);
  console.log('PASS offline Tushare replay only: separate hosted PDF consent, de-duplication, Range, expiry and revocation');
} catch (error) {
  await capture('failure').catch(() => {});
  throw error;
} finally {
  save('replay', (await audit()) ?? {});
  save('audit', await closeOffline(application));
}
