import { existsSync, mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Captures may include source pages. Check the existing ancestor before creating a new directory.
export function filingOutput(path, checkout = fileURLToPath(new URL('../../../', import.meta.url))) {
  if (!path?.trim()) throw Error('Set TRAIL_TEST_OUTPUT to an empty directory outside the checkout');
  const output = resolve(path);
  let parent = output;
  while (!existsSync(parent)) {
    const next = dirname(parent);
    if (next === parent) throw Error('Missing output volume');
    parent = next;
  }
  const root = realpathSync(checkout);
  const check = target => {
    const delta = relative(root, realpathSync(target));
    if (!isAbsolute(delta) && delta !== '..' && !delta.startsWith('..' + sep)) {
      throw Error('Filing evidence must stay outside the checkout');
    }
  };
  check(parent);
  mkdirSync(output, { recursive: true });
  check(output);
  if (readdirSync(output).length) throw Error('Use an empty filing evidence directory');
  return output;
}
