import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isRecord } from '../guards.ts';

export const decisionModel = 'mmarco-mMiniLMv2-L12-H384-v1@1427fd65';
export type Decide = (question: string, rows: string[], signal?: AbortSignal,
  context?: { lane: 'initial' | 'A' | 'B'; query: string; evidence?: string[] }) => Promise<number[]>;

const failed = () => new Error('FILING_DECISION_FAILED');
export function decisionScores(response: unknown, count: number) {
  if (!isRecord(response) || !Array.isArray(response.answers) || response.answers.length !== count) throw failed();
  const scores = new Map<string, number>();
  for (const item of response.answers) {
    if (!isRecord(item) || item.type !== 'predicate' || typeof item.name !== 'string' ||
        typeof item.probability !== 'number' || !Number.isFinite(item.probability) ||
        item.probability < 0 || item.probability > 1 || scores.has(item.name)) throw failed();
    scores.set(item.name, item.probability);
  }
  return Array.from({ length: count }, (_, i) => {
    const value = scores.get('candidate_' + (i + 1));
    if (value == null) throw failed();
    return value;
  });
}

// Local Decisions predicate format over a private pipe. The renderer cannot
// choose the executable, model, arguments or an endpoint. No inherited CLI keys.
export function localDecision(): Decide | null {
  const python = process.env.TRAIL_DECISION_PYTHON;
  const dir = process.env.TRAIL_DECISION_DIR;
  if (!python || !dir || !isAbsolute(python) || !isAbsolute(dir) ||
      [python, dir].some(p => /^[\\/]{2}/.test(p)) || !existsSync(python) ||
      !existsSync(join(dir, 'tokenizer.json')) || !existsSync(join(dir, 'model_quint8_avx2.onnx'))) return null;
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const packaged = resources && join(resources, 'filings', 'decisions.py');
  const script = packaged && existsSync(packaged) ? packaged :
    fileURLToPath(new URL(import.meta.url.endsWith('.ts') ? './decisions.py' : '../../build/filings/decisions.py', import.meta.url));
  return (input, rows, signal) => new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const child = spawn(python, ['-I', '-B', '-X', 'utf8', script, dir], {
      env: { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR, TOKENIZERS_PARALLELISM: 'false' },
      shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], signal, timeout: 15000,
    });
    let data = '';
    child.on('error', () => reject(failed()));
    child.stdin.on('error', () => reject(failed()));
    child.stdout.setEncoding('utf8').on('data', chunk => {
      if (data.length + chunk.length > 8192) { child.kill(); reject(failed()); return; }
      data += chunk;
    });
    child.on('close', code => {
      if (code !== 0) return reject(failed());
      try { resolve(decisionScores(JSON.parse(data), rows.length)); } catch { reject(failed()); }
    });
    child.stdin.end(JSON.stringify({ model: decisionModel, input,
      questions: rows.map((instructions, i) => ({ type: 'predicate', name: 'candidate_' + (i + 1), instructions })) }));
  });
}
