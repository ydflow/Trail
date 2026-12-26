# Reviewing a baseline

Choose a representative, reproducible run and explain the sample size, changes in coverage and expected noise. Treat missing metrics separately from low scores. Review the proposed tolerances with the underlying cases before accepting a new baseline.

Use the [committed example](trail-agent-v1.json) and the [loader](../baseline.ts) for the on-disk format. The [CLI tests](../cli.test.ts) exercise saving, reusing and rejecting baselines on a temporary store.
