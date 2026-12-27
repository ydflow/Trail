import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dir, '../..');

it('declares imports of workspace packages independently of TypeScript path aliases and hoisting', () => {
  const missing = new Set<string>();
  const extensions = new Set<string>();
  for (const file of new Bun.Glob('{apps,packages}/*/package.json').scanSync({ cwd: root })) {
    const manifest = JSON.parse(readFileSync(join(root, file), 'utf8'));
    const src = resolve(root, file, '../src');
    for (const rel of new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: src })) {
      if (/\.(?:test|spec)\./.test(rel)) continue;
      const source = readFileSync(join(src, rel), 'utf8');
      for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
        const dependency = fileName.match(/^@finagent\/[^/]+/)?.[0];
        if (!dependency || dependency === manifest.name) continue;
        if (manifest.name === '@finagent/pi-extension') extensions.add(fileName);
        if (!manifest.dependencies?.[dependency] && !manifest.peerDependencies?.[dependency]) {
          missing.add(manifest.name + ' → ' + dependency);
        }
      }
    }
  }
  expect([...missing].sort()).toEqual([]);
  expect(extensions.has('@finagent/core')).toBe(true);
  // Pi loads the source using Node resolution outside Bun's tsconfig-aware loader.
  const check = Bun.spawnSync(['node', '-e', 'for (const key of process.argv.slice(1)) require.resolve(key)', ...extensions], {
    cwd: join(root, 'packages/pi-extension/src'),
  });
  expect(check.exitCode, check.stderr.toString()).toBe(0);
});
