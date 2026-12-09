# Evaluation CI (V7)

How the evaluation system is gated in CI. Architecture and metric semantics
live in [EVALUATION.md](EVALUATION.md); this page is the CI strategy, the
workflows, and how to promote baselines.

## Strategy at a glance

| Trigger | Workflow | What runs | Cost | Gate? |
|---|---|---|---|---|
| Manual dispatch | `eval-smoke.yml` | `eval:smoke` — offline fixtures and deterministic evaluators, compared with the committed baseline | No model API calls | No |
| Manual dispatch | `eval-nightly.yml` | `eval:full` — full benchmark with live providers and an LLM judge | API credits | No |

In GitHub, open **Actions**, select **Eval Smoke (manual only)** or
**Eval Nightly (full live)**, then select **Run workflow**. Both workflows
use `workflow_dispatch` only: they do not run on PRs or pushes, and the
full eval has no nightly schedule despite its name.

Use fixture smoke to check for deterministic regressions without live data or
model calls. Use the full live eval for provider, model, or strategy comparisons
where API cost and live-data variability are acceptable.

Merge checks come from [PR checks](../.github/workflows/pr.yml), not the
eval workflows: **Typecheck**, **Focused tests** for affected workspaces,
and **Secret scan**. The project’s [contribution guide](../CONTRIBUTING.md)
describes how these checks apply to a PR.

## Workflows

### `.github/workflows/eval-smoke.yml` — manual fixture smoke

- Trigger: `workflow_dispatch`.
- Steps: checkout → setup Bun (`oven-sh/setup-bun@v2`) → `bun install
  --frozen-lockfile` → i18n parity check → `bun run eval:smoke -- --mode fixture
  --baseline trail-agent-v1 --out
  artifacts/eval-smoke.json` → upload the JSON artifact.
- The CLI exits `0` on pass and `1` on gate failure (metric regression past
  `maxDelta`) or run error; a non-zero exit fails the manual job only.
- `concurrency` cancels superseded runs on the same ref.

### `.github/workflows/eval-nightly.yml` — manual full live eval

- Trigger: `workflow_dispatch` (for release or manual experiments).
- Steps: checkout → setup Bun → install → `bun run eval:full -- --mode live
  --model <provider>/<id> --judge-provider anthropic --judge-model <id>
  --out artifacts/eval-full.json`, with
  `LANGSMITH_PI_API_KEY`, `ANTHROPIC_API_KEY`, and `FINAGENT_JUDGE_API_KEY`
  passed through from repo secrets (never echoed, never logged). The model
  defaults to `anthropic/claude-sonnet-4-5` and can be overridden via the
  `FINAGENT_EVAL_MODEL` / `FINAGENT_JUDGE_MODEL` repository variables.
- Before any case runs, the CLI executes a **live preflight**:
  Pi runtime health, model availability, a one-token credential probe, the
  LongBridge data source, and judge readiness. A missing install or credential
  is an explicit `invalid` state (exit `2`), never a suite that "ran" with
  zero tool calls.
- No `continue-on-error`, and the step runs under `set -o pipefail`: the
  `| tee` pipeline keeps the CLI's real exit code (`0` valid · `1` quality
  regression/usage · `2` invalid or inconclusive execution · `3` cancelled),
  so a failed run fails the job while the summary and artifacts still upload.
- Report steps (no issue automation): a summary step greps the printed
  validity/execution table into `$GITHUB_STEP_SUMMARY`, and the JSON artifact
  plus run log are uploaded (both on success and failure).

Note: the runner does not currently install or authenticate the LongBridge
CLI, so the preflight correctly reports `invalid` (exit 2) until the data
source is provisioned in CI. That is the intended failure mode: no fake
composite score, no green light on an unmeasurable suite.

## Baselines & promotion

Baseline JSON (dataset version, metrics, per-metric `maxDelta` thresholds) is
seeded from committed files in `scripts/eval/ci-baselines/`
(see `scripts/eval/ci-baselines/README.md` for the format). `trail-agent-v1`
contains 10 metrics in the
[committed baseline JSON](../scripts/eval/ci-baselines/trail-agent-v1.json).
The manual fixture smoke workflow explicitly selects this baseline.

To promote a new/updated baseline:

1. Run the full benchmark locally:
   `bun run eval:full -- --mode live --model <provider>/<id> --judge-provider anthropic --judge-model <id> --save-baseline <name>`
   (only `valid` experiments can seed a baseline — invalid/inconclusive runs
   are refused; see the CLI `--help` for exact flags).
2. Copy the saved JSON into `scripts/eval/ci-baselines/<datasetVersion>.json`.
3. Review `thresholds` before committing: tight enough to catch real
   regressions, loose enough for evaluator noise at the dataset sample size.
4. Commit with a message explaining why expectations changed (dataset bump,
   evaluator fix, new regression cases, …).

## Cost guardrails

- Manual fixture smoke: no model API cost (spec §74).
- Live eval: on demand for experiments only, never a per-commit trigger
  (spec §73, §79).
- All live runs cap spend via the CLI's `--max-cases`, sampling, concurrency
  and `--timeout-ms` flags; the full eval workflow relies on defaults.
- Secrets are passed through env from repo secrets only; the workflows never
  echo them or write them to logs.
