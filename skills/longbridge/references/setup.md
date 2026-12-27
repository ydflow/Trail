# Longbridge Setup & Authentication

Check flags with `longbridge <command> --help`. If the CLI is missing, prefer a configured read-only MCP equivalent. Check the signed-in account with `longbridge auth status` before requesting authorization.

## CLI Installation

```bash
# macOS (Homebrew)
brew install --cask longbridge/tap/longbridge-terminal

# macOS / Linux
curl -sSL https://open.longbridge.com/longbridge/longbridge-terminal/install | sh
```

Windows (Scoop or PowerShell):

```powershell
# Scoop
scoop install https://open.longbridge.com/longbridge/longbridge-terminal/longbridge.json

# Or PowerShell install script
iwr https://open.longbridge.com/longbridge/longbridge-terminal/install.ps1 | iex
```

Authenticate:

```bash
longbridge auth login
```

## CLI Update

```bash
# Built-in updater
longbridge update

# Or re-run the install script
curl -sSL https://open.longbridge.com/longbridge/longbridge-terminal/install | sh
```

## MCP (for AI tools — no code)

```bash
# Claude Code
claude mcp add longbridge https://mcp.longbridge.com
```

First tool call triggers an OAuth browser flow. See [mcp.md](mcp.md) for Cursor, ChatGPT, Zed.

## Revoking Authorization

To revoke access, go to your Longbridge account → Security Settings → manage authorized apps.

For SDK applications, follow the [authorization guide](https://open.longbridge.com/docs) for the selected client version.

Check [current API limits](https://open.longbridge.com/docs#rate-limit) for the selected service and account.
