# Choosing a benchmark

The [dataset registry](../packages/shared/src/evaluation/datasets/index.ts) lists the available versions. Registered offline IDs are `trail-agent-v1` (86 English cases), `trail-agent-v1-zh` (14 Chinese cases) and `deep-research-gold-v1` (11 gold cases). [Agent cases](../packages/shared/src/evaluation/datasets/trail-agent-v1.ts) exercise tool choice, arguments, recovery and evidence. The [Chinese subset](../packages/shared/src/evaluation/datasets/trail-agent-v1-zh.ts) covers a narrower set of language-specific scenarios. `--smoke` on that subset runs 9 cases; a full run uses all 14. Its aggregate score cannot substitute for the broader English benchmark.

Use [research gold cases](../packages/shared/src/evaluation/datasets/deep-research-gold-v1.ts) when the distinction between a supported fact, conflicting evidence and an unsupported conclusion matters. The [gold case tests](../packages/shared/src/evaluation/datasets/deep-research-gold-v1.test.ts) check the rubric, the eleven-case contract and dataset registration. An unregistered `--dataset` ID stops the runner with `Dataset not found` before any cases run.

## What a regression case should distinguish

A case for a duplicated call needs a budget that the duplicate would exceed. A case about an unsupported conclusion needs examples of both acceptable uncertainty and a misleading claim. [Dataset integrity tests](../packages/shared/src/evaluation/datasets/trail-agent-v1.test.ts) can catch inconsistent expectations. Whether those expectations reproduce the original failure still needs review.

Small adversarial sets identify specific errors. They do not estimate the prevalence of those errors in real conversations.
