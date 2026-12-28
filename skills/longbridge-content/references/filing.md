# Filing

```bash
longbridge filing 600519.SH --count 20 --format json
longbridge filing detail 600519.SH <ID> --list-files --format json
longbridge filing detail 600519.SH <ID> --file-index <N> --format json
```

Use the returned filing ID and file index. Only HTML and TXT provide a Markdown body. For an unread PDF distinguish the filing title from the document’s contents.
