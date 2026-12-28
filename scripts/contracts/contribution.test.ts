import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { missingEvidence } from './pr-evidence.ts';

const read = (name: string) => readFileSync(join(import.meta.dir, '../../.github', name), 'utf8');
const yaml = (name: string) => Bun.YAML.parse(read(name + '.yml'));
type Input = {
  id?: string;
  validations?: { required?: boolean };
  attributes?: { options?: { required?: boolean }[] };
};

const required = {
  '01-bug-report': ['version', 'os', 'runtime', 'environment', 'reproduction', 'expected-actual', 'checks'],
  '02-feature-request': ['area', 'scenario', 'outcome', 'minimal-scope'],
  '03-data-quality': ['version-provider', 'symbol', 'time', 'mismatch', 'reproduction'],
  '04-research-proposal': ['hypothesis', 'references', 'experiment', 'metrics', 'safety', 'results'],
};

for (const [name, fields] of Object.entries(required)) {
  it('requires the core fields of ' + name, () => {
    const { body } = yaml('ISSUE_TEMPLATE/' + name) as { body: Input[] };
    for (const id of fields) {
      const inputs = body.filter(input => input.id === id);
      expect(inputs, id).toHaveLength(1);
      const input = inputs[0];
      if (id === 'checks') expect(input.attributes?.options?.[0]?.required).toBe(true);
      else expect(input.validations?.required, id).toBe(true);
    }
  });
}

it('disables blank issues', () => {
  expect(yaml('ISSUE_TEMPLATE/config')).toMatchObject({ blank_issues_enabled: false });
});

it('keeps the contracts active when PR workspace checks skip documentation', () => {
  const { jobs } = yaml('workflows/pr') as {
    jobs: Record<string, { if?: string; steps: { run?: string }[] }>;
  };
  for (const id of ['contracts', 'quantitative-contracts', 'sdk-contracts']) {
    expect(jobs[id].if, id).toBeUndefined();
    expect(jobs[id].steps.some(step => typeof step.run === 'string'), id).toBe(true);
  }
  expect(jobs.contracts.steps.map(s => s.run)).toContain('bun run test:contracts');
  for (const job of ['typecheck', 'focused-tests', 'secret-scan']) {
    expect(jobs[job].if, job).toContain('needs.pr-changes.outputs.docs_only');
  }
});

it('ignores the PR template examples, comments and unsupported success claims', () => {
  const blank = read('pull_request_template.md');
  expect(missingEvidence(blank)).toEqual(['Bun 版本', '操作系统', '验证命令', '可核对的运行结果']);
  expect(missingEvidence('已测试 <!-- Bun 1.4.2 Windows bun test 3 passed -->')).toHaveLength(4);
  expect(missingEvidence('Bun 1.4.2 / Ubuntu\nbun run typecheck → exit 0')).toEqual([]);
  expect(missingEvidence('Bun：1.4.2\nOS：Windows 11\nbun test app.test.ts\n3 通过')).toEqual([]);
});

it('only requests a screenshot when the author declares a visual change', () => {
  const report = 'Bun 1.4.2 macOS\nbun test → 3 passed / 0 failed\n';
  const visible = report + '- [x] 本 PR 有可见 UI 变化，已提供修改后的 UI 截图';
  expect(missingEvidence(report + '- [x] 本 PR 无可见 UI 变化')).toEqual([]);
  expect(missingEvidence(visible)).toHaveLength(1);
  expect(missingEvidence(visible + '\n![after](https://example.org/screen.png)')).toEqual([]);
});
