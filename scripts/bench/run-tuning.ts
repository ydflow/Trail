// bun scripts/bench/run-tuning.ts <isolated run-evolution --combinations directory> [--resume] [--pause]
import { JsonFileStore } from '../../packages/shared/src/storage/json-file-store.ts';
import { labCommand } from '../../packages/shared/src/evolution/lab.ts';
import { tuneCommand } from '../../packages/shared/src/evolution/tuning.ts';

const [dir, ...args] = process.argv.slice(2);
if (!dir || args.some(s => !['--resume','--pause','--control'].includes(s))) throw Error('Expected a local combination run');
const store = new JsonFileStore(dir);
const methods = { command: async () => [] };
const { run: parent } = await labCommand(store, methods, { action: 'load', combinations: true });
if (parent?.state !== 'complete') throw Error('Complete the development comparison first');
const source = { experiment: parent.id, combination: args.includes('--control') ? 'C00' : 'C04' };
let { run } = await tuneCommand(store, methods, { ...source, action: args.includes('--resume') ? 'load' : 'start' });
if (!run) throw Error('No checkpoint');
console.log(source, run.id, run.revision);
while (run.state === 'paused') {
  const view = await tuneCommand(store, methods, { ...source, action: 'advance', id: run.id, revision: run.revision });
  run = view.run!;
  const r = run.rounds.at(-1)!;
  if (r.after) console.log(run.revision, r.arm, r.seed, r.after.generation, r.after.sigma, r.samples.map(p => p.loss));
  if (args.includes('--pause') && run.state === 'paused') break;
}
if (run.state === 'failed') throw Error(run.error);
console.log(run.id, run.revision, run.state, run.decision);
if (run.comparisons) console.table(run.comparisons);
