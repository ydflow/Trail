import { expect, it } from 'bun:test';
import { createPackage } from '@electron/asar';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertNoBundledLongBridge } from './longbridge-package.mjs';

it('permits LongBridge skills but rejects CLI files in resources and ASAR', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'trail-package-'));
  try {
    const app = join(temp, 'app');
    const source = join(temp, 'source');
    const archive = join(app, 'app.asar');
    for (const dir of [app, source]) {
      mkdirSync(join(dir, 'skills', 'longbridge'), { recursive: true });
      writeFileSync(join(dir, 'skills', 'longbridge', 'SKILL.md'), 'fixture');
    }
    await createPackage(source, archive);
    expect(() => assertNoBundledLongBridge(app)).not.toThrow();

    writeFileSync(join(source, 'skills', 'longbridge', 'longbridge'), '');
    await createPackage(source, archive);
    expect(() => assertNoBundledLongBridge(app)).toThrow(/app\.asar.*longbridge/);

    rmSync(archive);
    writeFileSync(join(app, 'skills', 'LongBridge.EXE'), '');
    expect(() => assertNoBundledLongBridge(app)).toThrow(/LongBridge\.EXE/);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
