# Why Longbridge uses device authorization

[中文](longbridge-auth.zh-CN.md) · [Connection guide](longbridge-skill-setup.md)

Device authorization lets the user finish sign-in in a browser without opening a local callback listener. The desktop main process handles the CLI. The window needs the connection state and market entitlements to explain delayed quotes. A successful sign-in alone cannot establish real-time access to every market.

[Provider tests](../packages/shared/src/providers/longbridge/longbridge.test.ts) distinguish an expired session, partial permissions and connection failure. The [renderer import check](../packages/ui/src/test/rendererImports.test.ts) covers direct access to privileged modules.
