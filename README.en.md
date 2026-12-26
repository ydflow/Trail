<h1 align="center">Trail · 研迹</h1>

<p align="center"><img src="packages/ui/src/assets/trail-logo.png" alt="Trail · 研迹" width="104" /></p>
<p align="center">English · <a href="README.md">简体中文</a> · <a href="README.tr.md">Türkçe</a></p>
<p align="center">
  <strong>A local-first AI workspace for investment research</strong><br />
  Check a figure against the original filing, ask your own model to review it and trace why your thesis changed.
</p>
<p align="center">
  <a href="#product-preview">Preview</a> · <a href="#connect-your-model">Connect a model</a> · <a href="#core-capabilities">Capabilities</a> ·
  <a href="#quick-start">Quick start</a> · <a href="docs/architecture.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>
<p align="center">
  <a href="https://github.com/ydflow/Trail/actions/workflows/pr.yml"><img src="https://github.com/ydflow/Trail/actions/workflows/pr.yml/badge.svg?branch=main" alt="Main checks" /></a>
  <img src="https://img.shields.io/badge/channel-2.0.2--stable-0f5749" alt="2.0.2 stable" />
  <img src="https://img.shields.io/badge/Electron-React%20%2B%20TypeScript-477b74" alt="Electron, React and TypeScript" />
</p>

## Why Trail

Quotes, news, financial statements and chat answers often live in separate windows. Once research is over, the conclusion survives but its assumptions, source freshness and reasons for revision are harder to reconstruct.

**Trail brings that workflow into one desktop: discover a signal → inspect a security → run research → check evidence → save a thesis → review what changed.** It serves individual public-market researchers and offers an inspectable implementation for developers building agent applications.

**研迹 (yán jì) combines research and traces.** A trail is a research path you can follow again, back to the evidence behind a judgment.

> Trail 2.0 is available as an installer and a portable app for Windows x64. Trail provides read-only research and decision support, with no order placement or automated trading. Model analysis and confidence scores are not guarantees of accuracy or investment returns.

## Product preview

### Check a claim against the original filing

In Trail 2.0’s offline example, contract liabilities fell **32%** while cash collected from sales rose **6%**. Open both citations to see why a closing balance and cash collected over nine months can move in opposite directions. The figures are fictional. You can try the example without an account or API key.

[![Trail 2.0 research desk showing the two financial series and the evidence behind a revised judgment](docs/assets/readme-v2/desk.png)](docs/assets/readme-v2/desk.png)

### Connect your model

