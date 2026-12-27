# Trail interface design

[中文](UI-SYSTEM.zh-CN.md)

A reader comparing two securities needs to see the active symbol, period, source and freshness beside the figures. A quiet table makes changes easier to scan. Reserve cards for an object a reader can act on, such as a particular investment decision. Use colour for market meaning and state, with a visible label wherever colour alone would carry the meaning.

## A check with real data

Compare a long company name and a short one at a narrow window width, then enlarge the text. Check whether the active symbol and keyboard focus remain visible. With a provider unavailable, can a reader distinguish an empty portfolio, a failed connection and a missing price? A transient notification can disappear before the reader has time to act. Keep the recovery action by the affected data.

The [style tokens](../apps/electron/src/renderer/styles/index.css) define the palette. [Shared controls](../packages/ui/src/components/primitives/) and [Agent Panel tests](../packages/ui/src/components/agent/AgentPanel.test.tsx) show current keyboard and streaming behaviour.
