// Run against a built desktop with TRAIL_FILING_ORIGINALS pointing at the two
// approved disclosures and TRAIL_TEST_OUTPUT outside the checkout. Only native
// dialog answers and the offline market CLI are controlled by this test.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { closeOffline, launchOffline, researchControls, testProfile } from './offline-harness.mjs';
import { writeFixtures, writeScan } from './filings-fixtures.mjs';

assert.ok(process.env.TRAIL_FILING_ORIGINALS, 'Set TRAIL_FILING_ORIGINALS to the approved local disclosure directory');
assert.ok(process.env.TRAIL_TEST_OUTPUT, 'Set TRAIL_TEST_OUTPUT to the evidence directory outside the checkout');
const output = resolve(process.env.TRAIL_TEST_OUTPUT);
mkdirSync(output, { recursive: true });
const symbol = '600519.SH';
const question = '财报中的合同负债和营业收入有什么变化？';
const save = (name, data) => writeFileSync(join(output, name + '.json'), JSON.stringify(data, null, 2));
const digest = data => createHash('sha256').update(data).digest('hex');
const fileHash = file => digest(readFileSync(file));
// Expected hashes and text centres are independently derived from the original
// files. Do not paste excerpts or amounts into this checkout.
const financials = [
  {
    quarter: 'Q1', period: '2026-03-31', published: '2026-04-25',
    centres: { 1: [.47, .742], 3: [.48, .23], 7: [.58, .10] },
    hash: 'ca10d0e4fb3a1e4e9f258c04fc4c62000968f337a9b0bf6f714d4f153536d363',
    revenue: '793e993c7553edd3b4e469751f4827c9c07d0cc07f7a71ae8121f693676f3a4c',
    liabilities: '07b55a0bfb330c9e25c621d763458fb71965a6ac30d820006fc0c96d572a8744',
  },
  {
    quarter: 'Q3', period: '2026-09-30', published: '2026-10-31',
    centres: { 1: [.41, .77], 3: [.43, .40], 7: [.60, .18] },
    hash: '96ba51ebf414f841bce79b3ba019927df2f795142392e12e96a9d559e96ebb9b',
    revenue: '45269f9915ce6a19b6a27d15179c7db6eb7214a801deaa75ce1a247b7ecaa3ad',
    liabilities: 'db9e1264c8a27cbec99eadcd22ba565f6ea16b88381f374233cfc1f41b9b2696',
  },
];
for (const item of financials) {
  item.path = resolve(process.env.TRAIL_FILING_ORIGINALS, '600519-2026-' + item.quarter + '.pdf');
  assert.equal(fileHash(item.path), item.hash, 'unexpected original ' + item.quarter);
}

const profile = testProfile();
const layout = {};
const evidence = [];
const ref = (doc, segment) => ({ documentId: doc.id, segmentId: segment.id });
const references = evidence => evidence.map(({ doc, segment }) => ref(doc, segment));
const at = (key, attrs) => '[data-testid="' + key + '"]' +
  Object.entries(attrs).map(([k, v]) => '[data-' + k + '="' + v + '"]').join('');

