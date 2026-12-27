# Interpreting an evaluation

Judge tool use against the recorded calls, arguments, evidence and budget. A provider outage with an honest explanation is different from an unsupported answer that appears complete. The [evaluation contracts](../packages/core/src/evaluation.ts) express the observable expectations.

## Where a reader adds value

A reader can assess whether the explanation follows from its sources, whether important counterevidence was omitted and whether it helps the user make a decision. The [versioned judge](../packages/shared/src/evaluation/judges/judge-harness.ts) can still be sensitive to ordering and wording. [Live preflight](../scripts/eval/preflight.ts) compares configured model identifiers. A gateway can hide equivalent deployments behind different aliases.

## Comparing results

Read sample counts and individual failures alongside the aggregate. A stronger average can hide a serious error in one capability. Compare like versions, modes and rubrics. Fixtures isolate changes in behaviour, while live results also reflect data freshness and availability. A small group of repeated runs provides descriptive evidence about those cases only.
