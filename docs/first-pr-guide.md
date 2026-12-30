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

To see why two Markdown files trigger different jobs, run the [path classifier](../scripts/contracts/pr_paths.py) from the repository root with Python 3. Each call models a PR changing just one file. On Windows, use `py -3` in place of `python3`.

```sh
python3 -B -c "from scripts.contracts.pr_paths import classify; print(classify(b'docs/first-pr-guide.md\0')); print(classify(b'docs/releases/windows-preview.md\0'))"
```

- `docs/first-pr-guide.md` sets `docs_only=True` and `windows=False`. The **Agent and desktop contracts** job still runs. GitHub skips **Offline Electron**.
- `docs/releases/windows-preview.md` sets `docs_only=False` and `windows=True`. The `docs/releases/windows-` prefix opts the PR into Windows checks, including the packaged preview check.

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

## 8. Adding a financial tool

The agent's financial tools are generated from a shared list of capabilities. You do not write a tool file or call `registerTool` yourself. This section follows one existing tool: the capability `market.kline`, which the agent sees as `get_kline`. CONTRIBUTING.md has no matching section.

### From capability to Pi tool

1. **Definition.** [market-kline.ts](../packages/shared/src/capabilities/manifests/market-kline.ts) declares `id: 'market.kline'`, `toolName: 'get_kline'`, the `inputSchema` and the `execute` function. Trail uses the ID in its own code. The model calls the tool name.
2. **List.** [manifests/index.ts](../packages/shared/src/capabilities/manifests/index.ts) includes it in `createPhaseOneCapabilities`. [capabilities/index.ts](../packages/shared/src/capabilities/index.ts) joins this list and the [phase-two list](../packages/shared/src/capabilities/manifests/phase-two.ts) into `fullCapabilities`.
3. **Tool.** `createCapabilityTools` in [pi-tools.ts](../packages/shared/src/capabilities/pi-tools.ts) turns each capability into one tool. `toolName` becomes `name` and `inputSchema` becomes `parameters`.
4. **Privacy.** The [Pi extension](../packages/pi-extension/src/index.ts) passes the generated tools through `wrapToolsWithPrivacy`. At the `minimal` and `standard` levels it removes the raw data of portfolio tools, which it recognizes by [their names](../packages/shared/src/evaluation/redactor.ts). `get_kline` is not a portfolio tool, so its output stays the same.
5. **Registration.** `registerTools` in the same file registers every tool with Pi. The [extension entry](../.pi/extensions/finagent/index.ts) calls it. In the desktop app, `get_kline` for a mainland symbol such as `600519.SH` asks the app first, which answers if Tushare is enabled there. Otherwise the tool runs as described here, in the agent's own process.

### Where the arguments come from

For a question such as "Show the last 5 daily bars of 600519.SH", the model reads `parameters` and calls `get_kline` with `{ "symbol": "600519.SH", "period": "1d", "limit": 5 }`. The input is checked against `inputSchema` before `execute` runs.

| Argument | `inputSchema` | `execute` |
| --- | --- | --- |
| `symbol` | Required string | Trims it and changes it to upper case |
| `period` | Optional, one of `1m`, `5m`, `15m`, `1h`, `1d`, `1w` | Uses `1d` if it is missing |
| `limit` | Optional whole number from 1 to 1000 | Uses `100` if it is missing |

`execute` then passes the three values to a [fetcher](../packages/shared/src/capabilities/fetchers.ts). It uses `getKlineResult` if there is one, and `getKline` otherwise. The Pi extension builds its tools with the default fetchers, which call the Longbridge CLI.

The desktop app has its own [router fetchers](../packages/shared/src/providers/router-fetchers.ts). It uses them for its screens and for the mainland requests that it answers itself. A change there does not affect the agent's other calls, such as `get_kline` for a US or Hong Kong symbol.

### Steps for a new tool

