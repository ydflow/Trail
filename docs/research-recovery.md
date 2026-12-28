# Research recovery

A provider may have acted before the app lost its response. Retrying a read can consume quota. An interrupted model call may already have incurred a charge. Declining a repeat lets Trail finish from the saved evidence locally. Restarting creates a new task. Budget counters cannot establish the provider’s bill.

Use the [recovery tests](../packages/shared/src/research/recovery.test.ts), [process termination test](../packages/shared/src/research/hard-kill.test.ts) and [recorded checkpoint replay](../scripts/contracts/recovery.test.mjs) for the current behavior. The [historical live acceptance](research-recovery-test-report.md) used a second model call. Current acceptance checks for local completion with no second model dispatch.

## Optional live acceptance

These commands terminate a test process during a paid model stream. Use an authorized test account and a fresh, private `FINAGENT_RECOVERY_OUTPUT` for each run. Keep credentials, raw checkpoints and reports out of Git. Do not use a daily profile. A headless run does not verify the desktop interface.

- **Electron** — Build the desktop app. In a separate `FINAGENT_USER_DATA_DIR`, configure a model and verify live news through the [Longbridge CLI](https://open.longbridge.com/docs/cli/install). Close the app. Set `FINAGENT_RECOVERY_USER_DATA` to that absolute directory and run `node apps/electron/e2e/research-recovery.mjs`. Set `FINAGENT_RECOVERY_SYMBOL` to change the security.
- **Headless** — Set `DEEPSEEK_API_KEY` privately. Run `bun apps/electron/e2e/research-recovery-kernel.ts`. Optional overrides are `FINAGENT_RECOVERY_MODEL` and `LONGBRIDGE_BIN`. If using an authorized live MCP news relay, set `FINAGENT_RECOVERY_NEWS_RELAY=1`. Fetch articles only after receiving `retrieval-request.json` and write `{requestId, fetchedAt, data}` to `retrieval-response.json`. A matching timestamp cannot establish that articles came from a fresh request.
