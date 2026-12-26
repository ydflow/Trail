# Trail release acceptance

[中文](release-gates.zh-CN.md)

A failed release check blocks the candidate. Evidence applies to the build and platform tested. Match the version, channel, source revision and checksums to the files under review.

## What the checks establish

**macOS.** The [local release suite](../scripts/release-check.mjs) includes [fresh installation](../apps/electron/e2e/fresh-install.mjs) and [product flows](../apps/electron/e2e/v5.mjs). Onboarding skips account setup in this test. The [tag workflow](../.github/workflows/release.yml) omits both. Its internal builds can still appear on a release page. Public beta and stable candidates need verified signing and notarization. The workflow selects a label from the presence of credentials, so the label alone cannot confirm either result.

**Windows x64.** The [Windows packager](../scripts/package-windows.cjs) has a separate [offline smoke test](../apps/electron/e2e/windows-package-smoke.mjs) for the installed or unpacked application. Live accounts require separate verification. The [2.0.2 release record](releases/v2.0.2-windows.md) identifies the installer and portable build as unsigned.

## When to hold a release

- A clean profile outside the repository cannot reach the workspace, the window goes blank, packaged resources are missing, or a critical action such as [toggling a skill](../apps/electron/e2e/skills-interactions.mjs) silently fails.
- The connection status contradicts actual access, reconnection fails after expiry, or the user cannot distinguish delayed quotes from current ones.
- A portfolio shows corrupted names, currency or profit figures. Restarting loses saved connections, sessions, research, investment theses or skill settings.
- Logs, diagnostic exports or distributed files expose credentials.
