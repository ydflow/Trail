# Trail screenshots

[Model services](#model-services) · [Classic interface](#classic-interface) · [Chinese README](../../README.md) · [English README](../../README.en.md) · [Türkçe](../../README.tr.md)

## Model services

Captured on 20 December 2026 in a Windows Electron build of the [model services screen](../../packages/ui/src/components/settings/ModelsTab.tsx). The desktop ran in Chinese with an isolated profile and a loopback gateway. The API key is a test value and is masked. Provider addresses, model IDs and successful checks in these screens describe the test environment. The Windows v2.0.0 installers use the earlier settings screen.

| Screenshot | What to look for |
| --- | --- |
| [Provider overview](model-services-2026-12-20/model-services.png) | Eight presets, two saved models and a default model on the active provider card. |
| [Choose models](model-services-2026-12-20/narrow-editor.png) | Selecting a default model in a narrow window. |
| [Quick switch](model-services-2026-12-20/picker.png) | The search field has focus and the current model is marked in the provider group. |
| [Advanced settings](model-services-2026-12-20/advanced.png) | Per-model protocol, limits, reasoning and provider request settings. |
| [Manual entry](model-services-2026-12-20/manual.png) | A second provider can be saved without changing the current default. |
| [Dark mode](model-services-2026-12-20/dark-list.png) | A large catalog with a selected default, a search field and the option to show selected models only. |
| [Selection missing from the refreshed list](model-services-2026-12-20/unlisted.png) | The selected ID remains visible with a warning so the user can check it before removal. |

The [desktop test](../../apps/electron/e2e/model-services.mjs) covers the first five views. For large catalogs, see the [list tests](../../packages/ui/src/components/settings/ModelCatalog.test.tsx).

## Classic interface

The following record describes the 15 Windows screenshots taken on 16 October 2026 (Asia/Shanghai). The English and Turkish READMEs retain them in a dated, expandable gallery. The paths below refer to `ui-2026-10-16/`.

### Environment and data

- Windows, Bun 1.4.2, Node.js v24.19.0 and repository-pinned Electron 39. Source UI is the implementation merged at `9ecef6225ab35ea3631cef155bb8a5a17823759b`; the starting documentation revision for this follow-up was `ba458279e5b23416f2800e260f5118bbf671933d`.
- Actual desktop renderer with its preload bridge and main-process kernel, driven with repository-installed Playwright/CDP. Browser plugin not available. No generated UI images or injected financial values were used.
- Chinese UI and light theme.
- The isolated live profile uses the existing model credentials locally and Longbridge public NVDA data. The stored comprehensive report from the preceding live run is reopened, with a refreshed surrounding quote/chart; report evidence remains its original snapshot.
- Product demonstration screens use providers disabled in the separate local profile, allowing the UI's built-in sample fallback. Structured-answer screens additionally enable `FINAGENT_DEMO_DATA=1` so real local-agent tool execution generates typed blocks carrying sample badges.
- Portfolio amounts, holdings and risk comparisons are examples, not a real brokerage account. No credential files, real account identifiers or real account holdings are published.

### Complete replacement map

Each filename below replaces the root-level PNG with the same basename.

| Archived image | Captured state |
| --- | --- |
| [research.png](ui-2026-10-16/research.png) | Loaded NVDA chart, evidence and decision rail; previously generated real DeepSeek report, explicitly partial (15 completed capability calls, 1 failed). |
| [workspace.png](ui-2026-10-16/workspace.png) | Current Longbridge quote/K-line and a newly executed DeepSeek public quote answer. Missing provider timestamp is disclosed in the answer. |
| [sources.png](ui-2026-10-16/sources.png) | Source Inspector for that newly executed answer, with quote values, provider, timestamp status, lineage and snapshot hash. |
| [today.png](ui-2026-10-16/today.png) | Built-in sample overview, watchlist, events and briefs. |
| [portfolio.png](ui-2026-10-16/portfolio.png) | Sample account overview, allocation and holdings, visibly labeled as sample data. |
| [discover.png](ui-2026-10-16/discover.png) | Current screening task catalog; no live market-wide scan is implied. |
| [events.png](ui-2026-10-16/events.png) | Sample earnings and macro calendar. |
| [skills.png](ui-2026-10-16/skills.png) | Current skill list and capability readiness. |
| [evaluation.png](ui-2026-10-16/evaluation.png) | Existing 15-case offline fixture experiment, with its metric breakdown; not live-model quality. |
| [settings.png](ui-2026-10-16/settings.png) | Earlier model and runtime configuration with blank credential fields. See [Model services](#model-services) for the new interface. |
| [evaluation-settings.png](ui-2026-10-16/evaluation-settings.png) | Tracing switches, privacy and service configuration surfaces; not cloud-export acceptance. |
| [profile.png](ui-2026-10-16/profile.png) | Loaded local workspace identity and health status. |
| [agent-typed-blocks-quote.png](ui-2026-10-16/agent-typed-blocks-quote.png) | Newly executed local quote question: `metric_grid` + `time_series_chart`, two sample badges and evidence links. |
| [agent-typed-blocks-portfolio.png](ui-2026-10-16/agent-typed-blocks-portfolio.png) | Newly executed local portfolio question: `data_table`, sample badge and evidence links. |
| [agent-typed-blocks-risk.png](ui-2026-10-16/agent-typed-blocks-risk.png) | Newly executed local portfolio-risk question: `comparison_table`, sample badge and evidence links. |

### Capture notes

The live NVDA session needed a retry after a Pi health check timed out. The structured answers used sample data, including the AAPL quote. Current [gallery checks](../../scripts/contracts/gallery.test.ts) and the [offline answer test](../../apps/electron/e2e/typed-blocks.mjs) can be repeated without a live provider.
