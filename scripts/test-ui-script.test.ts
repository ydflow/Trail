import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

it('runs UI tests in isolation, like the full unit test run', () => {
  expect(pkg.scripts['test:ui']).toBe('bun test --isolate packages/ui');
});
