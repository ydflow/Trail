# ADR 0001 · Stream event identity

Proposed on 2026-09-11. The proposal separated the identity of a run from the message it produces. A tool call can precede the first token, and a cancelled run can still leave a useful partial answer. A timestamp cannot reliably distinguish two events delivered during the same tick.

Replaying an incremental update twice would duplicate text. The [event types](../../packages/core/src/stream-events.ts) give consumers a sequence within each run. The [adapter tests](../../packages/shared/src/kernel/stream-event-adapter.test.ts) cover legacy events and cancellation. A client that cannot recover a contiguous tail needs to know it has missed data. [Replay tests](../../packages/shared/src/kernel/stream-replay.e2e.test.ts) and [event log tests](../../packages/shared/src/kernel/stream-event-log.test.ts) describe today's recovery boundary.

The compatibility cost is maintaining snapshot and incremental consumers during migration.
