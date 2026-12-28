# Research recovery

A provider may have acted before the app lost its response. Retrying a read can consume quota. An interrupted model call may already have incurred a charge. Declining a repeat lets Trail finish from the saved evidence locally. Restarting creates a new task. Budget counters cannot establish the provider’s bill.

Use the [recovery tests](../packages/shared/src/research/recovery.test.ts), [process termination test](../packages/shared/src/research/hard-kill.test.ts) and [recorded checkpoint replay](../scripts/contracts/recovery.test.mjs) for the current behavior. The [historical live acceptance](research-recovery-test-report.md) used a second model call. Current acceptance checks for local completion with no second model dispatch.

## Offline quick check

From the repository root, use the project's supported Bun version and install the workspace dependencies (`bun install --frozen-lockfile`). These tests use bundled fixtures and temporary directories; no Electron launch, provider credentials, market account or paid model call is needed.

```sh
bun test --isolate --timeout 20000 packages/shared/src/research/recovery.test.ts packages/shared/src/research/hard-kill.test.ts scripts/contracts/recovery.test.mjs
```

A zero exit status with no failed tests verifies these recovery contracts:

- `recovery.test.ts` exercises durable checkpoints, interruption, budget accounting and safe resumption.
- `hard-kill.test.ts` starts and terminates its own temporary worker, then a fresh worker resumes the same run, reuses the completed company-profile result and publishes one partial report. It does not terminate a running desktop app.
- `recovery.test.mjs` replays an archived V1 interrupted stream and its published result to validate the saved evidence; this historical replay is not a new model request. A separate test, `recovers the original kill point under current policy without a second paid dispatch`, verifies today's behavior: decline the uncertain repeat, finish locally with a partial report, and make neither another retrieval nor a model call.

The offline check verifies the recovery logic, not a live provider or the desktop interface.

## Optional live acceptance

These commands terminate a test process during a paid model stream. Use an authorized test account and a fresh, private `FINAGENT_RECOVERY_OUTPUT` for each run. Keep credentials, raw checkpoints and reports out of Git. Do not use a daily profile. A headless run does not verify the desktop interface.

- **Electron** — Build the desktop app. In a separate `FINAGENT_USER_DATA_DIR`, configure a model and verify live news through the [Longbridge CLI](https://open.longbridge.com/docs/cli/install). Close the app. Set `FINAGENT_RECOVERY_USER_DATA` to that absolute directory and run `node apps/electron/e2e/research-recovery.mjs`. Set `FINAGENT_RECOVERY_SYMBOL` to change the security.
- **Headless** — Set `DEEPSEEK_API_KEY` privately. Run `bun apps/electron/e2e/research-recovery-kernel.ts`. Optional overrides are `FINAGENT_RECOVERY_MODEL` and `LONGBRIDGE_BIN`. If using an authorized live MCP news relay, set `FINAGENT_RECOVERY_NEWS_RELAY=1`. Fetch articles only after receiving `retrieval-request.json` and write `{requestId, fetchedAt, data}` to `retrieval-response.json`. A matching timestamp cannot establish that articles came from a fresh request.
