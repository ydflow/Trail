#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');
const electronRoot = join(repoRoot, 'apps', 'electron');

const GATES = [
  {
    name: 'unit/integration tests',
    command: 'bun',
    args: ['test', '--isolate'],
    cwd: repoRoot,
  },
  {
    name: 'typecheck',
    command: 'bun',
    args: ['run', 'typecheck'],
    cwd: repoRoot,
  },
  {
    name: 'build',
    command: 'bun',
    args: ['run', 'build'],
    cwd: repoRoot,
  },
  {
    name: 'electron e2e (local provider)',
    command: 'bun',
    args: ['run', 'test:e2e'],
    cwd: electronRoot,
    env: { FINAGENT_AGENT_PROVIDER: 'local' },
  },
  {
    name: 'package (DMG + checksums)',
    command: 'bun',
    args: ['run', 'release:package'],
    cwd: repoRoot,
  },
  {
    name: 'packaged smoke',
    command: 'bun',
    args: ['run', 'test:package-smoke'],
    cwd: electronRoot,
  },
  {
    name: 'fresh-install release e2e (packaged app)',
    command: 'bun',
    args: ['run', 'test:fresh-install'],
    cwd: electronRoot,
  },
  {
    name: 'v5 e2e (discover/import/automation/outcome)',
    command: 'bun',
    args: ['run', 'test:v5'],
    cwd: electronRoot,
    env: { FINAGENT_AGENT_PROVIDER: 'local' },
  },
];

if (process.argv[2] === '--list') {
  console.log(JSON.stringify(GATES));
  process.exit(0);
}

const startedAt = Date.now();

for (const [index, gate] of GATES.entries()) {
  const label = `release:check ${index + 1}/${GATES.length} — ${gate.name}`;
  console.log(`\n=== ${label} ===`);

  const gateStartedAt = Date.now();
  const result = spawnSync(gate.command, gate.args, {
    cwd: gate.cwd,
    stdio: 'inherit',
    env: { ...process.env, ...(gate.env ?? {}) },
  });
  const elapsed = ((Date.now() - gateStartedAt) / 1000).toFixed(1);

  if (result.error || result.status !== 0) {
    const reason = result.error?.message ?? `exit ${result.status}`;
    console.error(`\nFAIL  ${gate.name} (${reason}, ${elapsed}s)`);
    const total = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.error(`\nrelease:check FAILED \u2014 stopped at gate ${index + 1}/${GATES.length}. NOT RELEASEABLE. (${total}s)`);
    process.exit(1);
  }

  console.log(`\nPASS  ${gate.name} (${elapsed}s)`);
}

const total = ((Date.now() - startedAt) / 1000).toFixed(1);
console.log(`\nrelease:check PASSED — all ${GATES.length} release gates green. (${total}s)`);
