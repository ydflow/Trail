import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { input, renderExample } from '../example-report.ts';

const repo = resolve(import.meta.dir, '../..');
const folder = 'docs/examples/a-share-report/';
const read = (path: string) => readFileSync(join(repo, path), 'utf8').replaceAll('\r\n', '\n');

it('rebuilds the published report twice from the same synthetic input', () => {
  const published = read(folder + 'report.md');
  expect(renderExample(input)).toBe(published);
  expect(renderExample(structuredClone(input))).toBe(published);
});

it('labels the synthetic data first and keeps the conclusion, risks and evidence', () => {
  const published = read(folder + 'report.md');
  expect(published.split('\n')[0]).toContain('合成数据');
  expect(published).toContain('合同负债同比 −32%，销售收现同比 +6%');
  for (const heading of ['## Risks', '## Evidence']) {
    expect(published.split(heading + '\n\n')[1]).toStartWith('- ');
  }
});

it('traces each evidence line to a run in the input and follows a changed amount', () => {
  const evidence = read(folder + 'report.md').split('## Evidence\n')[1].split('\n').filter(line => line.startsWith('- '));
  expect(evidence).toHaveLength(input.runs.length);
  const expected = ['(156.40 − 230.00) ÷ 230.00 × 100% = −32%', '(551.20 − 520.00) ÷ 520.00 × 100% = +6%'];
  for (const [i, run] of input.runs.entries()) {
    expect(evidence[i]).toContain(expected[i] + ' — ' + run.capabilityId + ' (run ' + run.runId + ')');
  }
  const changed = structuredClone(input);
  changed.runs[0].current.value = 345;
  expect(renderExample(changed)).toContain('(345.00 − 230.00) ÷ 230.00 × 100% = +50%');
});

it('links both READMEs to the report, its input and its script', () => {
  for (const readme of ['README.md', 'README.en.md']) {
    expect(read(readme).split('](' + folder + 'report.md)'), readme).toHaveLength(2);
  }
  const published = read(folder + 'report.md');
  expect(published).toContain('](input.json)');
  expect(published).toContain('](../../../scripts/example-report.ts)');
});
