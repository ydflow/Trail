# Evaluating Trail

A research answer can be fluent and still cite the wrong period or use an unavailable provider. Start with a specific failure and its recorded evidence. A change in an engineering score alone cannot establish an investment outcome.

| Question | Evidence |
| --- | --- |
| What was measured? | [Datasets and coverage](EVALUATION-BENCHMARK.md) |
| Which differences matter? | [Method and limitations](EVALUATION-METHODOLOGY.md) |
| Which checks run automatically? | [CI and baselines](EVALUATION-CI.md) |
| How are runs compared? | [Experiment tests](../packages/shared/src/evaluation/experiment-service.test.ts) |
| What leaves the machine? | [Redaction tests](../packages/shared/src/evaluation/redactor.test.ts) and [Langfuse tracing](langfuse-tracing.md) |

## Choosing a trace

A failure involving timing may need only names, durations and status. Diagnosing a wrong answer can require the original question and tool evidence. Prefer the least revealing trace that can still reproduce the problem. Portfolio data deserves separate review even when credentials are redacted.

The [CLI](../scripts/eval/run.ts) and [LangSmith integration](../.pi/extensions/langsmith/index.ts) are separate entry points. A live experiment or external trace export can send data and consume provider credits. Check the destination and approved data scope before enabling either.
