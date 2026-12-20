import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'bun:test';
import { loadFinagentEnv } from './loadEnv.ts';

const touchedKeys = new Set<string>();

afterEach(() => {
  for (const key of touchedKeys) {
    delete process.env[key];
  }
  touchedKeys.clear();
});

describe('loadFinagentEnv', () => {
  it('defaults the Windows workspace to local only after loading the selected profile', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trail-workspace-'));
    const provider = () => process.env.FINAGENT_AGENT_PROVIDER;
    const original = { ...process.env };
    try {
      const file = join(dir, 'trail.env');
      process.env.FINAGENT_ENV_FILE = file;
      delete process.env.FINAGENT_AGENT_PROVIDER;
      loadFinagentEnv({ workspace: true });
      expect(provider()).toBe('local');
      loadFinagentEnv({ workspace: true, workspaceHasPi: true });
      expect(provider()).toBe('local'); // an explicit local setting always wins
      delete process.env.FINAGENT_AGENT_PROVIDER;
      loadFinagentEnv({ workspace: true, workspaceHasPi: true });
      expect(provider()).toBe('pi-runtime');
      process.env.FINAGENT_AGENT_PROVIDER = 'local';
      writeFileSync(file, 'FINAGENT_AGENT_PROVIDER=pi-runtime\n');
      loadFinagentEnv({ workspace: true });
      expect(provider()).toBe('local');
      delete process.env.FINAGENT_AGENT_PROVIDER;
      loadFinagentEnv({ workspace: true });
      expect(provider()).toBe('pi-runtime');
    } finally {
      for (const key of ['FINAGENT_AGENT_PROVIDER', 'FINAGENT_ENV_FILE']) {
        if (original[key] === undefined) delete process.env[key];
        else process.env[key] = original[key];
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loads .env.local values without overriding shell-provided env', () => {
    const dir = mkdtempSync(join(tmpdir(), 'finagent-env-'));
    touchedKeys.add('FINAGENT_TEST_ENV_KEY');
    touchedKeys.add('FINAGENT_TEST_SHELL_KEY');

    process.env.FINAGENT_TEST_SHELL_KEY = 'shell';
    writeFileSync(join(dir, '.env'), [
      'FINAGENT_TEST_ENV_KEY=base',
      'FINAGENT_TEST_SHELL_KEY=file',
    ].join('\n'));
    writeFileSync(join(dir, '.env.local'), 'FINAGENT_TEST_ENV_KEY="local"\n');

    try {
      loadFinagentEnv({ roots: [dir] });
      expect(process.env.FINAGENT_TEST_ENV_KEY).toBe('local');
      expect(process.env.FINAGENT_TEST_SHELL_KEY).toBe('shell');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not walk into parent directories implicitly', () => {
    const parent = mkdtempSync(join(tmpdir(), 'finagent-env-parent-'));
    const child = join(parent, 'child');
    touchedKeys.add('FINAGENT_TEST_PARENT_KEY');

    writeFileSync(join(parent, '.env'), 'FINAGENT_TEST_PARENT_KEY=parent\n');

    try {
      loadFinagentEnv({ cwd: child });
      expect(process.env.FINAGENT_TEST_PARENT_KEY).toBeUndefined();
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});
