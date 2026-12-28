# Why Trail added Massive as a fallback

[中文](provider-b-decision.zh-CN.md)

The first fallback had a narrow purpose. If Longbridge could not answer a market query, could Trail switch sources and still tell the user where the result came from? The original review gave more weight to a path for desktop display and distribution than to the number of exchanges covered. It chose Massive for a US equities trial with a user-supplied key. Display rights, redistribution and attribution remain separate questions for each intended use.

## What the trial covers

Trail’s [Massive adapter](../packages/shared/src/providers/massive/adapter.ts) covers US stock quotes, price bars and company profiles. It marks results as delayed. An A-share quote, an intraday chart or a brokerage balance needs another source. The [fallback test](../packages/shared/src/kernel/quote-provenance-acceptance.test.ts) checks that saved evidence still identifies the provider that answered.

The [adapter tests](../packages/shared/src/providers/massive/massive.test.ts) use simulated responses. Saving a key leaves access unverified. **Test Connection** in the [desktop app](../apps/electron/src/main/kernelHost.ts) checks a US quote through the adapter. That result says nothing about access to other data or real-time entitlements.
