# Langfuse tracing

Configure the host and credentials in Settings → Evaluation. Before enabling exports, check the destination and privacy level. Standard mode can include questions, answers and tool results.

The CLI reads `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` and an optional `LANGFUSE_HOST`. To stop tracing, turn off the desktop setting and unset any enabling environment flag. See [switch precedence](../packages/shared/src/evaluation/langfuse/tracing-flag.test.ts).

The [offline checks](../scripts/contracts/tracing.test.ts) use loopback fixtures. The [live check](../scripts/eval/langfuse-live.ts) contacts external sources and writes traces to the configured service when credentials are available.
