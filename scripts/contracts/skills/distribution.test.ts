import { afterAll, expect, it } from 'bun:test';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { root } from './cli.ts';

// Use only distributed files. Node has neither workspace aliases nor Bun globals.
const cwd = mkdtempSync(join(tmpdir(), 'trail-skill-distribution-'));
afterAll(() => rmSync(cwd, { recursive: true, force: true }));
const modules = Array.from(new Bun.Glob('**/*.ts').scanSync({ cwd: root, onlyFiles: true }))
  .filter(path => !path.includes('.test.')).map(path => path.replaceAll('\\', '/'));
for (const path of modules) cpSync(join(root, path), join(cwd, path));

function run(args: string[], stdin?: unknown) {
  const result = Bun.spawnSync(['node', ...args], {
    cwd, stdin: stdin ? Buffer.from(JSON.stringify(stdin)) : 'ignore',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
  });
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  return JSON.parse(result.stdout.toString());
}

it('loads the offline calculations from the skill tree alone', () => {
  const check = `
    for (const path of process.argv.slice(1)) await import('./' + path);
    const { project } = await import('./longbridge-fundamentals/scripts/valuation.ts');
    console.log(JSON.stringify(project({ units: 10, unitPrice: 30, cogsRate: .4, researchRate: .1,
      otherOpex: 50, tax: .25, depreciation: 5, capex: 9, changeInWorkingCapital: 10 })));
  `;
  expect(run(['--input-type=module', '-e', check, ...modules])).toMatchObject({ ebit: 100, fcff: 61 });
});

it('reads a calendar without the development runtime or the live market', () => {
  writeFileSync(join(cwd, 'events.json'), JSON.stringify({
    now: Date.parse('2026-05-08T14:00:00Z') / 1000, displayZone: 'Asia/Shanghai',
    markets: { HK: { timeZone: 'Asia/Hong_Kong', start: '2026-05-08', end: '2026-05-11' } },
    holdings: [], watchlist: [], events: [],
  }));
  expect(run(['longbridge-research/scripts/calendar.ts', 'events.json'])).toMatchObject({ timeline: [] });
});

it('can screen an empty input from stdin without fabricating candidates', () => {
  const report = run(['longbridge-value-investing/scripts/value.ts', '-'], {
    data: { kind: 'grahamScreen', rows: [] }, language: 'zh-CN',
  });
  expect(report.body).toMatchObject({ ranked: [], checked: [], total: 0 });
  expect(report.disclaimer).toContain('不构成投资建议');
});