async function session(name, dir, test) {
  const { application, page } = await launchOffline(dir);
  const { capture, resize, research } = researchControls(application, page, output);
  const id = key => page.getByTestId(key);
  const locate = (key, attrs) => page.locator(at(key, attrs));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  async function shot(file) {
    await capture(file);
    const metrics = await page.evaluate(() => {
      const overflow = [];
      for (const el of document.querySelectorAll('body, .td-main, .td-rail, .td-scroll, [role=dialog], .tf-preview, .tf-index')) {
        if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) overflow.push(el.className || el.tagName);
      }
      return { width: innerWidth, height: innerHeight, dark: document.documentElement.classList.contains('dark'), overflow };
    });
    layout[file] = metrics;
    save('layout', layout);
    assert.deepEqual(metrics.overflow, [], file + ' horizontal overflow');
    assert.equal(await id('error-boundary-fallback').count(), 0);
  }

  async function command(input, negative = false) {
    const result = await page.evaluate(data => window.electronAPI.filings.command(data), input);
    assert.equal(result.ok, !negative, input.action + ' ' + (result.error?.code ?? 'unexpected success'));
    if (negative) {
      assert.equal(result.data, undefined);
      return result.error.code;
    }
    return result.data;
  }

  const list = () => command({ action: 'list', symbol });
  const open = (doc, scope = {}, negative) => command({ action: 'open', symbol, documentId: doc.id, ...scope }, negative);
  const card = doc => locate('filing-document', { 'document-id': doc.id });
  const ticket = path => locate('filing-ticket', { name: basename(path) });

  // Return only the user choice. The product still owns path validation,
  // tickets, local copying, PDF.js parsing, storage and rendering.
  async function pick(...files) {
    await application.evaluate(({ dialog }, paths) => {
      const original = dialog.showOpenDialog;
      dialog.showOpenDialog = async (...args) => {
        dialog.showOpenDialog = original;
        const { filters, properties } = args.at(-1);
        if (!filters?.some(f => f.extensions.includes('pdf')) || !properties.includes('multiSelections')) {
          throw new Error('Expected a multiple PDF picker');
        }
        return { canceled: paths.length === 0, filePaths: paths };
      };
    }, files);
    await id('filing-pick').click();
    for (const path of files) await ticket(path).waitFor();
  }

  async function drop(target, path, accept) {
    await application.evaluate(({ dialog }, consent) => {
      const original = dialog.showMessageBox;
      globalThis.dropConfirmed = false;
      dialog.showMessageBox = async () => {
        dialog.showMessageBox = original;
        globalThis.dropConfirmed = true;
        return { response: consent ? 1 : 0 };
      };
    }, accept);
    // CDP supplies a disk-backed File, so Electron must resolve it via webUtils.
    await target.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await target.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    try {
      for (const type of ['dragEnter', 'dragOver', 'drop']) {
        await cdp.send('Input.dispatchDragEvent', {
          type, x: x + width / 2, y: y + height / 2,
          data: { items: [], files: [path], dragOperationsMask: 1 },
        });
      }
    } finally {
      await cdp.detach();
    }
    await page.locator('[data-testid="filing-pick"]:enabled').waitFor();
    assert.equal(await application.evaluate(() => globalThis.dropConfirmed), true);
    if (accept) await ticket(path).waitFor();
    else assert.equal(await ticket(path).count(), 0);
  }

  async function submit(path, metadata, state = 'ready') {
    const { period, published } = metadata;
    const row = ticket(path);
    const field = name => row.getByTestId('filing-' + name);
    assert.equal(await field('import').isDisabled(), true);
    await field('symbol').fill(symbol);
    await field('disclosure').fill(published.slice(0, 10));
    if (published.includes('T')) await field('time').fill(published.slice(11));
    await field('period').fill(period);
    assert.equal(await field('import').isDisabled(), true);
    await field('consent').check();
    const previous = (await list()).jobs.map(job => job.id);
    const fresh = page.locator('[data-testid="filing-job"]' + previous.map(id => ':not([data-job-id="' + id + '"])').join(''));
    if (state === 'cancelled') {
      // Activate the real cancel button on the first nonzero progress update.
      // A hidden Electron window can wait a second between animation frames.
      await id('filing-manager').evaluate(root => {
        const observer = new MutationObserver(() => {
          const bar = root.querySelector('progress');
          if (!bar?.value || bar.value === bar.max) return;
          const cancel = bar.closest('[data-job-id]').querySelector('[data-testid="filing-cancel"]:enabled');
          if (cancel) { observer.disconnect(); cancel.click(); }
        });
        observer.observe(root, { attributes: true, childList: true, subtree: true });
      });
    }
    await field('import').click();
    await row.waitFor({ state: 'detached' });
    const jobId = await fresh.getAttribute('data-job-id');
    await locate('filing-job', { 'job-id': jobId, state }).waitFor({ timeout: 45000 });
    const { documents, jobs } = await list();
    const job = jobs.find(j => j.id === jobId);
    assert.equal(job.state, state);
    console.log(name, basename(path), state, job.page, job.total);
    if (state !== 'ready') return job;
    const doc = documents.find(d => d.id === job.documentId);
    assert.ok(doc && doc.segmentCount >= 0);
    assert.equal(doc.hash, fileHash(path));
    assert.equal(doc.symbol, symbol);
    assert.equal(doc.period, period);
    assert.equal(doc.published, published);
    assert.equal(doc.source, 'local');
    assert.equal(doc.access, 'local-only');
    assert.equal(job.page, doc.pageCount);
    assert.equal(job.total, doc.pageCount);
    await card(doc).waitFor();
    return doc;
  }

  const canvas = pageNo => locate('filing-canvas', { page: pageNo, ready: true });
  async function turn(pageNo) {
    await id('filing-page').fill(String(pageNo));
    await id('filing-page').press('Enter');
    await canvas(pageNo).waitFor();
  }

  async function verify({ doc, segment }) {
    const { page: number, bounds } = segment;
    await locate('filing-viewer', { 'document-id': doc.id, 'segment-id': segment.id }).waitFor();
    await canvas(number).waitFor();
    const highlight = locate('filing-highlight', { page: number });
    await highlight.waitFor();
    assert.equal(await id('filing-location').locator('p').textContent(), segment.text);
    const measured = await highlight.evaluate(el => {
      const canvas = el.parentElement.querySelector('canvas');
      const box = el.getBoundingClientRect();
      const paper = canvas.getBoundingClientRect();
      const x = (box.x - paper.x) / paper.width;
      const y = (box.y - paper.y) / paper.height;
      const width = box.width / paper.width;
      const height = box.height / paper.height;
      const { data } = canvas.getContext('2d').getImageData(
        x * canvas.width, y * canvas.height, width * canvas.width, height * canvas.height);
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 160 && data[i + 3]) ink++;
      return { x, y, width, height, ink };
    });
    for (const field of ['x', 'y', 'width', 'height']) {
      assert.ok(Math.abs(measured[field] - bounds[field]) < .006, 'misaligned highlight: ' + field);
    }
    assert.ok(measured.ink > 60, 'empty page under highlight');
  }

  async function select(doc, segment) {
    const option = locate('filing-segment', { 'segment-id': segment.id, kind: segment.kind });
    await option.click();
    await verify({ doc, segment });
    const button = id('filing-toggle');
    assert.equal(await button.getAttribute('aria-pressed'), 'false');
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
  }

  async function manager() {
    await id('entry-ticker').fill(symbol);
    await id('entry-question').fill(question);
    await id('entry-attachment').click();
    await id('entry-filings').click();
    await id('filing-pick').waitFor();
  }

  async function reportPage({ doc, segment }) {
    await locate('report-filing-ref', { 'document-id': doc.id, 'segment-id': segment.id }).click();
  }

  try {
    await resize(1536, 960);
    if (name === 'originals' || name === 'exceptions') {
      await id('enable-trail-desktop').waitFor();
      if (await page.locator('html.dark').count()) await id('workspace-theme-toggle').click();
      await id('enable-trail-desktop').click();
    }
    await id('desktop-nav-entry').click();
    await id('entry-question').waitFor();
    await test({ id, page, resize, research, locate, shot, list, open, card, pick, drop, submit, turn,
      canvas, select, verify, manager, reportPage });
    assert.deepEqual(errors, []);
  } catch (error) {
    await capture('failure-' + name).catch(() => {});
    throw error;
  } finally {
    save('audit-' + name, await closeOffline(application));
  }
}

