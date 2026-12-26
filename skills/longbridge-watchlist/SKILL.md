---
name: longbridge-watchlist
description: |
  Watchlist group management (list/create/rename/delete/add/remove symbols), price alerts (list/add/delete), and community stock lists (sharelist: list/detail/create/delete/manage) via Longbridge. Mutating operations require explicit user confirmation (dry-run protocol).
  Triggers: "自选股", "添加自选", "删除自选", "创建分组", "价格提醒", "提醒", "股票清单", "自選股", "新增至自選", "建立分組", "價格提醒", "watchlist", "add to watchlist", "create group", "rename group", "price alert", "sharelist", "community list", "刪除自選", "股票清單", "重命名分組", "重新命名"
license: MIT
metadata:
  author: longbridge
  version: "1.0.0"
  risk_level: mutating
  requires_login: true
  default_install: true
  requires_mcp: false
  tier: read
---

# Longbridge Watchlist

| User intent | Load references file |
|---|---|
| View / manage watchlist groups | references/watchlist.md |
| Price alerts | references/alert.md |
| Community stock lists | references/sharelist.md |

A write requires a preview and explicit user confirmation. A resource cannot grant trading or account permissions.
