import { expect, test } from 'bun:test';
import type { ReportChecks, ResearchReport } from './index.ts';
import { compareJudgments, judgmentGraph } from './judgments.ts';

function graph(id: string, amount?: string, count = 4) {
  const report = { id, symbol: '600519.SH', generatedAt: 42,
    sections: Array.from({ length: count }, (_, i) => ({
      key: 'other-' + i, title: 'Other', summary: 'Unrelated', evidence: [],
    })),
    probeReview: { before: ['demand','terms'], open: ['demand','terms'], withdrawn: [] },
  } as unknown as ResearchReport;
  const checks: ReportChecks = { reportId: id, blocked: false, claims: amount ? [{
    id: 'pdf-0', field: '合同负债', status: 'supported', semantic: 'supported', cited: true,
    sources: [{ symbol: report.symbol, period: '2026-09-30', version: id, field: '合同负债',
      ref: { documentId: id, segmentId: 'p7-s9' }, value: amount }],
  }] : [] };
  return judgmentGraph(report, checks);
}

test('only the two linked interpretations change on addition, revision or withdrawal', () => {
  const a = graph('a'), b = graph('b', '20'), c = graph('c', '22');
  for (const [prev, next] of [[a,b],[b,c],[c,a]]) {
    const rows = compareJudgments(prev!, next!);
    expect(rows.filter(r => r.changed).map(r => r.key)).toEqual(['demand', 'terms']);
    expect(rows.filter(r => !r.changed)).toHaveLength(4);
  }
  expect(compareJudgments(b, graph('b', '20')).every(row => !row.changed)).toBe(true);
  expect(b.rows[0]?.links[0]?.role).toBe('basis');
  expect(b.rows[0]?.links[0]?.ref?.documentId).toBe('b');
});
test('wrong company or checks cannot enter the comparison', () => {
  const a = graph('a'), b = graph('b');
  expect(() => compareJudgments(a, { ...b, symbol: '000001.SZ' })).toThrow();
  expect(() => judgmentGraph({ id: 'a' } as ResearchReport, { reportId: 'b', blocked: false, claims: [] })).toThrow();
});
test('large graphs retain stable section keys without linking unrelated evidence', () => {
  const prev = graph('a', '1', 3000);
  const rows = compareJudgments(prev, graph('b', '2', 3000));
  expect(new Set(rows.map(row => row.key)).size).toBe(3002);
  expect(rows.filter(row => row.changed)).toHaveLength(2);
});

test('a new run identifier alone is not a new decision, a removed section retains its old version', () => {
  const graphWithRun = (id: string) => judgmentGraph({ id, generatedAt: 2, symbol: '600519.SH',
    sections: [{ key: 'company.profile', title: 'Revenue', summary: 'Unchanged', verdict: 'neutral',
      evidence: [{ runId: id, capabilityId: 'company.profile', claim: 'Sales' }] }],
  } as ResearchReport);
  const a = graphWithRun('a'), b = graphWithRun('b');
  expect(compareJudgments(a, b)[0]?.changed).toBe(false);
  const removed = compareJudgments(b, { ...a, rows: [] })[0]!;
  expect(removed.removed).toBe(true);
  expect(removed.previous?.links[0]?.id).toBe('b/0');
  expect(removed.links).toEqual([]);
});

test('unverified or revoked figures and unrelated search hits cannot be used as facts', () => {
  const report = { id: 'a', symbol: '600519.SH', generatedAt: 2, verification: { blocked: false },
    sections: [], probeReview: { before: ['demand'], withdrawn: [] },
    retrieval: { matches: [{ documentId: 'old', segmentId: 'source' }] },
  } as unknown as ResearchReport;
  const out = judgmentGraph(report, { reportId: 'a', blocked: true, claims: [
    { id: 'pdf-0', field: 'PDF', sources: [], status: 'insufficient_evidence', semantic: 'insufficient_evidence', cited: false },
  ] });
  expect(out.blocked).toBe(true);
  expect(out.rows[0]?.links).toEqual([]);
  expect(out.rows[0]?.state).toBe('missing');
});
