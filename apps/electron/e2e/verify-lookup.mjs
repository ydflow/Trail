import assert from 'node:assert/strict';
import { benchmark as gold } from './retrieval-gold.mjs';

const { symbol } = gold;
const date = value => Date.parse(value + 'T23:59:59.999+08:00');
const shape = result => {
  const { elapsedMs, cutoffMs, ...content } = result;
  return content;
};

export async function verifyLookup({ docs, report, call, filings, page, id, shot, resize, save }) {
  const reportId = report.id;
  const lookup = async input => {
    const result = await call('filings', 'search', input);
    assert.ok(result.ok, result.error?.code);
    return result.data;
  };
  const fromResearch = async (query, cutoffMs) =>
    lookup({ reportId, query, cutoffMs });
  const list = (await filings({ action: 'list', symbol })).documents;
  docs.forEach((documentId, i) => {
    const doc = list.find(d => d.id === documentId);
    assert.equal(doc.hash, gold.hashes[i]);
    assert.equal(doc.period, gold.periods[i]);
    assert.equal(doc.published, gold.dates[i]);
  });
  assert.equal(report.retrieval?.method, 'fts5-bm25-v1');
  const base = await fromResearch(report.plan.request.question);
  assert.deepEqual(report.retrieval.matches, base.hits.map(h => h.ref));
  assert.ok(report.retrieval.matches.length);
  assert.ok(!JSON.stringify(report).includes(base.hits[0].excerpt));
  save('run', { reportId, plan: report.plan.id, strategy: report.plan.request.strategyId,
    calls: report.capabilityRuns, trace: report.retrieval, usage: report.usage });

  const rows = [];
  for (const item of gold.cases) {
    const { q: query } = item;
    const cutoffMs = date(item.cutoff ?? gold.cutoff);
    const start = performance.now();
    const result = await lookup({ symbol, query, cutoffMs, documentIds: docs });
    const latency = Math.round((performance.now() - start) * 100) / 100;
    const second = await fromResearch(query, cutoffMs);
    assert.deepEqual(shape(result), shape(second), query);
    assert.ok(result.hits.length <= gold.budget.k);
    let resolved = 0;
    const locations = [];
    const fingerprints = new Set();
    for (const hit of result.hits) {
      const { documentId, segmentId } = hit.ref;
      const i = docs.indexOf(documentId);
      const source = await filings({ action: 'open', symbol, documentId, segmentId, cutoffMs });
      const s = source.segments.find(s => s.id === segmentId);
      assert.ok(i >= 0 && source.document.hash === gold.hashes[i] && source.page === hit.page && s &&
        s.row === hit.row && s.column === hit.column && s.unit === hit.unit && hit.excerpt.includes(s.text.trim()), query);
      assert.ok(date(hit.published) <= cutoffMs);
      resolved++;
      fingerprints.add([hit.period, hit.excerpt.replace(/\s/g, '')].join('|'));
      locations.push(i + ':' + segmentId);
    }
    const found = item.gold?.filter(location => locations.includes(location)).length ?? 0;
    const passed = item.refuse ? result.stop === 'insufficient' : result.stop === 'located' && found === item.gold.length;
    rows.push({ query, cutoff: item.cutoff ?? gold.cutoff, expected: item.gold, refuse: item.refuse,
      disposition: result.stop, locations, found, resolved, repeated: locations.length - fingerprints.size,
      latency, workerMs: result.elapsedMs, passed });
    save('cases', rows);
  }
  const positives = rows.filter(row => row.expected);
  const challenges = rows.filter(row => row.refuse);
  const sorted = rows.map(row => row.latency).sort((a, b) => a - b);
  const sum = fn => rows.reduce((s, row) => s + fn(row), 0);
  const metrics = { id: gold.id, questions: rows.length, budget: gold.budget,
    allRequired: [positives.filter(r => r.passed).length, positives.length],
    found: [sum(r => r.found), sum(r => r.expected?.length ?? 0)],
    resolved: [sum(r => r.resolved), sum(r => r.locations.length)],
    duplicates: sum(r => r.repeated), refused: [challenges.filter(r => r.passed).length, challenges.length],
    unsupported: challenges.filter(r => !r.passed).length,
    assistantMs: { p50: sorted[Math.ceil(.50 * rows.length) - 1], p95: sorted[Math.ceil(.95 * rows.length) - 1] } };
  console.log(metrics);
  save('metrics', metrics);
  assert.deepEqual(rows.filter(r => !r.passed), []);
  assert.equal(metrics.duplicates, 0);

  const query = '数字营销平台';
  const input = { symbol, query, documentIds: docs };
  const byName = await lookup({ ...input, query: '贵州茅台' });
  const byCode = await lookup({ ...input, query: '600519.SH' });
  assert.ok(byName.hits.length > 0);
  assert.deepEqual(shape(byCode), shape(byName));
  const early = await lookup({ ...input, cutoffMs: date('2026-06-30') });
  assert.deepEqual(shape(early), shape(await lookup({ ...input, documentIds: docs.slice(0, 1) })));
  assert.equal((await lookup({ ...input, symbol: '300750.SZ' })).hits.length, 0);
  assert.equal((await call('filings', 'search', { ...input, domain: 'notes' })).ok, false);
  assert.equal((await call('filings', 'search', { query, reportId, documentIds: docs })).ok, false);
  const refs = () => id('lookup-hit').evaluateAll(nodes => nodes.map(n => n.dataset.ref));
  const submit = async value => {
    await id('lookup-question').fill(value);
    await id('lookup-submit').click();
    await id('lookup-stop').waitFor();
  };
  await id('agent-lookup').click();
  if (await id('lookup-symbol').inputValue() !== symbol) await id('lookup-symbol').fill(symbol);
  await id('lookup-file').nth(1).waitFor();
  assert.ok(await id('lookup-submit').isDisabled());
  for (const checkbox of await id('lookup-file').all()) await checkbox.check();
  await submit(query);
  const assistant = await refs();
  assert.equal(assistant.length, 2);
  await shot('21-assistant');
  await id('lookup-hit').first().click();
  await id('filing-highlight').waitFor();
  await shot('21-assistant-page');
  await id('filing-viewer-close').click();
  await id('lookup-date').fill('2026-06-30');
  await id('lookup-submit').click();
  await id('lookup-stop').waitFor();
  assert.deepEqual(await refs(), [docs[0] + '/p3-s21']);
  await shot('21-assistant-early');
  await id('lookup-close').click();
  await id('report-lookup').click();
  await id('filing-highlight').waitFor();
  await shot('21-report');
  await id('lookup-cited').check();
  assert.equal((await refs()).length, 4);
  await id('lookup-filter').selectOption(docs[1]);
  assert.equal((await refs()).length, 2);
  await id('lookup-hit').first().click();
  await id('filing-highlight').waitFor();
  await shot('21-cited');
  await id('lookup-citation').click();
  await id('check-formula').waitFor();
  await id('filing-highlight').waitFor();
  await shot('07-cited');
  await id('report-lookup').click();
  await id('lookup-stop').waitFor();
  await submit(query);
  assert.deepEqual(await refs(), assistant);
  await id('filing-highlight').waitFor();
  await shot('21-clause');
  await id('workspace-theme-toggle').click();
  await resize(900, 700);
  await shot('21-dark');
  await resize(1536, 960);
  await id('workspace-theme-toggle').click();
  await id('lookup-date').fill('2026-06-30');
  await id('lookup-submit').click();
  await id('filing-highlight').waitFor();
  assert.deepEqual(await refs(), [docs[0] + '/p3-s21']);
  await shot('21-early');
  await submit('经销商付款条件变更条款');
  assert.equal(await id('lookup-stop').getAttribute('data-reason'), 'insufficient');
  assert.deepEqual(await refs(), []);
  await shot('21-gap');
}

export async function verifyRevocation({ docs, original, id, open, call, filings, shot, refused }) {
  const query = '数字营销平台';
  const request = { symbol, query, documentIds: docs };
  const assistant = async () => (await call('filings', 'search', request)).data;
  assert.equal((await assistant()).hits.length, 2);
  await filings({ action: 'delete', symbol, documentId: docs[1] });
  const result = await assistant();
  const removed = (await call('filings', 'search', { query, reportId: original })).data;
  assert.equal(result.hits.length, 1);
  assert.equal(result.hits[0].ref.documentId, docs[0]);
  assert.deepEqual(shape(result), shape(removed));
  assert.ok(!JSON.stringify(removed).includes(docs[1]));
  await refused(original);
  await open(original);
  await id('report-lookup').click();
  await id('filing-highlight').waitFor();
  assert.ok(!(await id('filing-lookup').innerText()).includes('2026-09-30'));
  await shot('21-revoked');
}
