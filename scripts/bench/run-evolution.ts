// bun scripts/bench/run-evolution.ts [seed] [new-output-directory] [--combinations]
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { labCommand } from '../../packages/shared/src/evolution/lab.ts';
import { JsonFileStore } from '../../packages/shared/src/storage/json-file-store.ts';

const args = process.argv.slice(2);
const combinations = args.includes('--combinations');
const [value, output] = args.filter(arg => arg !== '--combinations');
const seed = Number(value ?? 20261217);
const root = output ?? await mkdtemp(join(tmpdir(), 'trail-lab-'));
const store = new JsonFileStore(root);
const methods = { command: async () => [] };
let { run } = await labCommand(store, methods, { action: 'start', seed, combinations });
if (!run) throw Error('No run');
console.log('Development only', run.id, root, run.manifest);
while (run.state === 'paused') {
  const next = await labCommand(store, methods, { action: 'advance', combinations, id: run.id, revision: run.revision });
  run = next.run!;
}
console.table(run.candidates.map(c => ({ id: c.id, generation: c.generation, parent: c.parent,
  ...c.config, rank: c.rank, reason: c.reason, ...c.metrics, runs: c.traces.length })));
if (run.state !== 'complete' || run.candidates[0].reason !== 'baseline') throw Error('Experiment incomplete');
