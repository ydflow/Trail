import { expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

it('diagnoses a missing CLI with a real subprocess and an empty PATH', () => {
  const home = mkdtempSync(join(tmpdir(), 'trail-no-cli-'));
  const path = join(home, 'empty');
  mkdirSync(path);
  try {
    const module = pathToFileURL(join(import.meta.dir, 'executor.ts')).href;
    const probe = `
      import { executeLongBridge } from ${JSON.stringify(module)};
      if (Bun.which('longbridge')) throw new Error('Expected an isolated PATH');
      try { await executeLongBridge(['--version']); }
      catch (error) { process.stdout.write(error.code); }
    `;
    const env = {
      ...Object.fromEntries(['SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT'].map(key => [key, process.env[key]])),
      PATH: path, USERPROFILE: home, HOME: home, TEMP: home, TMP: home, APPDATA: home, LOCALAPPDATA: home,
    };
    const child = Bun.spawnSync([process.execPath, '--no-env-file', '-e', probe], { env, cwd: home });
    expect(child.exitCode, child.stderr.toString()).toBe(0);
    expect(child.stdout.toString()).toBe('LONGBRIDGE_NOT_INSTALLED');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
