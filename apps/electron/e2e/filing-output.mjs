import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const annualOriginal = {
  period: '2025-12-31', published: '2026-04-17',
  hash: '474905deeaf0f875fc0a1b097a626c0c7852c427faadc5d7fc7816cbf45ea288',
};

export function checkOriginal({ file, period, hash }) {
  if (!file || createHash('sha256').update(readFileSync(file)).digest('hex') !== hash) {
    throw Error('Unexpected filing original for ' + period);
  }
}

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
