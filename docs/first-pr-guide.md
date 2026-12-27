# First pull request guide

Thank you for contributing to Trail. Trail is changing very quickly, so this is an English guide for new contributors to help you go from choosing an issue to submitting a reviewable PR. This guide is an English summary of the Chinese [CONTRIBUTING.md](../CONTRIBUTING.md). If anything differs, the Chinese file and the [PR template](../.github/pull_request_template.md) are the source of truth. 

**The goal of contributions should be to be small, clear, verifiable and easy to merge changes.**

## 1. Before you start

- If you have questions, use cases and technical approaches that are not decided yet, bring them up in [Discussions](https://github.com/ydflow/Trail/discussions). The [community guide](https://github.com/ydflow/Trail/discussions/38) has links for Q&As, product ideas, research and showcases.
- For reproducible bugs, data errors and development tasks with clear acceptance criteria, create an [issue](https://github.com/ydflow/Trail/issues/new/choose). When a discussion has settled on a scope, link an existing issue or create a small task, so the reasoning stays on record.
- Start from an existing issue. Before claiming, open the issue and check the `Assignees` field, the `claimed` label, and any branches or pull requests linked in the sidebar. Issues labeled `good first issue` are meant for newcomers.
- When you are ready to work on one, comment on the issue with `/claim` alone on the first line, and write your intended scope on the lines below. If nobody has been assigned to it, the bot assigns it to you, adds the `claimed` label and replies to you. If someone already holds the issue, it replies and names them.
- If someone else has already claimed the issue, discuss it with them first, so that two people do not work on the same thing.
- The bot posts a reminder if there is no open PR that mentions the issue number and no progress comment for 7 days. If you do not reply within 3 more days, it releases the claim. A short progress note, or a link to your PR, is enough.
- To give up on an issue, comment `/release` (or `/unclaim`) as the first line.
- Large issues can be split into several smaller PRs that can be merged on their own. You do not need to finish a whole roadmap in one go.

## 2. Commit messages

Write the commit description **in Chinese as much as you can**, so that the maintainers and Chinese-speaking contributors can read the messages quickly.

You can keep the Conventional Commit prefix in English, but write the rest in Chinese. For example:
```text
feat: 增加流式事件重连能力           (add reconnect support for streaming events)
fix: 修复投资组合回撤峰值计算         (fix the portfolio drawdown peak calculation)
refactor: 重构 Provider Router 接线   (refactor the Provider Router wiring)
ci: 收敛 PR 检查并降低无关报错         (narrow PR checks and reduce unrelated errors)
chore: 更新依赖与开发配置              (update dependencies and development config)
```

Principles for writing a commit message:
- One commit should express one clear purpose.
- Avoid vague messages such as `update`, `fix bug` or `changes`.
- English technical terms, class names and protocol names can stay in English. You do not have to translate them.

## 3. What a PR must contain

Use the [PR template](../.github/pull_request_template.md). Under 改动说明, explain what changed and why. Link the issue under 关联 Issue and describe any remaining work under Scope / 后续.

In 测试报告, include your OS, Bun version and the results of the commands you ran. For an existing failure, show a run on the same baseline and explain its relevance.

## 4. UI changes and screenshots

Use the UI 截图 section to identify visible changes. Attach the updated screen in the PR or a comment. Include loading and error states where relevant. A before image can help reviewers compare an existing screen. Changes with no visible effect need no screenshots.

## 5. Tests and CI

### A sample test that runs without a network connection

Install [Bun](https://bun.sh) and dependencies with `bun install --frozen-lockfile` in the repository root.
```bash
bun test packages/shared/src/symbol-validation.test.ts
```

Use the counts from your own run in the test report.
More commands are listed under [Development commands](../README.en.md#development-commands) in the README.

### What CI checks

Merge to `main` through a PR. [PR checks](../.github/workflows/pr.yml) selects jobs based on changed paths. The full suite is advisory on PRs. Explain pre-existing failures and fix regressions introduced by your changes.

### When stronger verification is needed

For calculations, permissions, provider calls, data migration or agent tool use, include an integration test or a smoke check at the affected boundary. Explain which parts used fixtures.

## 6. Keeping changes easy to merge

- Small PRs are preferred. Do not refactor lots of unrelated code along the way.
- Do not widen the scope for the sake of perfecting performance or architecture, unless there is an obvious problem.
- When you add a protocol or public type, keep it backward compatible, and migrate in parallel if needed.
- For stacked PRs (PRs that build on one another), state the dependencies clearly. When the earlier PR is merged, rebase promptly to avoid duplicate commit history.

## 7. Security

Do not commit real API keys, tokens, cookies, private keys, database connection strings, or screenshots and logs that contain sensitive information.

To test secret redaction, use clearly fake fixtures and keep them inside test files.
