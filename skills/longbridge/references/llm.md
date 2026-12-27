# Longbridge Markdown

Use the [developer index](https://open.longbridge.com/llms.txt) to select a relevant document for a coding assistant. For a supported page, request Markdown with the `.md` suffix or the `Accept: text/markdown` header.

| Purpose | Example |
|---|---|
| API reference | `https://open.longbridge.com/docs/quote/pull/static.md` |
| News index | `https://longbridge.com/en/news.md` |
| News article | `https://longbridge.com/zh-CN/news/{articleId}.md` |
| Stock profile | `https://longbridge.com/zh-HK/quote/700.HK.md` |

[readPage](../scripts/markdown.ts) parses a downloaded news or stock page offline. Use only translations matching the same page. Check the timestamp, units and source before quoting a metric. Use the SDK or [MCP](mcp.md) for live market data.

[Developer guide](https://open.longbridge.com/docs/llm)
