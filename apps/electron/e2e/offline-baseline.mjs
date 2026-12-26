// Exercise the normal IPC, research runner, storage and renderer with fixed inputs.
// This deliberately does not replace the live Pi recovery / release gates.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSnapshot } from './recovery-evidence.mjs';
import { execFileSync } from 'node:child_process';
import { closeOffline, launchOffline, offlineOptions, testProfile } from './offline-harness.mjs';

const output = resolve(process.env.TRAIL_TEST_OUTPUT ?? join(dirname(fileURLToPath(import.meta.url)), 'artifacts/offline'));
mkdirSync(output, { recursive: true });
const profile = testProfile('en-US');
const root = dirname(profile);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const take = async (page, name) => {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(output, name + '.png') });
};
const research = async (page, method, input) => {
  const result = await page.evaluate(([method, input]) => window.electronAPI.research[method](input), [method, input]);
  assert.equal(result.ok, true);
  return result.data;
};
async function loadReport(page) {
  const runs = await research(page, 'listRuns');
  assert.equal(runs.length, 1);
  const run = runs[0];
  assert.equal(run.status, 'completed');
  assert.equal(run.symbol, '600276.SH');
  assert.equal(run.strategyId, 'value');
  const report = await research(page, 'getReport', { reportId: run.reportId });
  assert.equal(report.id, run.reportId);
  assert.equal(report.symbol, run.symbol);
  assert.equal(report.strategyId, run.strategyId);
  assert.equal(report.runStatus, 'completed');
  assert.deepEqual(report.capabilityRuns.map(r => r.capabilityId).sort(),
    ['company.dividends', 'company.financials', 'company.profile', 'company.valuation']);
  assert.ok(report.capabilityRuns.every(r => r.status === 'success'));
  assert.ok(report.sections.length && report.summary);
  const evidence = report.sections.flatMap(section => section.evidence);
  assert.match(evidence.find(ref => ref.capabilityId === 'company.profile').summary, /Currency: CNY\b/);
  return { runId: run.id, reportId: report.id, strategy: run.strategyId,
    calls: report.capabilityRuns.map(r => r.capabilityId), sha256: digest(JSON.stringify(report)) };
}

async function runResearch() {
  const { application, page } = await launchOffline(profile);
  try {
    const nav = name => page.getByTestId('sidebar').getByRole('button', { name, exact: true }).first();
    await nav('New Session').click();
    await page.getByTestId('agent-input').waitFor();
    await take(page, 'classic-start');
    await nav('Workspace').click();
    await page.getByTestId('watchlist-row-600276.SH').first().click();
    await nav('Research').click();
    await page.getByTestId('strategy-card-value').click();
    await page.getByTestId('research-panel').getByRole('button', { name: 'Deep Research', exact: true }).click();
    await page.getByTestId('research-report-reveal').waitFor();
    const summary = await loadReport(page);
    await take(page, 'classic-report');
    console.log('PASS UI → IPC → local synthesis + fixture CLI → report', summary);
    return summary;
  } finally {
    const audit = await closeOffline(application);
    for (const method of ['static', 'calc-index', 'financial-report', 'dividend']) assert.ok(audit.fixtures[method]);
  }
}

