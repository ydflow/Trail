import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'postcss';

const sheet = parse(readFileSync(join(import.meta.dir, '../../../../../apps/electron/src/renderer/styles/index.css'), 'utf8'));

it('confines ambient animations to passive layers and respects reduced motion', () => {
  const decorations = ['.trail-motion-ambient', '.trail-motion-dot-field'];
  const animated = ['.trail-motion-ambient__halo', '.trail-motion-ambient__particle',
    '.trail-motion-dot-field__dot', '.trail-motion-content-reveal'];
  const found: string[] = [];
  const reduced = new Set<string>();
  const passive = new Set<string>();
  let paused = false;
  sheet.walkRules(rule => {
    const values = new Map<string, string>();
    rule.walkDecls(d => { values.set(d.prop, d.value); });
    if (/^trail-motion-/.test(values.get('animation') ?? '')) found.push(...rule.selectors);
    if (rule.selector === "[data-paused='true'] *") paused = values.get('animation-play-state') === 'paused';
    const media = rule.parent;
    if (media?.type === 'atrule' && media.name === 'media' && media.params === '(prefers-reduced-motion: reduce)'
        && values.get('animation') === 'none') {
      for (const s of rule.selectors) {
        if (s === '.trail-motion-content-reveal' || values.get('transition') === 'none') reduced.add(s);
      }
    }
    if (values.get('position') === 'absolute' && values.get('pointer-events') === 'none' && values.get('contain') === 'layout paint') {
      for (const s of rule.selectors) passive.add(s);
    }
  });
  expect(found.sort()).toEqual([...animated].sort());
  expect(paused).toBe(true);
  for (const s of decorations) expect(passive.has(s), s).toBe(true);
  for (const s of [...decorations, ...animated]) expect(reduced.has(s), s).toBe(true);
});