1. Check whether a fetcher already returns the data. If not, add one first, as described in [Adding a fetcher](#adding-a-fetcher).
2. Add a factory such as `createMarketKlineCapability(fetchers)` in the `manifests` folder, with an `id` and a `toolName` that no other capability uses.
3. If the tool returns account data, set `category: 'portfolio'` and `auth: 'account'`, and choose a name that the privacy check recognizes, for example one that contains `portfolio` or `position`. The check removes only the raw data. The model still receives the `summary` text, so leave private details out of it.
4. Add the factory to one of the two lists. The Pi extension needs no change. For the phase-two list, also update the expected counts and `ID_TO_TOOL` in [phase-two.test.ts](../packages/shared/src/capabilities/phase-two.test.ts), and `ACCOUNT_IDS` if the tool returns account data.
5. Test it with an injected fetcher, as in [manifests.test.ts](../packages/shared/src/capabilities/manifests.test.ts). Then run `bun test --isolate packages/shared/src/capabilities packages/shared/src/providers packages/pi-extension/src` and `bun run typecheck`. Neither needs an account, and the tests alone do not find type errors.

### Adding a fetcher

A new fetcher needs changes in several places:

- **Data.** Write the function itself in the `longbridge-tools` package. `getKline`, for example, runs the CLI in [tools/kline.ts](../packages/longbridge-tools/src/tools/kline.ts), reads the output with a function in [parser.ts](../packages/longbridge-tools/src/parser.ts) and is exported from [index.ts](../packages/longbridge-tools/src/index.ts).
- **Agent.** Add it to `CapabilityFetchers` and the default fetchers in [fetchers.ts](../packages/shared/src/capabilities/fetchers.ts), and to [MarketDataService](../packages/shared/src/agent/market-data-service.ts).
- **Sample data.** Add it to `fetchers` in [research-replay.ts](../packages/shared/src/evaluation/research-replay.ts), `manifests.test.ts` and `phase-two.test.ts`.
- **Desktop app.** Add it to the router fetchers, which only pass a capability ID on to a provider. For market data, add the new ID to `MARKET_DATA_CAPABILITIES` and `DISPATCH` in the [Longbridge adapter](../packages/shared/src/providers/longbridge/adapter.ts), and update the expected count in [longbridge.test.ts](../packages/shared/src/providers/longbridge/longbridge.test.ts). For account data, add it to `BROKER_CAPABILITY_IDS` in [coverage.ts](../packages/shared/src/providers/coverage.ts) and to `invokeBroker` in [router.ts](../packages/shared/src/providers/router.ts) instead.

`bun run typecheck` reports a fetcher that is missing from any of these files. It does not report a missing ID. The tool then still works in Pi, but the app's own requests for it fail with `UNSUPPORTED_CAPABILITY`.

### Try it without market data credentials

This example replaces `getKline` with a function that returns one made-up bar. Save it as `kline-demo.ts` in the repository root, run `bun kline-demo.ts`, and delete the file afterwards.

```ts
import {
  createCapabilityTools,
  createPhaseOneCapabilities,
  defaultCapabilityFetchers,
} from './packages/shared/src/capabilities/index.ts';

const capabilities = createPhaseOneCapabilities({
  ...defaultCapabilityFetchers,
  getKline: async (options) => {
    console.log(options);
    return [{ symbol: options.symbol, timestamp: 1710000000, open: 10, high: 12, low: 9, close: 11, volume: 100 }];
  },
});
const tool = createCapabilityTools(capabilities).find(({ name }) => name === 'get_kline')!;
const result = await tool.execute(
  'demo-1',
  { symbol: '600519.SH', period: '1d', limit: 5 },
  new AbortController().signal
);
console.log(result.content[0].text);
```

The output starts with the arguments that reached the fetcher. The rest is the text the model receives.

These tests check the capability with injected data and the registration with Pi. They need no account:

```bash
bun test --isolate packages/shared/src/capabilities/manifests.test.ts packages/pi-extension/src/index.test.ts
```
