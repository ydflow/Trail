// bun scripts/bench/run-evolution.ts [seed] [new-output-directory]
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { labCommand } from '../../packages/shared/src/evolution/lab.ts';
import { JsonFileStore } from '../../packages/shared/src/storage/json-file-store.ts';

const seed = Number(process.argv[2] ?? 20261217);
const root = process.argv[3] ?? await mkdtemp(join(tmpdir(), 'trail-lab-'));
const store = new JsonFileStore(root);
const methods = { command: async () => [] };
let { run } = await labCommand(store, methods, { action: 'start', seed });
if (!run) throw Error('No run');
console.log('Development only', run.id, root, run.manifest);
while (run.state === 'paused') {
  const next = await labCommand(store, methods, { action: 'advance', id: run.id, revision: run.revision });
  run = next.run!;
}
console.table(run.candidates.map(c => ({ id: c.id, generation: c.generation, parent: c.parent,
  ...c.config, reason: c.reason, ...c.metrics, runs: c.traces.length })));
if (run.state !== 'complete' || run.candidates[0].reason !== 'baseline') throw Error('Experiment incomplete');
