# Evaluation workflows

[Pull request checks](../.github/workflows/pr.yml) cover offline tests. The [fixture benchmark](../.github/workflows/eval-smoke.yml) and [full live benchmark](../.github/workflows/eval-nightly.yml) are manual workflows. The latter can use API credits and requires a configured data source. Set the repository variable `FINAGENT_JUDGE_MODEL` to the intended Anthropic judge. [Preflight tests](../scripts/eval/preflight.test.ts) cover invalid configurations.

## When to promote a baseline

Use a run that measured the intended dataset and mode, with the expected sources available. Check changed cases and critical metrics individually. A missing provider can make a run inconclusive even if no incorrect answer was recorded.

The [baseline directory](../scripts/eval/ci-baselines/) contains the current thresholds and format. Record the reason for a change so future comparisons can distinguish a product improvement from a changed benchmark.
