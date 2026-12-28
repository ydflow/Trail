import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ResearchReport } from '../packages/core/src/research.ts';
import { reportToMarkdown } from '../packages/shared/src/export/markdown.ts';
import input from '../docs/examples/a-share-report/input.json';

export { input };

export function renderExample({ notice, report, runs }: typeof input): string {
  const changes: string[] = [];
  const sections = runs.map(({ runId, capabilityId, current, prior, unit, ...run }) => {
    const yoy = Math.round((current.value - prior.value) / prior.value * 10000) / 100;
    const change = (yoy > 0 ? '+' : yoy < 0 ? '−' : '') + Math.abs(yoy) + '%';
    const [now, before] = [current.value.toFixed(2), prior.value.toFixed(2)];
    const claim = `${current.period} ${now} ${unit}，${prior.period} ${before} ${unit}，(${now} − ${before}) ÷ ${before} × 100% = ${change}`;
    changes.push(`${run.item}同比 ${change}`);
    return {
      key: runId,
      title: `${run.statement} · ${run.item}`,
      verdict: run.verdict,
      summary: `${current.period} ${now} ${unit}，同比 ${change}。${run.note}`,
      evidence: [{ runId, capabilityId, claim, fetchedAt: Date.parse(run.fetchedAt) }],
    };
  });
  const body = reportToMarkdown({
    ...report,
    generatedAt: Date.parse(report.generatedAt),
    summary: `${changes.join('，')}。${report.conclusion}`,
    sections,
    capabilityRuns: runs.map(({ runId, capabilityId }) => ({ runId, capabilityId, status: 'success' })),
    runStatus: 'completed',
  } as ResearchReport);
  return `> **合成数据示例。** ${notice}
>
> **生成方式：** [脚本](../../../scripts/example-report.ts)读取[合成输入](input.json)，算出同比，再用应用的 Markdown 导出函数生成下文。无需行情账号或模型密钥。
>
> **核对与重建：** Evidence 里的 \`run\` 编号就是输入中的 \`runId\`，可以据此找到两期金额并重算。安装 Bun 并运行 \`bun install --frozen-lockfile\` 后，在仓库根目录运行 \`bun scripts/example-report.ts\` 会重写本文件，输入不变时内容也不变。

${body}`;
}

if (import.meta.main) {
  writeFileSync(join(import.meta.dir, '../docs/examples/a-share-report/report.md'), renderExample(input));
}
