import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { trailAgentV1Dataset } from '../../packages/shared/src/evaluation/datasets/trail-agent-v1.ts';
import { deepResearchGoldV1Dataset } from '../../packages/shared/src/evaluation/datasets/deep-research-gold-v1.ts';
import { SCREENING_STRATEGIES } from '../../packages/shared/src/screening/strategies.ts';
import { RESEARCH_STRATEGIES } from '../../packages/shared/src/strategies/presets.ts';

const source = (name: string) => readFileSync(join(import.meta.dir, '../..', name), 'utf8');

it('rejects a bare custom property as a Tailwind z-index value in renderer source', () => {
  const invalid = /(?:^|[^\w-])z-\[\s*--[\w-]+\s*\]/;
  expect(invalid.test('hover:z-[--dialog]')).toBe(true);
  expect(invalid.test('z-[var(--dialog)] z-(--menu)')).toBe(false);
  const root = join(import.meta.dir, '../..');
  const failures: string[] = [];
  const checked = new Set<string>();
  const files = ['packages/ui/src', 'apps/electron/src/renderer'].flatMap(dir =>
    Array.from(new Bun.Glob('**/*.{tsx,ts}').scanSync(join(root, dir)), name => join(dir, name))
  );
  for (const file of files) {
    if (/\.(?:test|spec)\.tsx?$/.test(file)) continue;
    checked.add(file.replaceAll('\\', '/'));
    const ast = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest);
    function visit(node: ts.Node) {
      if ((ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) && invalid.test(node.text)) {
        failures.push(file + ':' + (ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1));
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  expect(checked.has('packages/ui/src/components/primitives/Dialog.tsx')).toBe(true);
  expect(failures).toEqual([]);
});

it('keeps decorative fields free of animation loops, canvas and rendering libraries', () => {
  for (const file of ['AgentAmbientField.tsx', 'SubtleDotField.tsx', 'ContentReveal.tsx', 'useMotionVisibility.ts']) {
    const code = source('packages/ui/src/components/motion/' + file);
    const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest);
    function visit(node: ts.Node) {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        expect(['react', './useMotionVisibility']).toContain(node.moduleSpecifier.text);
      }
      if (ts.isIdentifier(node)) {
        expect(['canvas', 'getContext', 'requestAnimationFrame', 'setInterval']).not.toContain(node.text);
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
});

it('checks advertised dataset, screening and strategy counts against the shipped catalogs', () => {
  const data = trailAgentV1Dataset.cases.length;
  expect(deepResearchGoldV1Dataset.cases.length).toBeGreaterThan(0);
  const tasks = SCREENING_STRATEGIES.length;
  const strategies = Object.keys(RESEARCH_STRATEGIES).length;
  for (const lang of ['en', 'tr']) {
    const doc = source('README.' + lang + '.md');
    expect(doc.match(/\*\*(\d+) (?:cases|vaka)\*\*/)?.[1]).toBe(String(data));
    expect(doc.match(/\*\*(\d+) (?:deterministic|deterministik) /)?.[1]).toBe(String(tasks));
    expect(doc.match(/\*\*(\d+) (?:strategies|strateji):/)?.[1]).toBe(String(strategies));
  }
});

for (const file of ['apps/electron/src/main/index.ts', 'apps/electron/launcher/start.cjs']) {
  it('keeps renderer privileges explicit in ' + file, () => {
    const ast = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest);
    let windows = 0;
    function property(node: ts.Node | undefined, key: string) {
      if (!node || !ts.isObjectLiteralExpression(node)) throw Error('Expected window options');
      const matches = node.properties.filter(p => ts.isPropertyAssignment(p) && p.name.getText(ast) === key);
      expect(matches, key).toHaveLength(1);
      expect(node.properties.some(ts.isSpreadAssignment)).toBe(false);
      return (matches[0] as ts.PropertyAssignment).initializer;
    }
    function visit(node: ts.Node) {
      if (ts.isNewExpression(node) && node.expression.getText(ast) === 'BrowserWindow') {
        windows++;
        const prefs = property(node.arguments?.[0], 'webPreferences');
        expect(property(prefs, 'sandbox').kind).toBe(ts.SyntaxKind.TrueKeyword);
        expect(property(prefs, 'contextIsolation').kind).toBe(ts.SyntaxKind.TrueKeyword);
        expect(property(prefs, 'nodeIntegration').kind).toBe(ts.SyntaxKind.FalseKeyword);
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
    expect(windows).toBeGreaterThan(0);
  });
}

it('resolves the desktop executable locally and honors an explicit Pi command', () => {
  const launcher = source('start-trail.cmd').replaceAll('\r', '');
  expect(launcher).toMatch(/if not defined FINAGENT_PI_COMMAND \(\n[^\n]*bunx\.exe[^\n]*\n\)/i);
  expect(launcher).toContain('if exist "%LOCALAPPDATA%\\Programs\\longbridge\\longbridge.exe"');
  expect(launcher).toContain('set "FINAGENT_FORCE_PROD_LOAD=1"');
  expect(launcher).toContain('apps\\electron\\launcher\\start.cjs');
});