let reportId;
await session('originals', profile, async ({
  id, page, research, locate, shot, manager, list, open, card, pick, submit, turn, canvas, select, verify, reportPage,
}) => {
  await manager();
  await pick();
  assert.equal(await id('filing-ticket').count(), 0);
  await pick(...financials.map(item => item.path));
  await shot('02-local-authorization');
  for (const item of financials) {
    const doc = await submit(item.path, item);
    assert.equal(doc.pageCount, 12);
    // A publication date with day precision is not yet available that afternoon.
    const cutoffMs = Date.parse(item.published + 'T15:00+08:00');
    await open(doc, { cutoffMs, includeBytes: true }, true);
    await open(doc, { symbol: '000001.SZ', includeBytes: true }, true);
    const full = await open(doc, { includeBytes: true });
    assert.equal(digest(Buffer.from(full.bytes)), doc.hash);
    await card(doc).getByTestId('filing-open').click();
    await canvas(1).waitFor();
    if (item.quarter === 'Q1') {
      await id('filing-next').click();
      await canvas(2).waitFor();
      await id('filing-prev').click();
      await canvas(1).waitFor();
    }
    for (const pageNo of [1, 3, 7]) {
      if (pageNo !== 1) await turn(pageNo);
      const { segments } = await open(doc, { page: pageNo });
      const amount = pageNo === 1 ? item.revenue : item.liabilities;
      const segment = segments.find(s => pageNo === 3
        ? s.text.replace(/\s/g, '').includes('营销平台')
        : digest(s.text.replace(/[\s,]/g, '')) === amount);
      assert.ok(segment, item.quarter + ' page ' + pageNo + ' expected passage or amount not found');
      assert.equal(segment.page, pageNo);
      assert.equal(segment.printedPage, pageNo);
      assert.equal(segment.kind, pageNo === 3 ? 'paragraph' : 'cell');
      assert.ok(segment.paragraph > 0);
      const { x, y, width, height } = segment.bounds;
      const [cx, cy] = item.centres[pageNo];
      assert.ok(Math.abs(x + width / 2 - cx) < .02 && Math.abs(y + height / 2 - cy) < .009);
      if (pageNo !== 3) {
        assert.equal(segment.column, 2);
        assert.equal(segment.unit, '元');
        const row = segments.find(s => s.table === segment.table && s.row === segment.row && s.column === 1);
        assert.equal(row?.text.replace(/\s/g, ''), pageNo === 1 ? '营业收入' : '合同负债');
      } else {
        await id('filing-search').fill(segment.text.slice(0, 9));
        assert.equal(await id('filing-segment').count(), 1);
      }
      await select(doc, segment);
      evidence.push({ doc, segment });
      await shot('02-' + item.quarter + '-page-' + pageNo);
    }
    await id('filing-back').click();
    await card(doc).waitFor();
  }
  await pick(financials[0].path);
  const duplicate = await submit(financials[0].path, financials[0], 'duplicate');
  assert.equal(duplicate.documentId, evidence[0].doc.id);
  assert.equal((await list()).documents.length, 2);
  await shot('02-deduplicated');
  await id('filing-close').click();
  await id('entry-filing-ref').locator('b').nth(5).waitFor();
  assert.ok(await id('entry-assistant').isDisabled());
  await shot('02-entry');
  await id('entry-options').click();
  await id('entry-strategy').selectOption('value');
  await id('entry-submit').click();
  await id('plan-filing-refs').getByTestId('plan-filing-ref').locator('b').nth(5).waitFor();
  await shot('03-plan');
  await id('plan-start').click();
  await id('report-evidence').waitFor({ timeout: 45000 });
  reportId = await id('research-report').getAttribute('data-report-id');
  const report = await research('getReport', { reportId });
  assert.equal(report.symbol, symbol);
  assert.equal(report.runStatus, 'completed');
  assert.deepEqual(report.plan.request.filingRefs, references(evidence));
  for (const { doc, segment } of evidence) {
    for (const forbidden of [segment.text, doc.name, process.env.TRAIL_FILING_ORIGINALS]) {
      assert.ok(!JSON.stringify(report).includes(forbidden), 'report persisted more than reference IDs');
    }
  }
  await id('report-filing-ref').locator('b').nth(5).waitFor();
  assert.equal(await id('report-filing-ref').count(), 6);
  for (const entry of evidence) {
    await reportPage(entry);
    await verify(entry);
    await shot('07-' + entry.doc.period + '-page-' + entry.segment.page);
    if (entry === evidence[0]) {
      await id('filing-zoom').click();
      const enlarged = page.getByRole('dialog');
      await enlarged.locator(at('filing-canvas', { page: 1, ready: true })).waitFor();
      await enlarged.getByTestId('filing-highlight').waitFor();
      await page.waitForFunction(() => {
        const popup = document.querySelector('[role="dialog"]');
        const area = popup.getBoundingClientRect();
        const target = popup.querySelector('[data-testid="filing-highlight"]').getBoundingClientRect();
        return area.top <= target.top && target.bottom <= area.bottom;
      });
      await shot('07-original-expanded');
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
    }
    await id('filing-viewer-close').click();
  }
  save('originals', evidence.map(({ doc, segment }) => ({
    ...ref(doc, segment), period: doc.period, published: doc.published, hash: doc.hash,
    page: segment.page, printedPage: segment.printedPage, kind: segment.kind, paragraph: segment.paragraph,
    table: segment.table, row: segment.row, column: segment.column, unit: segment.unit, bounds: segment.bounds,
  })));
});