async function reopen(dir, name, expected) {
  const { application, page } = await launchOffline(dir);
  try {
    await page.getByTestId('research-report-reveal').waitFor();
    assert.deepEqual(await loadReport(page), expected);
    assert.equal(await page.evaluate(() => localStorage.getItem('trail.prefs.navSection')), '"research"');
    assert.equal(await application.evaluate(({ app }) => app.getPath('userData')), dir);
    const credentials = await page.evaluate(() => window.electronAPI.llm.listCredentials());
    assert.equal(credentials.ok, true);
    assert.ok(credentials.data.some(item => item.provider === 'synthetic' && item.configured));
    const encrypted = JSON.parse(readFileSync(join(dir, 'credentials.json'))).credentials.synthetic.encrypted;
    assert.ok(await application.evaluate(({ safeStorage }, data) =>
      safeStorage.decryptString(Buffer.from(data, 'base64')) === 'synthetic-only', encrypted));
    const raw = readFileSync(join(dir, 'store/research/checkpoints', expected.runId + '.json'), 'utf8');
    const snapshot = readSnapshot(JSON.parse(raw), expected.runId);
    assert.equal(snapshot.report.id, expected.reportId);
    assert.equal(snapshot.summary.strategyId, expected.strategy);
    assert.match(snapshot.identity.config, /^[a-f0-9]{64}$/);
    assert.ok(!raw.includes(encrypted) && !raw.includes('synthetic-only'), 'Credential leaked into checkpoint');
    await take(page, name);
    console.log('PASS', name, 'report, run, settings and synthetic credential', expected.sha256);
  } finally {
    await closeOffline(application);
  }
}

function manifest(dir) {
  return Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(item => item.isFile()).map(item => {
      const file = join(item.parentPath, item.name);
      return [file.slice(dir.length + 1), digest(readFileSync(file))];
    }));
}

const { application } = await launchOffline(profile);
try {
  const second = offlineOptions(profile);
  await application.evaluate(({ app }) => {
    globalThis.secondLaunch = false;
    app.once('second-instance', () => { globalThis.secondLaunch = true; });
  });
  execFileSync(second.executablePath, second.args, {
    env: second.env, cwd: second.cwd, windowsHide: true, timeout: 15000,
  });
  assert.ok(await application.evaluate(({ app }) => app.hasSingleInstanceLock() && globalThis.secondLaunch));
  console.log('PASS same-profile second process exited, first instance kept its lock');
  // The only intentional network attempts are loopback probes. Assert both
  // guards were reached, not just that an unavailable server refused them.
  assert.ok(await application.evaluate(() =>
    fetch('http://127.0.0.1:8123/probe').then(() => false, e => e.message.includes('network disabled'))));
  assert.ok(await application.evaluate(({ net }) =>
    net.fetch('http://127.0.0.1:8123/probe').then(() => false, () => true)));
  const encrypted = await application.evaluate(({ safeStorage }) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('OS encryption unavailable');
    return safeStorage.encryptString('synthetic-only').toString('base64');
  });
  writeFileSync(join(profile, 'credentials.json'), JSON.stringify({
    version: 1, credentials: { synthetic: { encrypted, updatedAt: 1 } }, customProviders: {},
  }));
} finally {
  await closeOffline(application, 2);
  console.log('PASS Node and Chromium blocked both loopback probes');
}
const expected = await runResearch();
await reopen(profile, 'classic-restart', expected);

// Snapshot only after graceful shutdown. Include separate directories as byte
// canaries, without interpreting them as a Pi session or a live memory service.
for (const path of ['profile/pi-sessions', 'external/memory']) {
  mkdirSync(join(root, path), { recursive: true });
  writeFileSync(join(root, path, 'canary.txt'), 'synthetic-only');
  assert.deepEqual(readdirSync(join(root, path)), ['canary.txt']);
}
const backup = mkdtempSync(join(tmpdir(), 'trail-backup-'));
const restored = mkdtempSync(join(tmpdir(), 'trail-restore-'));
for (const part of ['profile', 'external']) {
  const source = join(root, part);
  const hash = manifest(source);
  cpSync(source, join(backup, part), { recursive: true, errorOnExist: true, force: false });
  assert.deepEqual(manifest(join(backup, part)), hash);
  cpSync(join(backup, part), join(restored, part), { recursive: true, errorOnExist: true, force: false });
  assert.deepEqual(manifest(join(restored, part)), hash);
  console.log('PASS source = backup = restored', part, Object.keys(hash).length, 'files', digest(JSON.stringify(hash)));
}
await reopen(join(restored, 'profile'), 'classic-restored', expected);
