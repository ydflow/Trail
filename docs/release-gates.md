# Trail release acceptance

[中文](release-gates.zh-CN.md)

A failed release check blocks the candidate. Evidence applies to the build and platform tested. Match the version, channel, source revision and checksums to the files under review.

## What the checks establish

**macOS.** The [local release suite](../scripts/release-check.mjs) and [tag workflow](../.github/workflows/release.yml) include [fresh installation](../apps/electron/e2e/fresh-install.mjs) and [product flows](../apps/electron/e2e/v5.mjs). Onboarding skips account setup in this test. Its internal builds can still appear on a release page. Public beta and stable candidates need verified signing and notarization. The workflow selects a label from the presence of credentials, so the label alone cannot confirm either result.

**Windows x64.** The current stable release is 2.0.3. Its [release page](https://github.com/ydflow/Trail/releases/tag/v2.0.3-windows) has the installer, portable build and checksums. Both executables are unsigned. To build it, follow the [steps in the release record](releases/v2.0.3-windows.md#从标签构建), which use the [Windows packager](../scripts/package-windows.cjs). Then run the [offline smoke test](../apps/electron/e2e/windows-package-smoke.mjs) from the root of the same checkout. The path can also point to an installed `Trail 2.exe`.

```powershell
node apps/electron/e2e/windows-package-smoke.mjs "dist/windows-v2.0.3/win-unpacked/Trail 2.exe"
```

- **Covered.** The script starts the app twice with a temporary profile. It checks the version, stable channel, profile location, offline sample desk and model list. On the second start it leaves the sample and fills the assistant with a research command without sending it.
- **Still to verify.** [#56](https://github.com/ydflow/Trail/issues/56) tracks bundled skills and tools and an offline conversation. Opening sources in the sample, installation and upgrades, the portable build and live accounts require separate verification.

The records for [2.0.2](releases/v2.0.2-windows.md), [2.0.1](releases/v2.0.1-windows.md), [2.0.0](releases/v2.0.0-windows.md), [2.0.0 Beta 1](releases/v2.0.0-beta.1-windows.md), [0.4.0-beta.3](releases/v0.4.0-beta.3-windows.md) and [0.4.0-beta.2](releases/v0.4.0-beta.2-windows.md) are historical and apply only to those versions.

## When to hold a release

- A clean profile outside the repository cannot reach the workspace, the window goes blank, packaged resources are missing, or a critical action such as [toggling a skill](../apps/electron/e2e/skills-interactions.mjs) silently fails.
- The connection status contradicts actual access, reconnection fails after expiry, or the user cannot distinguish delayed quotes from current ones.
- A portfolio shows corrupted names, currency or profit figures. Restarting loses saved connections, sessions, research, investment theses or skill settings.
- Logs, diagnostic exports or distributed files expose credentials.
