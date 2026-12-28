import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const src = resolve(import.meta.dir, '..');
const longbridge = resolve(src, '../../longbridge-tools');

function restricted(file: string, specifier: string) {
  const [name] = specifier.split('?');
  if (name.startsWith('node:') || isBuiltin(name)) return true;
  for (const pkg of ['electron', '@finagent/longbridge-tools']) {
    if (name === pkg || name.startsWith(pkg + '/')) return true;
  }
  const target = resolve(dirname(file), name);
  return target === longbridge || target.startsWith(longbridge + sep);
}

function moduleReference(node: ts.Node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal;
  if (!ts.isCallExpression(node)) return;
  const callee = node.expression;
  if (callee.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(callee) && callee.text === 'require') ||
      (ts.isPropertyAccessExpression(callee) && callee.name.text === 'require' &&
        ts.isIdentifier(callee.expression) && ['module', 'window', 'globalThis'].includes(callee.expression.text))) {
    return node.arguments[0];
  }
}

function violations(file: string, source: string) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const errors: string[] = [];
  function visit(node: ts.Node) {
    const ref = moduleReference(node);
    if (ref && (!ts.isStringLiteralLike(ref) || restricted(file, ref.text))) {
      const { line } = ast.getLineAndCharacterOfPosition(ref.getStart(ast));
      errors.push(`${relative(src, file)}:${line + 1} ${ref.getText(ast)}`);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return errors;
}

it.each([
  "import 'node:fs'",
  "import type { Stats } from 'fs'",
  "export * from 'electron/renderer'",
  "export { getQuote } from '@finagent/longbridge-tools'",
  "import fs = require('fs/promises')",
  "type Window = import('electron').BrowserWindow",
  "void import(`@finagent/longbridge-tools/src/index`)",
  "function load() { return require('child_process') }",
  "module.require('fs')",
  "window.require('electron')",
  "import '../../longbridge-tools/src/executor'",
  "import('node:' + name)",
])('rejects privileged or unverifiable module references in %s', source => {
  expect(violations(resolve(src, 'example.tsx'), source)).toHaveLength(1);
});

it('ignores comments, UI strings and browser dependencies', () => {
  expect(violations(resolve(src, 'example.tsx'), `
    // import 'node:fs'
    import type { Message } from '@finagent/core';
    export * from './electron';
    const view = <p>require('fs')</p>;
    void import('pdfjs-dist/legacy/build/pdf.mjs');
  `)).toEqual([]);
});

it('keeps privileged imports out of production UI modules', () => {
  const files = ts.sys.readDirectory(src,
    ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'],
    ['test', '**/__tests__', '**/*.test.*', '**/*.spec.*']);
  expect(files.length).toBeGreaterThan(0);
  expect(files.flatMap(file => violations(file, readFileSync(file, 'utf8')))).toEqual([]);
}, 15_000);
