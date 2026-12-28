import { expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { audit, strictPayload } from './audit-research-fetch.ts';

const archive = resolve(import.meta.dir, '../../docs/benchmarks/evidence/2026-10-19/Trail-20261019-evidence.zip');
const digest = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

it('replays the complete 2026-10-19 archive without executing archived source or contacting a provider', () => {
  expect(digest(archive)).toBe('911cad12785451b02016d7c9d4adaf3f44471a421702b6ccd42c74ee5e2ae437');
  const dir = mkdtempSync(join(tmpdir(), 'trail-evidence-'));
  try {
    if (process.platform === 'linux') execFileSync('unzip', ['-q', archive, '-d', dir]);
    else {
      // Git Bash's GNU tar treats a Windows drive letter as a remote host.
      const tar = process.platform === 'win32' && process.env.SystemRoot
        ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
      execFileSync(tar, ['-xf', archive, '-C', dir]);
    }
    const files: { path: string; bytes: number; sha256: string }[] = JSON.parse(readFileSync(join(dir, 'SHA256SUMS.json'), 'utf8'));
    expect(new Set(files.map(f => f.path)).size).toBe(60);
    for (const entry of files) {
      const path = join(dir, entry.path);
      expect(readFileSync(path).length, entry.path).toBe(entry.bytes);
      expect(digest(path), entry.path).toBe(entry.sha256);
    }

    const live = join(dir, 'artifacts/research-fetch-live-20261019');
    const result = audit(live);
    expect(result).toMatchObject({
      errors: [], payloadFailures: [], measuredRuns: 60, warmupRuns: 6, eligiblePairs: 30,
      successfulCapabilityCalls: 220, failedCapabilityCalls: 0, exactPayloadMatchPairs: 30,
      sourceReferencesChecked: 220, sourceReferenceChecksAllPassed: true,
    });
    expect(result.medianPairedReductionPct).toBeCloseTo(68.2, 1);
    expect(result.reductionOfMediansPct).toBeCloseTo(70.395142, 6);
    expect(result.pairedBootstrap95Pct?.[0]).toBeCloseTo(68.3746858192681, 8);
    expect(result.pairedBootstrap95Pct?.[1]).toBeCloseTo(71.37729396410703, 8);
    const logs = readFileSync(join(live, 'trials.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
    for (const [i, row] of logs.entries()) {
      if (i > 0) {
        const previous = logs[i - 1];
        expect(Date.parse(row.startedAt) - Date.parse(previous.startedAt) - previous.wallMs).toBeGreaterThanOrEqual(2000);
      }
      expect(row.maxActive).toBe(row.mode === 'serial' ? 1 : row.planned.length);
      if (row.mode === 'serial') {
        const submissions = row.traces.map((x: { submittedMs: number }) => x.submittedMs);
        expect(submissions).toEqual([...submissions].sort((a, b) => a - b));
      }
    }
    expect(logs.filter((r, i) => !r.warmup && i % 2 === 0 && r.mode === 'serial')).toHaveLength(15);
    expect(readFileSync(join(live, 'validation-tests.log'), 'utf8')).toMatch(/34 pass\s+0 fail/);
    expect(JSON.parse(readFileSync(join(live, 'validation.json'), 'utf8')).typecheckExitCode).toBe(0);

    const reports = join(dir, 'artifacts/research-fetch-correctness-20261019');
    let references = 0;
    for (const task of ['value-AAPL', 'risk-review-NVDA', 'growth-MSFT']) {
      const rows = logs.filter(r => r.caseId === task);
      expect(rows.filter(r => !r.warmup)).toHaveLength(20);
      expect(rows.filter(r => r.warmup)).toHaveLength(2);
      const saved = JSON.parse(readFileSync(join(reports, task + '.json'), 'utf8'));
      for (const section of saved.result.report.sections) {
        for (const ref of section.evidence) {
          const matches = saved.outcomes.filter((item: { record: { id: string } }) => item.record.id === ref.runId);
          expect(matches).toHaveLength(1);
          expect(matches[0].record).toMatchObject({ capabilityId: ref.capabilityId, status: 'success' });
          expect(strictPayload(ref.capabilityId, matches[0].result.data)).toBe(true);
          references++;
        }
      }
    }
    expect(references).toBe(11);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
