# Langfuse tracing

Configure the host and credentials in Settings → Evaluation. Before enabling exports, check the destination and privacy level. Standard mode can include questions, answers and tool results.

## Keep Langfuse tracing local or disabled during fixture evaluations

Fixture data alone does not select the tracing backend. This only controls Langfuse tracing; a separately configured judge may still make outbound requests. The CLI checks for an enabled, configured Langfuse backend before selecting the local backend for `--mode fixture`. In the shell that will launch the CLI, check the flag and leave it unset for local fixture runs:

```sh
printenv LANGFUSE_TRACING
unset LANGFUSE_TRACING
bun --no-env-file scripts/eval/run.ts --smoke --mode fixture
```

In PowerShell:

```powershell
$env:LANGFUSE_TRACING
Remove-Item Env:LANGFUSE_TRACING -ErrorAction SilentlyContinue
bun --no-env-file scripts/eval/run.ts --smoke --mode fixture
```

## Enabling tracing versus configuring a backend

The desktop switch is enabled when the setting is saved as on, even if `LANGFUSE_TRACING=0`. When the setting is off, the environment values `1`, `true`, `yes` and `on` enable tracing (case-insensitive, after trimming whitespace). To disable Langfuse tracing in the desktop app, turn off the saved setting and unset the flag in the launching environment.

Enabling the switch does not by itself select Langfuse: both a public key and a secret key must also be configured. The desktop backend prefers configured stored credentials and can fall back to environment credentials. The CLI reads `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` and an optional `LANGFUSE_HOST`. Credentials alone do not enable export.

## Verify offline

The [switch precedence tests](../packages/shared/src/evaluation/langfuse/tracing-flag.test.ts) use synthetic credentials and inspect backend selection without exporting traces:

```sh
bun test --isolate packages/shared/src/evaluation/langfuse/tracing-flag.test.ts
```

The [offline checks](../scripts/contracts/tracing.test.ts) use loopback fixtures. The [live check](../scripts/eval/langfuse-live.ts) contacts external sources and writes traces to the configured service when credentials are available.
