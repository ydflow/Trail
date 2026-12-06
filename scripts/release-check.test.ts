import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function runReleaseCheck(fakeBunExitCode?: 0 | 1) {
  const node = Bun.which('node');
  if (!node) throw new Error('Node is required to run release-check.mjs');

  const binDir = mkdtempSync(join(tmpdir(), 'trail-release-check-'));
  try {
    const logFile = join(binDir, 'invocations.log');
    writeFileSync(logFile, '');
    if (fakeBunExitCode !== undefined) {
      writeFileSync(
        join(binDir, 'bun'),
        `#!/bin/sh\nprintf '%s\\n' "$*" >> "$TRAIL_RELEASE_CHECK_TEST_LOG"\nexit ${fakeBunExitCode}\n`,
        { mode: 0o755 },
      );
    }

    const outputFile = join(binDir, 'output.log');
    const outputFd = openSync(outputFile, 'w');
    try {
      const result = spawnSync(node, [join(import.meta.dir, 'release-check.mjs')], {
        stdio: ['ignore', outputFd, outputFd],
        env: { ...process.env, PATH: binDir, TRAIL_RELEASE_CHECK_TEST_LOG: logFile },
      });
      if (result.error) throw result.error;
      return {
        status: result.status,
        output: readFileSync(outputFile, 'utf8'),
        invocations: readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean),
      };
    } finally {
      closeSync(outputFd);
    }
  } finally {
    rmSync(binDir, { recursive: true, force: true });
  }
}

// The fake executable uses a POSIX shell shebang.
describe.skipIf(process.platform === 'win32')('release check', () => {
  it('stops at the first gate when bun cannot launch', () => {
    const { status, output } = runReleaseCheck();

    expect(status).toBe(1);
    expect(output).not.toContain('=== release:check 2/8');
    expect(output).toContain('FAIL  unit/integration tests (spawnSync bun ENOENT');
    expect(output).toContain('release:check FAILED \u2014');
    expect(output).toContain('NOT RELEASEABLE.');
  });

  it('stops after one invocation when the first gate exits nonzero', () => {
    const { status, output, invocations } = runReleaseCheck(1);

    expect(status).toBe(1);
    expect(invocations).toEqual(['test']);
    expect(output).toContain('FAIL  unit/integration tests (exit 1,');
  });

  it('runs all eight gates in order when they pass', () => {
    const { status, output, invocations } = runReleaseCheck(0);

    expect(status).toBe(0);
    expect(invocations).toEqual([
      'test',
      'run typecheck',
      'run build',
      'run test:e2e',
      'run release:package',
      'run test:package-smoke',
      'run test:fresh-install',
      'run test:v5',
    ]);
    expect(output).toContain('release:check PASSED \u2014 all 8 release gates green.');
  });
});