Open **Settings → Model services** in [Trail 2.0.2 for Windows](#windows-downloads) or in your [local build](#run-from-source). Choose one of eight presets or add a custom endpoint. Trail supports **OpenAI Chat Completions, OpenAI Responses, Anthropic Messages and Gemini**.

1. Enter your Base URL and API key. Presets fill in the address for you.
2. Select **Get models** or press Enter in the key field. Search by name or ID and select the models you use. If the provider has no catalog, use **Add manually**.
3. Choose a default and select **Save and use**. To add a provider without switching, choose **Keep current default** and **Save only**.

[![Adding a provider in the Chinese interface with two of 68 chat models selected and a default set](docs/screenshots/model-services-2026-12-20/narrow-editor.png)](docs/screenshots/model-services-2026-12-20/narrow-editor.png)

*Windows source build with a simulated local gateway.*

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/model-services-2026-12-20/model-services.png"><img src="docs/screenshots/model-services-2026-12-20/model-services.png" alt="Saved models and eight provider presets" /></a>
      <br /><strong>Switch from a provider card</strong><br />Select a model name to make it the default without re-entering the key.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/model-services-2026-12-20/picker.png"><img src="docs/screenshots/model-services-2026-12-20/picker.png" alt="Model menu with the current model checked" /></a>
      <br /><strong>Search the model menu</strong><br />Type a provider and model name, use the arrow keys, then press Enter.
    </td>
  </tr>
</table>

**Get models** only requests the catalog. **Detect** and **Test selected** send short prompts after confirmation and may incur charges. Reviewing research with an external model requires separate approval.

[Per-model settings](docs/screenshots/model-services-2026-12-20/advanced.png) · [Dark mode](docs/screenshots/model-services-2026-12-20/dark-list.png) · [Setup and troubleshooting in Chinese](docs/model-services.zh-CN.md) · [Screenshot notes](docs/screenshots/README.md#model-services)

<details>
<summary><strong>Browse the classic interface gallery from October 2026</strong></summary>

### Deep Research: charts, evidence and judgment in one workspace

<p align="center"><img src="docs/screenshots/ui-2026-10-16/research.png" alt="Classic Deep Research workspace with NVDA chart, evidence table and decision rail" width="1200" /></p>

Inspect a security alongside its chart, evidence and decision rail. Completed reports include section findings, risks and catalysts, with an action to save the research as a thesis.

### Securities workspace and AI copilot

<p align="center"><img src="docs/screenshots/ui-2026-10-16/workspace.png" alt="Live Longbridge chart and a DeepSeek copilot answer with source links" width="1200" /></p>

Watchlists, quotes, financials, news and charts share the focused security. The copilot retrieves structured data and streams explanations, with sources accessible beside its answer.

### Inspect the source behind a claim

<p align="center"><img src="docs/screenshots/ui-2026-10-16/sources.png" alt="Source Inspector showing financial values, provider, timestamps, lineage and snapshot hash" width="1000" /></p>

Open a citation to inspect values, provider, retrieval time, normalization lineage and snapshot hash. Missing quote timestamps, stale sources and unavailable data retain visible states.

### More workspaces

| Today | Discover |
| --- | --- |
| ![Today overview](docs/screenshots/ui-2026-10-16/today.png) | ![Discovery task catalog](docs/screenshots/ui-2026-10-16/discover.png) |
| Watchlist moves, events, briefs and research entry points. | Market, fundamental, technical and event screening tasks. |

| Portfolio | Events & catalysts |
| --- | --- |
| ![Sample portfolio](docs/screenshots/ui-2026-10-16/portfolio.png) | ![Events](docs/screenshots/ui-2026-10-16/events.png) |
| Allocation, holdings and actions to start research. | Earnings and macro events with research context. |

| Skills | Evaluation |
| --- | --- |
| ![Skill hub](docs/screenshots/ui-2026-10-16/skills.png) | ![Evaluation Center](docs/screenshots/ui-2026-10-16/evaluation.png) |
| Readiness based on capability dependencies. | Experiments, baselines, failure modes and feedback. |

| Settings | Tracing & privacy |
| --- | --- |
| ![Settings](docs/screenshots/ui-2026-10-16/settings.png) | ![Evaluation settings](docs/screenshots/ui-2026-10-16/evaluation-settings.png) |
| Models, language, themes, connections and diagnostics. | Optional Langfuse / LangSmith configuration and privacy controls. |

<p align="center"><img src="docs/screenshots/ui-2026-10-16/profile.png" alt="Profile and security workspace health checks" width="1000" /></p>

### Structured answers: quotes, holdings and risk

<p align="center"><img src="docs/screenshots/ui-2026-10-16/agent-typed-blocks-quote.png" alt="Classic copilot metric cards and time series with explicit sample data labels" width="1100" /></p>

| Portfolio holdings table | Portfolio risk comparison |
| --- | --- |
| ![Structured portfolio answer](docs/screenshots/ui-2026-10-16/agent-typed-blocks-portfolio.png) | ![Structured risk answer](docs/screenshots/ui-2026-10-16/agent-typed-blocks-risk.png) |

The [October 2026 capture record](docs/screenshots/README.md#classic-interface) identifies the data behind these screens. Research, the securities workspace and Source Inspector use public Longbridge data and a configured DeepSeek model. The portfolio and structured replies use samples. Evaluation shows an offline experiment with 15 cases.

</details>

## Core capabilities

### 1. A workspace centered on securities

- Watchlists and security search connect quotes, charts, overview, financials and news.
- Press Ctrl+K, or ⌘K on a Mac, to search stocks, pages and actions. See the [search shortcuts](docs/command-palette.md#english).
- Multiple chart periods, OHLCV readouts and moving averages; persistent refresh, light/dark theme and copilot controls.
- The research workspace brings chart, evidence table, stance, confidence, risks and next actions together. Unestablished targets and horizons remain `—`.
- Compare 2–4 securities across valuation, growth, profitability, dividends, ratings and momentum, subject to provider coverage.

### 2. Deep Research: collect facts, then synthesize

- **8 strategies:** comprehensive, value, growth, technical, earnings, event-driven, risk review and income.
- Strategy presets select typed capability plans. Bounded concurrent retrieval feeds agent synthesis, with timeout, cancellation and partial-completion states.
- Reports contain stance, confidence, section verdicts, bull/bear cases, catalysts, risks and links to capability evidence.
- Report history and Research Diff track changes in conclusions, valuation, risks and confidence. Export Markdown or a share card.
- Durable checkpoints save the plan and completed evidence. Interrupted runs can resume, restart or be discarded; resume reuses saved results and retains uncertain-read retry and budget records. [Recovery design](docs/research-recovery.md)

### 3. A context-aware agent copilot

- Pi runtime powers persistent conversations, streaming, model selection, thinking levels and stop controls. A deterministic local runtime supports development and demonstrations.
- Optional local research memory with Mem0 and Milvus Lite. Run `start-trail.cmd --milvus` on a trusted, single-user Windows PC to save notes for a security and retrieve them in later Pi chats using local multilingual embeddings. [Setup and storage](docs/mem0-research-memory.md)
- The active security, page and selected position supply workspace context.
- Markdown, structured quote/portfolio cards, tool progress and run tracing; invalid structured blocks fall back to text.
- The main process owns sessions, messages and runs, which can reload after restart. Internal research synthesis sessions stay out of the visible chat history.

### 4. Citations and evidence lineage

- Providers normalize financial data into a shared capability contract consumed by both UI and agent tools.
- Citations resolve to tool sources. Source Inspector exposes values, provider, timestamps, freshness, lineage and snapshot hashes.
- Missing data, failed capabilities and partial reports remain explicit, preventing missing evidence from being treated as a negative finding.
- External news is treated as untrusted input. See the [prompt injection defenses and verification scope](docs/security-prompt-injection.md).

### 5. Discovery and ongoing review

- **17 deterministic screening tasks** cover movers, fundamentals, technicals and events. Candidates carry evidence into research, comparison or watchlists. Rules operate on the selected security universe, not an unrestricted market-wide scan.
- Today brings together watchlist moves, market pulse, portfolio attention, alerts, events, recent research and theses due for review.
- Save reports as editable theses and reassess them with new data. Alert rules cover price, news, earnings, ratings, dividends, position weight and drawdown.
- Read-only broker portfolio access and manual imports support allocation, concentration, large positions, exposure and risk review.

### 6. Extension and evaluation surfaces

- A single capability registry connects providers, agent tools, research workflows, UI and skill readiness.
- `SKILL.md` packages declare dependencies, support enable/disable and load instructions and references progressively.
- Evaluation Center exposes experiments, baselines, model comparisons, failure modes, case details and feedback. The `trail-agent-v1` dataset contains **86 cases**, alongside a separate Deep Research gold dataset.
- Fixture evaluation and live-model experiments are separate validation modes. Langfuse / LangSmith tracing is optional; evaluation workflows currently run manually. [Evaluation](docs/EVALUATION.md) · [Langfuse integration](docs/langfuse-tracing.md)

## How it works

```mermaid
flowchart TB
  UI[React workspace and Copilot] <-->|Allowlisted IPC and events| HOST[Electron main process · AgentKernelHost]
  HOST --> KERNEL[AgentKernel · Sessions / Runs / Events]
  KERNEL --> PI[Pi Runtime · LLM providers]
  KERNEL --> LOCAL[Deterministic local runtime]
  HOST --> WORK[Research / Screening / Compare / Theses / Alerts]
  WORK --> CAP[Typed capability registry]
  PI -->|Tools| CAP
  CAP --> ROUTER[Provider Router]
  ROUTER --> LB[Longbridge · Market data and read-only accounts]
  ROUTER --> MASSIVE[Massive · Selected US data]
  HOST --> STORE[Local JSON stores / Research checkpoints]
  PI --> SESSIONS[Pi JSONL sessions]
  HOST -. Optional tracing .-> OBS[Langfuse / LangSmith]
```

**The main process owns business state; the renderer presents it.** React/Jotai acts as the view layer behind an allowlisted preload bridge. Providers integrate through shared capability contracts, with vendor details contained in adapters. Sessions and research use local file persistence; credentials are managed in the main process with Electron `safeStorage` encryption. [Architecture](docs/architecture.md)

| Directory | Responsibility |
| --- | --- |
| `apps/electron` | Main process, preload, renderer entry and E2E |
| `packages/core` | Domain models and capability/provider contracts |
| `packages/shared` | Kernel, runtimes, storage, research and product services |
| `packages/ui` | React/Jotai workbench, charts and copilot |
| `packages/longbridge-tools` | Longbridge CLI execution, validation and integration |
| `packages/pi-extension` | Pi tools and synthesis boundary |
| `packages/skill-hub` · `skills` | Skill discovery, dependencies and progressive loading |
| `packages/i18n` | Chinese/English resources and language preferences |

## Quick start

### Windows downloads

Get **v2.0.2** · [Installer](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/Trail-2.0.2-windows-x64-setup.exe) · [Portable](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/Trail-2.0.2-windows-x64-portable.exe) · [Release notes and SHA-256](https://github.com/ydflow/Trail/releases/tag/v2.0.2-windows).

Start with the offline example or configure your own model and data sources in Settings. Both Windows downloads include Pi and are unsigned. Exit the offline demo to use the full-screen assistant.

Select **Try with my stock** in the offline example. Only the editable question carries over. Choose a Shanghai or Shenzhen A-share, add your own sources and review the plan before starting. **Continue my draft** reopens an existing draft without replacing it.

### Run from source

On Windows x64, install Git, [Bun](https://bun.sh) 1.4.2 and Node.js 24. Run these commands in PowerShell to open your personal workspace. If you already have the source, start with the install step at the repository root.

```powershell
git clone https://github.com/ydflow/Trail.git
Set-Location Trail
bun install --frozen-lockfile
node apps/electron/node_modules/electron/install.js
$env:TRAIL_DESK_V2 = '1'
bun run build
.\start-trail.cmd --workspace
```

For an isolated demo, use `.\start-trail.cmd --trail-showcase`. If the workspace runs in local mode, close the app, set `$env:FINAGENT_AGENT_PROVIDER = 'pi-runtime'` and run `.\start-trail.cmd --workspace` again. For a persistent setting, use `FINAGENT_AGENT_PROVIDER=pi-runtime` in `%LOCALAPPDATA%\研迹2.0\trail.env`. Shell variables take precedence.

The launcher discovers Longbridge in its standard user directory and prefers a native `bunx.exe` that Pi subprocesses can execute. Bun workspace installation on Windows needs symlink permissions; enabling Developer Mode is recommended.

**Optional research memory on Windows (Mem0 + Milvus Lite)**

1. Install [uv](https://docs.astral.sh/uv/getting-started/installation/) on a trusted, single-user PC. After the source build above, run `.\start-trail.cmd --milvus` from the repository root. The first launch downloads an embedding model of about 135 MB.
2. Open a security, select **Research memory** in the assistant, and enter “For this company, I compare year-over-year operating cash flow first.” Select **Save note**.
3. Select a working model in **Settings → Model services**, start a new Pi chat, and select the same security. Ask “Which metric did I want to compare first?” and check whether the answer mentions year-over-year operating cash flow.

See the [research memory guide](docs/mem0-research-memory.md) for data locations, service commands, and self-hosted configuration.

**macOS / Linux source entry point**

From the repository root after installing Git, Bun and Node.js, run the following commands.

```bash
bun install --frozen-lockfile
TRAIL_DESK_V2=1 bun run build
FINAGENT_FORCE_PROD_LOAD=1 bunx electron apps/electron/src/main/index.js
```

This is a source launch command, not cross-platform packaging acceptance. `bun run dev` starts only the Vite renderer server. For hot reload, run `bunx electron apps/electron/src/main/index.js` in another terminal with `FINAGENT_FORCE_PROD_LOAD` unset. Opening Vite in a regular browser does not provide the full Electron IPC bridge.

### Connect a model and market data

1. [Connect a model](#connect-your-model) if you want AI review. Source builds need a working Pi runtime for chat.
2. Install the official [Longbridge CLI](https://open.longbridge.com/longbridge/longbridge-terminal/install), then authorize it through **Settings → Connections** or `longbridge auth login`.
3. Open a security from the watchlist, inspect its chart or enter **Research**, choose a strategy and start Deep Research.
4. Inspect report evidence or chat sources, then save a judgment as a **Thesis** for later review.

Some product surfaces fall back to built-in samples before services are connected. Data outside sample coverage keeps an empty/error state. Real market coverage, delay, financials and account permissions depend on the provider and account authorization.

For a deterministic local agent on Windows CMD:

```cmd
set "FINAGENT_AGENT_PROVIDER=local"
start-trail.cmd
```

The Windows launcher keeps sample data separate from your personal workspace. Use `start-trail.cmd --trail-showcase` for the demo. Clear `FINAGENT_AGENT_PROVIDER` in your shell to return to the workspace configuration.

### Development commands

| Command | Purpose |
| --- | --- |
| `bun run dev` | Vite renderer development server |
| `bun run build` | Workspace packages and Electron build |
| `bun run typecheck` | Workspace type checking |
| `bun run test:unit` | Isolated unit/integration suite |
| `bun run test:e2e` | Electron golden-path E2E |
| `bun run --cwd apps/electron test:model-services` | Test model setup and four protocols with Pi and a local gateway after `bun run --cwd apps/electron build:extension` |
| `bun run --cwd apps/electron test:typed-blocks` | Structured answer block Electron verification |
| `bun run i18n:check` | Chinese/English resource parity |
| `bun run eval:smoke -- --mode fixture` | Deterministic offline evaluation |
| `bun run eval:full` | Full evaluation entry; live mode requires separate configuration |
| `bun run release:check` | Release gates |
| `bun run release:package` | Current macOS arm64 packaging workflow |

Use `bun run typecheck` and `bun run i18n:check` for static verification before opening a PR (there is no root `lint` script).

## Engineering and current boundaries

- **Local-first:** sessions, messages, reports and checkpoints live on the device. Configured models, market providers and enabled tracing still receive their respective requests; local-first does not mean all processing is offline.
- **Desktop isolation:** context isolation, disabled Node integration, sandboxing and an allowlisted preload bridge. Credentials stay in the main process.
- **Recoverable execution:** checksummed checkpoints, atomic writes, saved-evidence reuse, configuration identity checks and persistent budgets. Remote reads may be retried; neither exactly-once execution nor every power-loss scenario is guaranteed.
- **Inspectable output:** tool progress, source inspection, report export and optional tracing. Tracing defaults off, with separate privacy and credential settings.
- **Visible gaps:** live research can be partial. Pre-market, delayed and timestamp-free quotes require source context. Model output can trigger structured-block fallback, and report language depends on the model response.
- [Trail 2.0 for Windows](docs/releases/v2.0.2-windows.md) · [Screenshot record](docs/screenshots/README.md)

## Documentation and contributing

| Document | Contents |
| --- | --- |
| [Architecture](docs/architecture.md) | Processes, kernel, IPC, runtimes and persistence |
| [Product requirements](docs/PRD.md) · [UI system](docs/UI-SYSTEM.md) | Product goals and interface conventions |
| [Longbridge auth](docs/longbridge-auth.md) · [Connect Longbridge](docs/longbridge-skill-setup.md) | Provider and capability configuration |
| [Research recovery](docs/research-recovery.md) · [Existing acceptance report](docs/research-recovery-test-report.md) | Recovery design and distinct validation layers |
| [Evaluation](docs/EVALUATION.md) · [Benchmark](docs/EVALUATION-BENCHMARK.md) | Datasets, evaluators and experiments |
| [Langfuse tracing](docs/langfuse-tracing.md) | Optional tracing and privacy boundaries |
| [Release gates](docs/release-gates.md) · [Provider coverage](docs/provider-b-decision.md) | Delivery checks and known limits |
| [First PR guide](docs/first-pr-guide.md) | Choosing and claiming an issue, offline test report, screenshots and opening a PR |
| [Contributing](CONTRIBUTING.md) | Commit conventions, test evidence and screenshots |

### Starter tasks

Browse [open good first issues with no assignee and no linked PR](https://github.com/ydflow/Trail/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+no%3Aassignee+-linked%3Apr).

Pick a small scoped issue, confirm no one else is already working on it, then comment `/claim` before you start. Full rules: [Contributing](CONTRIBUTING.md).

Issues and focused contributions are welcome around provider adapters, research quality, evidence inspection, desktop interaction and reproducible regressions. Priorities include broader provider coverage, report reading/comparison, more reliable model output contracts and cross-platform distribution.

---

<p align="center"><sub>Trail · 研迹 — Research that leaves a trace.</sub></p>
