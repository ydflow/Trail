import { expect, test } from 'bun:test';
import type { FilingSource } from '../filings/facts.ts';
import { decisionScores } from './decisions.ts';
import { rank } from './search.ts';
import { retrieve, type Ledger } from './path.ts';

const scope = { symbol: '600519.SH', documentIds: ['a'], query: '合同负债是否证明需求走弱', decision: 'multi' as const };
function pdf(id: string, lines: string[], published = '2026-04-01') {
  return { document: { id, hash: id, symbol: scope.symbol, access: 'local-only', published, period: '2025-12-31' },
    segments: lines.map((text, i) => ({ id: 's' + i, kind: 'paragraph', page: i + 1, text })), version: id } as FilingSource;
}
const file = pdf('a', ['合同负债由预收货款构成', '预收款项由经销商缴纳', '经销商按月提供订单']);
const judge = async (_q: string, rows: string[]) => rows.map(() => .9);

test('decisions are keyed, complete and finite, independent of reply order', () => {
  const a = { name: 'candidate_1', probability: .25, type: 'predicate' };
  const b = { ...a, name: 'candidate_2', probability: .5 };
  expect(decisionScores({ answers: [b, a] }, 2)).toEqual([.25, .5]);
  for (const answers of [[a], [a, a], [b, { ...a, probability: 2 }], [a, { ...b, probability: NaN }],
    [a, { ...b, name: 'candidate_3' }], [a, { ...b, type: 'refusal' }]]) {
    expect(() => decisionScores({ answers }, 2)).toThrow();
  }
});

test('offline and malformed service results remain keyword-only, never a successful decision', async () => {
  for (const decide of [null, async () => [Infinity], async () => { throw Error('secret'); }]) {
    const result = await retrieve(scope, [file], { decide });
    expect(result.path?.method).toBe('keyword');
    expect(result.path?.stop).toBe(decide ? 'failed' : 'disabled');
    expect(result.hits.length).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain('secret');
  }
});

test('authorized evidence only, bounded expansion, stable replay without model or text in journal', async () => {
  const ledger: Ledger = { steps: [] };
  const sources = [file, pdf('b', ['合同负债秘密资料']), pdf('c', ['合同负债未来资料'], '2099-01-01')];
  const inputs: string[] = [];
  const result = await retrieve({ ...scope, documentIds: ['a', 'c'] }, sources, { ledger,
    decide: async (q, rows) => { inputs.push(...rows); return judge(q, rows); } });
  expect(inputs.join('')).not.toMatch(/秘密|未来/);
  expect(result.path?.method).toBe('multi');
  expect(result.path?.rounds.length).toBeLessThanOrEqual(3);
  expect(result.hits.length).toBeGreaterThanOrEqual(2);
  expect(result.stop).toBe('insufficient');
  expect(new Set(result.hits.map(h => h.ref.segmentId)).size).toBe(result.hits.length);
  expect(JSON.stringify(ledger)).not.toMatch(/合同|经销商|预收/);
  const again = await retrieve(scope, [file], { ledger, decide: null, replay: true });
  expect(again.hits).toEqual(result.hits);
  expect(again.path).toEqual(result.path);
  await expect(retrieve(scope, [{ ...file, version: 'changed' }], { ledger, replay: true })).rejects.toThrow();
});

test('no new evidence, scope limits, single pass, interruption and cancellation stop work', async () => {
  const once = await retrieve({ ...scope, decision: 'single' }, [file], { decide: judge });
  expect(once.path?.rounds).toHaveLength(1);
  expect(once.path?.method).toBe('single');
  const none = await retrieve(scope, [file], { decide: async (_, rows) => rows.map(() => 0) });
  expect(none.hits).toHaveLength(0);
  expect(none.path?.stop).toBe('noNew');
  let calls = 0;
  for (const query of ['合同负债', '个人笔记']) {
    const result = await retrieve({ ...scope, query }, [], { decide: async () => { calls++; return []; } });
    expect(result.path?.method).toBe('keyword');
  }
  expect(calls).toBe(0);
  const capped = await retrieve(scope, [file], { decide: judge, limit: 1 });
  expect(capped.path?.stop).toBe('budget');
  const ledger: Ledger = { steps: [] };
  const controller = new AbortController();
  await expect(retrieve(scope, [file], { ledger, signal: controller.signal,
    decide: async (q, rows) => { controller.abort(); return judge(q, rows); } })).rejects.toThrow();
  const resumed = await retrieve(scope, [file], { ledger, decide: async () => { calls++; return []; } });
  expect(resumed.path?.stop).toBe('interrupted');
  expect(calls).toBe(0);
});

test.each(['single', 'multi'] as const)('limits %s scoring batches even with a saturated document', async decision => {
  const many = pdf('a', Array.from({ length: 50 }, (_, n) => '合同负债实际收到经销商预付款项' + n + '万元'));
  const batches: number[] = [];
  const result = await retrieve({ ...scope, decision }, [many], {
    decide: async (q, rows) => {
      batches.push(rows.length);
      return judge(q, rows);
    },
  });
  expect(batches[0]).toBe(6);
  expect(batches.every(size => size > 0 && size <= 6)).toBe(true);
  expect(batches.length).toBeLessThanOrEqual(decision === 'single' ? 1 : 3);
  expect(result.path?.calls).toBe(batches.length);
  expect(result.hits.length).toBeLessThanOrEqual(6);
});

test('high scores cannot promote bare table labels, numbered headings or a total to a detail row', async () => {
  const rows = ['合同负债', '1、合同负债', '合计 · 200', '合同负债 · 150'];
  const result = await retrieve({ ...scope, decision: 'single' }, [file], {
    decide: judge,
    fixtureRank(request, files) {
      const batch = rank(request, files);
      const base = batch.hits[0];
      return { ...batch, hits: rows.map((excerpt, i) => ({ ...base, excerpt, table: i === 1 ? undefined : 1,
        ref: { ...base.ref, segmentId: 'row-' + i } })) };
    },
  });
  expect(result.hits.map(hit => hit.excerpt)).toEqual(['合同负债 · 150']);
  expect(result.path?.rounds[0].choices.filter(choice => choice.reason === 'below')).toHaveLength(3);
});

test('ignores relative, remote and incomplete manual model installations', async () => {
  const { localDecision } = await import('./decisions');
  const fs = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const root = fs.mkdtempSync(join(tmpdir(), 'model-root-'));
  const keys = ['TRAIL_DECISION_PYTHON', 'TRAIL_DECISION_DIR'];
  const before = keys.map(k => process.env[k]);
  try {
    // This interpreter is just a sentinel file. No subprocess is started.
    process.env.TRAIL_DECISION_PYTHON = process.execPath;
    process.env.TRAIL_DECISION_DIR = root;
    expect(localDecision()).toBeNull();
    fs.writeFileSync(join(root, 'tokenizer.json'), '{}');
    expect(localDecision()).toBeNull();
    fs.writeFileSync(join(root, 'model_quint8_avx2.onnx'), 'placeholder');
    expect(typeof localDecision()).toBe('function');
    for (const key of keys) {
      const valid = process.env[key];
      for (const bad of ['', 'relative', '//remote/share', '\\\\server\\model']) {
        process.env[key] = bad;
        expect(localDecision()).toBeNull();
      }
      process.env[key] = valid;
    }
  } finally {
    for (const [i, k] of keys.entries()) {
      if (before[i] === undefined) delete process.env[k];
      else process.env[k] = before[i];
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});
