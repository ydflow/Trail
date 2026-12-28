import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

export function claimRecoveryOutput(output) {
  mkdirSync(output, { recursive: true });
  assert.equal(readdirSync(output).length, 0, 'Use a fresh recovery output directory.');
  writeFileSync(join(output, '.recovery-start'), new Date().toISOString(), { flag: 'wx', mode: 0o600 });
}

export function requireLiveProfile(profile) {
  assert(profile && isAbsolute(profile) && statSync(profile).isDirectory(),
    'Set FINAGENT_RECOVERY_USER_DATA to a separate, configured profile.');
}

export function readSnapshot(envelope, id) {
  assert.equal(createHash('sha256').update(envelope.payload).digest('hex'), envelope.checksum);
  const cp = JSON.parse(envelope.payload);
  assert.equal(cp.summary.id, id);
  return cp;
}

export function relayArticles(request, response, now = Date.now()) {
  assert.equal(response.requestId, request.id);
  assert(Number.isSafeInteger(response.fetchedAt) && response.fetchedAt >= request.requestedAt &&
    response.fetchedAt <= now && now - request.requestedAt < 20000, 'Invalid live relay timestamp');
  assert(Array.isArray(response.data) && response.data.length && response.data.every(item =>
    typeof item?.url === 'string' && /^https:\/\/longbridge\.com\/news\/[^/\s]+/.test(item.url)),
  'Missing Longbridge article provenance');
  return response.data;
}

// Checks internal consistency. Authenticity still depends on the live transport.
export function verifyRecovery(before, after, report, observedStreamId, historical = false) {
  assert.equal(before.phase, 'synthesizing');
  assert(!before.synthesis && !before.report);
  assert(observedStreamId && before.events.some(e => e.agentRunId === observedStreamId));
  const news = before.outcomes.find(o => o.record.capabilityId === 'research.news');
  assert.equal(news?.record.status, 'success');
  const source = news.result?.provenance?.provider;
  assert(source && !/^(?:test|fixture|local|sample|demo|mock)$/i.test(source));
  assert(Array.isArray(news.result.data) && news.result.data.length > 0, 'Missing news');
  assert.equal(after.summary.id, before.summary.id);
  assert.deepEqual(after.plan, before.plan);
  assert.deepEqual(after.identity, before.identity);
  assert.deepEqual(after.outcomes, before.outcomes);
  assert.deepEqual(after.retry.attempts, before.retry.attempts);
  assert(after.synthesis);
  if (historical) {
    assert.equal(after.retry.synthesisAttempts, before.retry.synthesisAttempts + 1);
    assert(after.events.some(e => e.agentRunId && e.agentRunId !== observedStreamId));
  } else {
    assert.equal(after.localOnly, true);
    assert(after.events.some(e => e.type === 'declined' && e.code === 'UNCERTAIN'));
    assert.equal(after.retry.synthesisAttempts, before.retry.synthesisAttempts);
    assert.equal(after.budget.usage.modelCalls, before.budget.usage.modelCalls);
    assert.equal(after.budget.usage.toolCalls, before.budget.usage.toolCalls);
    const linked = cp => cp.events.filter(e => e.agentRunId).map(e => e.agentRunId);
    assert.deepEqual(linked(after), linked(before));
  }
  assert.deepEqual(after.report, report);
  assert.equal(report.id, 'report-' + before.summary.id);
  assert.equal(report.runStatus, after.summary.status);
  assert(['completed', 'partial'].includes(report.runStatus));
  assert.deepEqual(report.capabilityRuns.map(r => r.capabilityId).sort(), after.plan.map(p => p.capabilityId).sort());
  for (const r of report.capabilityRuns) {
    const outcome = after.outcomes.find(o => o.record.capabilityId === r.capabilityId);
    assert.equal(r.status, outcome?.record.status ?? 'unavailable');
    if (outcome) assert.equal(r.runId, outcome.record.id);
  }
  const gaps = report.capabilityRuns.some(r => r.status !== 'success');
  assert.equal(report.runStatus === 'partial', gaps || !!after.localOnly);
  assert.equal(new Set(report.sections.map(s => s.key)).size, report.sections.length);
  const evidence = report.sections.flatMap(s => s.evidence);
  assert(evidence.some(e => e.capabilityId === 'research.news' && e.runId === news.record.id));
  assert.equal(new Set(evidence.map(e => e.capabilityId + ':' + e.runId)).size, evidence.length);
  return evidence;
}
