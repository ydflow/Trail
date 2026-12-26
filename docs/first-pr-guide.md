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

The PR description must say at least:
 
- what you changed;
- why you changed it;
- the related issue, if there is one;
- what you did to verify it;
- known unfinished items or follow-up work, if any.

If your PR completes only one independent part of a large issue, say so clearly in the scope section. You do not need to widen the change just to "close the whole issue".
 
The [PR template](../.github/pull_request_template.md) covers all of this. The guide below provides a guide of the headers in Chinese and what to write under them.
 
### 改动说明 (What changed)
 
Write what you changed and why.
 
### 关联 Issue (Related issue)
 
Write the issue your PR is for, for example `Closes #<issue number>` or `Related to #<issue number>`.
 
### 测试报告（正式审核前必填）(Test report, required before a formal review)
 
Fill in three parts:
 
- **环境** (Environment):
	- your Bun version
	- your operating system.
- **实际执行命令与结果** (Commands actually run, and results): the real commands, with pass/fail counts.
- **已知失败 / Baseline（如有）**(Known failures / baseline, if any): which tests fail, whether they also fail on `main`, and why they are unrelated to your PR.

### UI 截图（仅可见 UI 变化时必填）(UI screenshots, required only for visible UI changes)
 
Select the option that matches the visible change. Include the updated screen in the description or a comment. For an existing screen, a before image helps reviewers compare the two versions.

### Scope / 后续 (Scope and follow-up)
 
Write what this PR does not cover, if it finishes only part of a larger issue.

## 4. UI changes and screenshots

Show the most important changed states, including loading and error views if relevant. Logic, validation, data binding, tests and refactors that leave the appearance unchanged need no screenshots.

## 5. Tests and CI

### A sample test that runs without a network connection

Install [Bun](https://bun.sh) (CI uses version 1.4.2), then run `bun install` in the top-level folder of the repository, as in [Run from source](../README.en.md#run-from-source) in the README. The build step listed there is not needed for this example.

Then run:
```bash
bun test packages/shared/src/symbol-validation.test.ts
```

It runs five quick checks on how stock codes are validated, and it needs no internet connection once the dependencies are installed.

An example test report:

```text
Environment: Bun 1.4.2 / Ubuntu 26.04.1 LTS (WSL2 on Windows)

bun test packages/shared/src/symbol-validation.test.ts
→ 5 passed / 0 failed
```
More commands are listed under [Development commands](../README.en.md#development-commands) in the README.

### What CI checks

Merge to `main` through a PR. [PR checks](../.github/workflows/pr.yml) selects jobs based on changed paths. The full suite is advisory on PRs. Explain pre-existing failures and fix regressions introduced by your changes.

### When stronger verification is needed

Provide stronger verification when your change involves:

- financial calculations and data correctness;
- secrets, privacy or permission boundaries;
- data migration or persistence;
- real connection to providers or external APIs;
- key execution paths of agents, evaluations or tool calling;
- changes that can lose data or cannot be undone.

These PRs do not necessarily need a large, complete E2E test, but they should include at least a smoke or integration result that exercises the real boundary or the key integration path.

## 6. Keeping changes easy to merge

- Small PRs are preferred. Do not refactor lots of unrelated code along the way.
- Do not widen the scope for the sake of perfecting performance or architecture, unless there is an obvious problem.
- When you add a protocol or public type, keep it backward compatible, and migrate in parallel if needed.
- For stacked PRs (PRs that build on one another), state the dependencies clearly. When the earlier PR is merged, rebase promptly to avoid duplicate commit history.

## 7. Security

Do not commit real API keys, tokens, cookies, private keys, database connection strings, or screenshots and logs that contain sensitive information.

To test secret redaction, use clearly fake fixtures and keep them inside test files.
