import { expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dir, '../..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
type Step = { run?: string; 'working-directory'?: string; if?: string; env?: Record<string, string>; 'continue-on-error'?: boolean };
type Gate = { command: string; args: string[]; cwd: string; env?: Record<string, string> };

it('runs the local release gates in order before writing a release on a tag', () => {
  const plan = JSON.parse(execFileSync('bun', ['scripts/release-check.mjs', '--list'], { cwd: root, encoding: 'utf8' })) as Gate[];
  const pipeline = Bun.YAML.parse(read('.github/workflows/release.yml')) as { jobs: { release: { steps: Step[] } } };
  const steps = pipeline.jobs.release.steps;
  expect(plan.map(g => g.args.at(-1))).toEqual([
    '--isolate', 'typecheck', 'build', 'test:e2e', 'release:package', 'test:package-smoke', 'test:fresh-install', 'test:v5',
  ]);
  let index = -1;
  for (const gate of plan) {
    const command = [gate.command, ...gate.args].join(' ');
    const next = steps.findIndex(step => step.run === command);
    expect(next, command).toBeGreaterThan(index);
    const step = steps[next]!;
    expect(step['working-directory'] ?? '').toBe(relative(root, gate.cwd).replaceAll('\\', '/'));
    expect(step.if).toBeUndefined();
    expect(step['continue-on-error']).not.toBe(true);
    if (gate.env) expect(step.env).toMatchObject(gate.env);
    if (gate.args[0] === 'run') {
      const pkg = JSON.parse(readFileSync(join(gate.cwd, 'package.json'), 'utf8'));
      expect(pkg.scripts[gate.args[1]!]).toBeTruthy();
    }
    index = next;
  }
  expect(steps.findIndex(s => s.run?.includes('shasum -a 256 -c'))).toBeGreaterThan(index);
  for (const file of ['fresh-install.mjs', 'v5.mjs', 'interactions.mjs', 'typed-blocks.mjs']) {
    expect(read('apps/electron/e2e/' + file)).not.toMatch(/\b(?:pkill|killall|rmSync)\b/);
  }
});

it('ignores accounts and test profiles and rejects tracked private artifacts', () => {
  const samples = ['positions', 'assets', 'cash-flow', 'portfolio'].flatMap(name =>
    ['json', 'cmd.txt'].map(ext => 'packages/longbridge-tools/src/testing/fixtures/' + name + '.' + ext));
  const probes = [...samples, ...['', '-interactions', '-new'].map(s => 'apps/electron/e2e/.user-data' + s + '/state.json')];
  const result = execFileSync('git', ['check-ignore', '--no-index', '--', ...probes], { cwd: root, encoding: 'utf8' });
  expect(result.trim().split(/\r?\n/).sort()).toEqual([...probes].sort());
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 8 << 20 }).split('\0');
  expect(files.filter(f => samples.includes(f) || /(?:^|\/)(?:\.user-data[^/]*\/|\.env(?:\.[^/]+)?$)|\.(?:key|pem|pfx|p12)$/i.test(f))).toEqual([]);
});

it('tracks the Electron sources and keeps regenerated main and preload bundles out of the index', () => {
  const sources = ['main/index.ts', 'preload/index.ts'].map(p => 'apps/electron/src/' + p);
  const outputs = ['main/index.js', 'preload/index.cjs'].map(p => 'apps/electron/src/' + p);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/);
  expect(git('ls-files', '--', ...sources, ...outputs)).toEqual(sources);
  expect(git('check-ignore', '--', ...outputs)).toEqual(outputs);
});

it('reports only paths on a high-confidence secret match, including examples and tests', () => {
  const patterns = [
    'ghp_[A-Za-z0-9]{20,}', 'github_pat_[A-Za-z0-9_]{20,}', 'sk-[A-Za-z0-9]{20,}', 'AKIA[0-9A-Z]{16}',
    '-----BEGIN [A-Z ]*PRIVATE KEY-----', 'sk-lf-[[:alnum:]_-]{24,}', 'xox[baprs]-[[:alnum:]-]{24,}',
  ];
  const result = Bun.spawnSync(['git', 'grep', '--no-textconv', '-IlzE', '-e', patterns.join('|'), '--', '.'], { cwd: root });
  if (result.exitCode === 0) {
    const paths = result.stdout.toString().split('\0').filter(Boolean);
    throw new Error('Check possible credentials in ' + paths.join(', '));
  }
  expect(result.exitCode).toBe(1);
  expect(existsSync(join(root, '.git'))).toBe(true);
});

it('requires explicit catch handling in settings source files', async () => {
  const ts = await import('typescript');
  const settings = 'packages/ui/src/components/settings';
  const empty: string[] = [];
  const files = Array.from(new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: join(root, settings) }))
    .filter(path => !path.includes('.test.'));
  expect(files).toContain('SkillsView.tsx');
  for (const file of files) {
    const source = ts.createSourceFile(file, read(join(settings, file)), ts.ScriptTarget.Latest);
    const visit = (node: import('typescript').Node) => {
      if (ts.isCatchClause(node) && node.block.statements.length === 0) {
        empty.push(file + ':' + (1 + source.getLineAndCharacterOfPosition(node.getStart(source)).line));
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  expect(empty).toEqual([]);
});
