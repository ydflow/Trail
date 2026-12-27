import { expect, it } from 'bun:test';
import { measureTrial } from './trial.ts';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const [name, marker] of [
  ['research-fetch', 'manifest.json'],
  ['research-fetch', 'trials.jsonl'],
  ['research-fetch', 'summary.json'],
  ['research-fetch', 'payloads'],
  ['research-fetch', 'source-snapshot'],
  ['verify-research-citations', 'original.json'],
] as const) {
  it(name + ' refuses to mix evidence before accessing any CLI: ' + marker, () => {
    const home = mkdtempSync(join(tmpdir(), 'trail-bench-'));
    try {
      const out = join(home, 'samples');
      mkdirSync(out);
      writeFileSync(join(out, marker), 'keep');
      const script = join(import.meta.dir, name + '.ts');
      const args = name === 'research-fetch' ? ['--out', out] : [out];
      const result = Bun.spawnSync([process.execPath, '--no-env-file', script, ...args], {
        cwd: home, timeout: 5000,
        env: {
          HOME: home, USERPROFILE: home, TMP: home, TEMP: home, PATH: home, APPDATA: home, LOCALAPPDATA: home,
          SystemRoot: process.env.SystemRoot, COMSPEC: process.env.COMSPEC, PATHEXT: process.env.PATHEXT,
        },
      });
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString()).toMatch(/error: Use a (?:new --out|fresh output) directory/);
      expect(readdirSync(out)).toEqual([marker]);
      expect(readFileSync(join(out, marker), 'utf8')).toBe('keep');
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
}

it('excludes synthesis from retrieval, and serialization and disk writes from both clocks', async () => {
  let time = 0;
  const finished = await measureTrial(async mark => {
    mark('fetching');
    time += 25;
    mark('synthesizing');
    time += 12;
    return { toJSON() { time += 400; return { evidence: 3 }; } };
  }, () => time);
  expect(time).toBe(37);
  const out = mkdtempSync(join(tmpdir(), 'trail-measured-'));
  try {
    writeFileSync(join(out, 'sample.json'), JSON.stringify(finished.result));
    time += 100;
    expect(time).toBe(537);
    expect(finished).toMatchObject({ fetchMs: 25, wallMs: 37 });
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

it('retains failures but emits no fetch duration for missing or reversed markers', async () => {
  let time = 50;
  const row = await measureTrial(async mark => {
    mark('fetching');
    time += 10;
    throw new Error('offline');
  }, () => time);
  expect(row).toEqual({ fetchMs: null, wallMs: 10, exception: 'offline', result: undefined });
  const reversed = await measureTrial(async mark => {
    mark('synthesizing');
    time += 1;
    mark('fetching');
  }, () => time);
  expect(reversed.fetchMs).toBeNull();
});
