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

it('uses shared feedback, surface and reduced-motion durations with a single small reveal', () => {
  const styles = (file: string) => parse(readFileSync(join(import.meta.dir, '../../styles', file), 'utf8'));
  for (const root of [styles('index.css'), sheet]) {
    const imports: string[] = [];
    root.walkAtRules('import', rule => { imports.push(rule.params.split('/').at(-1)!.replace(/['"]/g, '')); });
    expect(imports).toContain('theme.css');
    expect(imports).toContain('motion.css');
  }
  const motion = styles('motion.css');
  for (const [name, duration] of [['fast', 120], ['base', 160], ['content', 220]] as const) {
    const values: string[] = [];
    for (const root of [styles('theme.css'), motion]) {
      root.walkDecls('--motion-' + name, d => { values.push(d.value); });
    }
    expect(values).toEqual([duration + 'ms', '0s']);
  }
  const reveal: string[] = [];
  sheet.walkAtRules('keyframes', keyframes => {
    if (keyframes.params === 'trail-motion-content-reveal') {
      keyframes.walkDecls('transform', d => { reveal.push(d.value); });
    }
  });
  expect(reveal).toHaveLength(2);
  expect(reveal[0]).toMatch(/^translate3d\(0, [0-4]px, 0\)$/);
  expect(reveal[1]).toBe('translate3d(0, 0, 0)');
});
