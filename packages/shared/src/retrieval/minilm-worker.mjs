// Copied with its two JS dependencies and the CPU runtime outside app.asar.
// One batch per worker keeps the model and all excerpts out of the renderer.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { parentPort, workerData } from 'node:worker_threads';
import { Tokenizer } from './tokenizers.min.mjs';
import * as ort from './ort.node.min.mjs';

const { dir, files, question, rows } = workerData;
function verified(file) {
  const data = readFileSync(join(dir, file.name));
  if (data.length !== file.size || createHash('sha256').update(data).digest('hex') !== file.sha256) {
    throw new Error('Model integrity check failed');
  }
  return data;
}
const tokenizer = new Tokenizer(JSON.parse(verified(files[0]).toString('utf8')), {});
const encode = text => tokenizer.encode(text, { add_special_tokens: false }).ids;
const query = encode(question);
const batch = rows.map(text => {
  const passage = encode(text);
  // Fixed XLM-R template with longest-first pair truncation, 512 tokens including separators.
  let a = query.length;
  let b = passage.length;
  while (a + b > 508) { if (a > b) a--; else b--; }
  return [0, ...query.slice(0, a), 2, 2, ...passage.slice(0, b), 2];
});
const width = Math.max(...batch.map(ids => ids.length));
const dims = [batch.length, width];
const ids = new BigInt64Array(batch.length * width).fill(1n);
const mask = new BigInt64Array(ids.length);
batch.forEach((row, i) => {
  ids.set(row.map(BigInt), i * width);
  mask.fill(1n, i * width, i * width + row.length);
});
ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(verified(files[1]), { executionProviders: ['wasm'] });
const { logits } = await session.run({
  input_ids: new ort.Tensor('int64', ids, dims),
  attention_mask: new ort.Tensor('int64', mask, dims),
});
parentPort.postMessage(Array.from(logits.data, n => 1 / (1 + Math.exp(-n))));