const deleted = evidence[0];
const survivor = evidence.at(-1);
const sourceFolder = join(profile, 'filings', deleted.doc.id);
await session('restart', profile, async ({ id, manager, list, open, card, verify, reportPage, shot }) => {
  await id('entry-open-' + reportId).click();
  await reportPage(deleted);
  await verify(deleted);
  await shot('07-restarted');
  await id('filing-viewer-close').click();
  await id('desktop-nav-entry').click();
  await manager();
  assert.equal((await list()).documents.length, 2);
  assert.equal(fileHash(join(sourceFolder, 'raw.pdf')), deleted.doc.hash);
  await card(deleted.doc).getByTestId('filing-delete').click();
  await shot('02-confirm-delete');
  await id('filing-confirm-delete').click();
  await card(deleted.doc).waitFor({ state: 'detached' });
  assert.equal(existsSync(sourceFolder), false);
  assert.equal(fileHash(financials[0].path), deleted.doc.hash);
  assert.equal(await open(deleted.doc, { includeBytes: true }, true), 'FILING_NOT_FOUND');
});

await session('after-delete', profile, async ({ id, locate, resize, list, open, shot, verify, reportPage }) => {
  assert.deepEqual((await list()).documents.map(d => d.id), [survivor.doc.id]);
  assert.equal(await open(deleted.doc, { segmentId: deleted.segment.id, includeBytes: true }, true), 'FILING_NOT_FOUND');
  await id('entry-open-' + reportId).click();
  const missing = locate('report-filing-ref', { 'document-id': deleted.doc.id, 'segment-id': deleted.segment.id });
  await missing.getByTestId('filing-unavailable').waitFor();
  assert.ok(await missing.isDisabled());
  await id('filing-unavailable').nth(2).waitFor();
  assert.equal(await id('filing-unavailable').count(), 3);
  assert.equal(await id('filing-canvas').count(), 0);
  assert.equal(await id('filing-location').count(), 0);
  await shot('07-deleted-reference');
  await id('workspace-theme-toggle').click();
  await resize(900, 700);
  await reportPage(survivor);
  await verify(survivor);
  await shot('07-dark-narrow');
  assert.equal(layout['07-dark-narrow'].dark, true);
});

