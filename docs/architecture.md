# Trail desktop architecture

[中文](architecture.zh-CN.md)

## What survives a window reload?

The main process owns the conversation. Its [replay API](../packages/shared/src/kernel/stream-replay.e2e.test.ts) lets a window request the events it missed and check whether the run finished, without running the query again. The [preload bridge](../apps/electron/src/preload/index.ts) exposes specific operations so the window can display connection status while the [credential store](../apps/electron/src/main/credentialStore.ts) stays in the main process.

## What belongs to this question?

A conversation can cover several securities. The [current selection](../packages/shared/src/agent/workspace-context.test.ts) gives a follow-up question its meaning for that turn. Selecting a different report later should leave the earlier answer tied to its original evidence. [Session isolation](../packages/shared/src/kernel/run-manager.test.ts) keeps separate conversations independent even when they share a runtime.

## Which source answered?

A configured provider can be unavailable. A fallback may have different market coverage or a delay, so the preferred provider alone cannot establish where a figure came from. The [quote provenance test](../packages/shared/src/kernel/quote-provenance-acceptance.test.ts) follows the actual source through a fallback and a reload of the saved evidence.

## How does a quote reach the UI?

[`fetchQuoteAtom`](../packages/ui/src/atoms/quoteAtoms.ts) asks the renderer client for `market.getQuote`. In the desktop app that client is [`finagentClient.ts`](../apps/electron/src/renderer/finagentClient.ts), which forwards the call through the [preload bridge](../apps/electron/src/preload/index.ts) as `market:getQuote`. The [main handler](../apps/electron/src/main/index.ts) wraps `agentKernelHost.getQuote` with [`toIpcResult`](../apps/electron/src/main/kernelHost.ts). A successful lookup returns `{ ok: true, data }`. A thrown error becomes `{ ok: false, error }` with a structured code and message.

The same result travels back through the bridge. `fetchQuoteAtom` checks `result.ok` before reading the quote. When `ok` is false, it records `result.error.message` on the quote cache and, for symbols that have sample data, may show that sample instead of a live price. The [offline quote tests](../packages/ui/src/atoms/quoteAtoms.test.ts) cover both the successful cache write and that error path.
