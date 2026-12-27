import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { at, pdf } from './filings-fixtures.mjs';

const symbol = '600519.SH';
const query = '合成样本营业收入';

export async function importExample(application, invoke, home) {
  const bytes = pdf([at(45, 700, '测试数据，仅供离线验收。') +
    at(45, 640, query + '为一千二百三十四万元。') +
    at(45, 580, '报告期内本示例仅使用虚构数字。')]);
  const path = join(home, 'offline-example.pdf');
  writeFileSync(path, bytes);
  await application.evaluate(({ dialog }, file) => {
    const original = dialog.showOpenDialog;
    dialog.showOpenDialog = async () => {
      dialog.showOpenDialog = original;
      return { canceled: false, filePaths: [file] };
    };
  }, path);
  const command = input => invoke('filings', 'command', input);
  const { tickets } = await command({ action: 'pick' });
  assert.equal(tickets.length, 1);
  const { job } = await command({ action: 'import', ticket: tickets[0].ticket, symbol,
    period: '2025-12-31', published: '2026-04-17' });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const { jobs, documents } = await command({ action: 'list', symbol });
    const entry = jobs.find(item => item.id === job.id);
    assert.notEqual(entry.state, 'failed', entry.error);
    const document = documents.find(doc => doc.id === entry.documentId);
    if (document) {
      assert.equal(document.hash, createHash('sha256').update(bytes).digest('hex'));
      return document.id;
    }
    await new Promise(done => setTimeout(done, 100));
  }
  assert.fail('Packaged PDF import timed out');
}

export async function findExample(invoke, documentId) {
  const find = cutoffMs => invoke('filings', 'search', { symbol, documentIds: [documentId], query, cutoffMs });
  const early = await find(Date.parse('2026-04-16T23:59:59+08:00'));
  assert.equal(early.hits.length, 0);
  const later = await find(Date.parse('2026-04-18T00:00:00+08:00'));
  const hit = later.hits.find(h => h.ref.documentId === documentId);
  assert.equal(hit?.page, 1);
  const original = await invoke('filings', 'command', { action: 'open', symbol, ...hit.ref });
  assert.ok(original.segments.some(segment => segment.id === hit.ref.segmentId &&
    segment.text.includes('一千二百三十四')));
  console.log('PASS packaged PDF parsing, dated search and original segment lookup');
}

export async function checkLab(invoke, page) {
  const denied = await page.evaluate(() => window.electronAPI.evaluation.lab({ action: 'load', set: 'sealed' }));
  assert.equal(denied.ok, false);
  const lab = input => invoke('evaluation', 'lab', { combinations: true, ...input });
  const first = await lab({ action: 'start', seed: 20261217 });
  assert.equal(Object.keys(first.questions).length, first.manifest.size);
  const { size, repeats } = first.manifest;
  assert.equal(size * repeats, 16);
  let { run } = first;
  while (run.state === 'paused') {
    assert.ok(run.revision < 9 * size * repeats);
    const previous = run.revision;
    ({ run } = await lab({ action: 'advance', id: run.id, revision: previous }));
    assert.equal(run.revision, previous + repeats);
  }
  assert.equal(run.state, 'complete');
  assert.equal(run.eligible, false);
  assert.equal(run.candidates.length, 9);
  for (const candidate of run.candidates) {
    assert.equal(candidate.traces.length, 16);
    assert.ok(candidate.traces.every(trace => trace.verified));
  }
  const params = { experiment: run.id, combination: 'C04' };
  const tune = input => invoke('evaluation', 'tuning', { ...params, ...input });
  const { total, run: initial } = await tune({ action: 'start' });
  assert.equal(total, 144);
  let result = initial;
  for (let revision = 0; revision < total; revision++) {
    assert.equal(result.state, 'paused');
    ({ run: result } = await tune({ action: 'advance', id: initial.id, revision }));
    assert.equal(result.revision, revision + 1);
  }
  assert.equal(result.state, 'complete');
  assert.equal(result.decision, 'keep');
  assert.deepEqual(result.comparisons.map(c => c.units), [4608, 4608, 4608, 4608]);
  const changed = result.rounds.filter(round => round.arm === 'full').some(({ after }) =>
    after.cov.some((row, i) => row.some((value, j) => i !== j && Number.isFinite(value) && value !== 0)));
  assert.ok(changed, 'full covariance must learn an off-diagonal term');
  console.log('PASS packaged development set, sealed-set rejection, nine candidates and 144 tuning samples');
  return { params, result };
}