// Exercise edge cases separately, without mixing artificial content with reports.
const isolated = testProfile();
const folder = join(dirname(isolated), 'samples');
const samples = writeFixtures(folder);
const params = { period: '2026-06-30', published: '2026-08-15T10:30' };
await session('exceptions', isolated, async ({
  id, page, locate, list, open, card, pick, drop, submit, turn, canvas, select, shot,
}) => {
  const scan = await writeScan(folder, page);
  await id('entry-ticker').fill(symbol);
  await drop(page.locator('.td-entry'), samples.original, false);
  assert.equal((await list()).documents.length, 0);
  await drop(id('filing-drop'), samples.original, true);
  await id('filing-discard').click();
  await id('filing-ticket').waitFor({ state: 'detached' });
  await pick(samples.queue);
  const cancelled = await submit(samples.queue, params, 'cancelled');
  assert.ok(cancelled.page > 0 && cancelled.page < cancelled.total);
  assert.equal((await list()).documents.length, 0);
  await shot('02-cancelled');
  await drop(id('filing-drop'), samples.original, true);
  const first = await submit(samples.original, params);
  const amount = async doc => (await open(doc, { page: 2 })).segments.find(s => s.row === 2 && s.column === 2);
  const original = await amount(first);
  assert.equal(original.text, '12345');
  assert.equal(original.printedPage, 1);
  assert.equal(original.unit, '万元');
  await card(first).getByTestId('filing-open').click();
  await turn(2);
  await select(first, original);
  await id('filing-back').click();
  await pick(samples.revision);
  const revised = await submit(samples.revision, { ...params, published: '2026-08-17T10:30' });
  assert.equal(revised.previousId, first.id);
  assert.notEqual(revised.id, first.id);
  assert.notEqual(revised.hash, first.hash);
  assert.equal((await amount(revised)).text, '13888');
  const pinned = await open(first, { segmentId: original.id, includeBytes: true });
  assert.equal(digest(Buffer.from(pinned.bytes)), first.hash);
  assert.deepEqual(pinned.segments.find(s => s.id === original.id), original);
  await shot('02-revision');
  await pick(samples.gap, samples.broken, scan);
  const gap = await submit(samples.gap, params);
  assert.ok(gap.warnings.includes('FILING_PAGE_GAP'));
  assert.equal((await open(gap, { page: 3 })).pages[2].printedPage, 3);
  await card(gap).getByTestId('filing-open').click();
  await turn(3);
  await shot('02-missing-page');
  await id('filing-back').click();
  const broken = await submit(samples.broken, params, 'failed');
  const row = locate('filing-job', { 'job-id': broken.id });
  // Observe the failed row leaving its terminal state even for a very fast parse failure.
  const transition = await row.evaluateHandle(el => {
    const seen = { restarted: false };
    const observer = new MutationObserver(records => {
      if (records.some(r => r.oldValue === 'failed')) {
        seen.restarted = true;
        observer.disconnect();
      }
    });
    observer.observe(el, { attributes: true, attributeOldValue: true, attributeFilter: ['data-state'] });
    return seen;
  });
  await row.getByTestId('filing-retry').click();
  await page.waitForFunction(seen => seen.restarted, transition);
  await transition.dispose();
  await locate('filing-job', { 'job-id': broken.id, state: 'failed' }).waitFor();
  const retry = (await list()).jobs.find(job => job.id === broken.id);
  assert.ok(retry.error && !retry.documentId);
  console.log('Retry of unmodified damaged PDF returned', retry.error);
  assert.equal((await list()).documents.length, 3);
  await shot('02-corrupt-retry');

  const image = await submit(scan, params);
  const empty = await open(image);
  assert.equal(empty.pages[0].status, 'needs_review');
  assert.equal(empty.segments.length, 0);
  await card(image).getByTestId('filing-open').click();
  await canvas(1).waitFor();
  assert.equal(await id('filing-toggle').count(), 0);
  await shot('02-scan');
  await id('filing-correct').click();
  const paper = id('filing-paper');
  await paper.scrollIntoViewIfNeeded();
  const box = await paper.boundingBox();
  const point = (x, y) => page.mouse.move(box.x + x * box.width, box.y + y * box.height);
  await point(.09, .20);
  await page.mouse.down();
  await point(.43, .25);
  await page.mouse.up();
  assert.ok(Math.abs(Number(await id('filing-width').inputValue()) - 34) < 1);
  await id('filing-text').fill('合同负债 12345 万元');
  await id('filing-unit').fill('万元');
  await id('filing-printed').fill('1');
  await shot('02-manual-review');
  await id('filing-save').click();
  await id('filing-toggle').waitFor();
  const [corrected] = (await open(image)).segments;
  assert.equal(corrected.text, '合同负债 12345 万元');
  assert.equal(corrected.manual, true);
  assert.equal(corrected.unit, '万元');
  assert.equal(corrected.printedPage, 1);
  await select(image, corrected);
  await shot('02-corrected');
  await id('filing-close').click();
  await locate('entry-filing-ref', { 'document-id': image.id, 'segment-id': corrected.id }).locator('b').waitFor();
  await locate('entry-filing-ref', { 'document-id': first.id, 'segment-id': original.id }).locator('b').waitFor();
  assert.equal(await id('entry-filing-ref').count(), 2);
});

for (const item of financials) assert.equal(fileHash(item.path), item.hash);
console.log('Verified', evidence.length, 'original references, deletion across restarts, revisions, gap, failure and scan review');
