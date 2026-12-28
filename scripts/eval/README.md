# Evaluation

For an offline check with a bilingual dataset subset, run `bun run eval:i18n-smoke` from the repository root. For the default dataset, use `bun run eval:smoke`. The [CLI help](run.ts) lists filters, gates, output options and exit codes.

```sh
bun scripts/eval/run.ts --help
bun scripts/eval/run.ts --research-replay --out replay.json
bun run eval:smoke -- --baseline trail-agent-v1 --out evaluation.json
```

The research replay compares coverage of a synthetic question. Its ranking has no bearing on investment performance. An ordinary assistant run can record an intended strategy without applying it. Check the effective configuration before comparing runs.

A live preflight can use model credits. Configured judges and tracing services can receive data even in fixture experiments. Review the destination and use synthetic inputs for diagnostics. The optional [trace smoke test](trace-smoke.mjs) needs model credentials and can query the configured LangSmith project.

[Baseline review](ci-baselines/README.md) · [CLI checks](cli.test.ts) · [Trace checks](trace-smoke.test.mjs)
