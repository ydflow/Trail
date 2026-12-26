import { readFile } from 'node:fs/promises';

// PR descriptions may be free-form and screenshots may be in comments.
// Report missing signals without executing, echoing or approving user content.
export function missingEvidence(body: string): string[] {
  const text = body.replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/```[^\n]*\n\s*# 示例[\s\S]*?(?:```|$)/g, '');
  const missing: string[] = [];
  if (!/\bbun\s*(?:[：:=-]\s*)?v?\d+\.\d+/i.test(text)) missing.push('Bun 版本');
  if (!/windows|linux|darwin|ubuntu|debian|mac\s?os|archlinux|fedora|wsl|win(?:32|10|11)|(?:^|\n)\s*[-*]?\s*OS[：:][ \t]*[^\s-]/i.test(text)) {
    missing.push('操作系统');
  }
  if (!/\b(?:bunx?|npx?|npm|pnpm|yarn|node|bash|pwsh|python3?|cargo|go|deno|make)\s+[\w./:-]+/i.test(text)) {
    missing.push('验证命令');
  }
  if (!/\d+\s*(?:pass|fail|skip|项?通过|项?失败|项?跳过)|(?:exit|退出码|pass(?:ed)?|fail(?:ed)?)[ ：:=]+\d+/i.test(text)) {
    missing.push('可核对的运行结果');
  }
  if (/^(?:[-*]\s*)?\[x\]\s*本 PR 有可见 UI 变化/im.test(text)
      && !/!\[[^\]\n]*\]\([^\s)]+\)|<img\b[^>]*\bsrc\s*=|https:\/\/github\.com\/user-attachments\/assets\/\S+/i.test(text)) {
    missing.push('改后截图或评论中的截图');
  }
  return missing;
}

if (import.meta.main) {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH!, 'utf8'));
  if (event.pull_request && !event.pull_request.draft) {
    const missing = missingEvidence(event.pull_request.body ?? '');
    if (missing.length) console.log('::warning::请核对 PR 验证材料，正文未识别到' + missing.join('、'));
  }
}
