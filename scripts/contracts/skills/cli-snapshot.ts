import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Read saved --help output only. Never execute examples, authenticate or run the vendor CLI in CI.
export function syntaxFromHelp(help: string) {
  const usage = /^Usage: longbridge(?:\.exe)? (.*)$/m.exec(help)?.[1];
  if (!usage) throw new Error('Missing Longbridge usage');
  const words = usage.replace('[OPTIONS]', '').trim().split(/\s+/);
  const prefix: string[] = [];
  while (words[0] && /^[a-z]/.test(words[0])) prefix.push(words.shift()!);
  const flags = Array.from(help.matchAll(/^ +(?:-\w, )?--([\w-]+)( +<.+?>)?/gm),
    ([, flag, value]) => flag + (value ? '=' : ''));
  const common = ['format=', 'help', 'schema', 'lang=', 'verbose'];
  if (common.some(flag => !flags.includes(flag))) throw new Error('Changed global flags on ' + usage);
  const options = flags.filter(flag => !common.includes(flag));
  const positional = words.join(' ').replace(/\[COMMAND\]/, '').trim();
  return { command: prefix.join(' '), shape: [positional, ...options].join(' ').trim() };
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (!dir) throw new Error('Expected directory with version.txt and per-command help files');
  const read = (name: string) => readFileSync(join(dir, name), 'utf8').trim();
  const syntax: Record<string, string> = {};
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.txt') || ['version.txt', 'root.txt'].includes(file)) continue;
    const { command, shape } = syntaxFromHelp(read(file));
    if (!command || command in syntax) throw new Error('Duplicate or empty command ' + file);
    syntax[command] = shape;
  }
  const root = read('root.txt');
  if (!/^  update\s/m.test(root)) throw new Error('Missing update');
  syntax.update = '';
  for (const verb of ['login', 'logout']) {
    if (!read('auth.txt').includes('  ' + verb + ' ')) throw new Error('Missing auth ' + verb);
    syntax['auth ' + verb] = '';
  }
  console.log(JSON.stringify({ version: read('version.txt'), syntax }, null, 2));
}
