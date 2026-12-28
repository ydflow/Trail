# Trail desktop architecture

[中文](architecture.zh-CN.md)

## What survives a window reload?

The main process owns the conversation. Its [replay API](../packages/shared/src/kernel/stream-replay.e2e.test.ts) lets a window request the events it missed and check whether the run finished, without running the query again. The [preload bridge](../apps/electron/src/preload/index.ts) exposes specific operations so the window can display connection status while the [credential store](../apps/electron/src/main/credentialStore.ts) stays in the main process.

## What belongs to this question?

A conversation can cover several securities. The [current selection](../packages/shared/src/agent/workspace-context.test.ts) gives a follow-up question its meaning for that turn. Selecting a different report later should leave the earlier answer tied to its original evidence. [Session isolation](../packages/shared/src/kernel/run-manager.test.ts) keeps separate conversations independent even when they share a runtime.

## Which source answered?

A configured provider can be unavailable. A fallback may have different market coverage or a delay, so the preferred provider alone cannot establish where a figure came from. The [quote provenance test](../packages/shared/src/kernel/quote-provenance-acceptance.test.ts) follows the actual source through a fallback and a reload of the saved evidence.
