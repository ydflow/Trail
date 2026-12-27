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
  if (!dir || !process.argv[3]) throw new Error('Expected help directory and count-alias probe JSON');
  // Probe rows contain the results of --count, --limit and an invalid control before --help.
  const aliases = JSON.parse(readFileSync(process.argv[3], 'utf8')) as Record<string, string[]>;
  const countAliases: string[] = [];
  const read = (name: string) => readFileSync(join(dir, name), 'utf8').trim();
  const syntax: Record<string, string> = {};
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.txt') || ['version.txt', 'root.txt'].includes(file)) continue;
    const raw = read(file);
    const { command, shape } = syntaxFromHelp(raw);
    if (!raw.includes('[possible values: table, json]')) throw new Error('Unexpected formats for ' + command);
    if (shape.split(' ').includes('count=')) {
      const probe = aliases[file.slice(0, -4)];
      if (!probe || probe[0] !== 'help' || probe[2] !== 'invalid' || !['invalid', 'help'].includes(probe[1]!)) {
        throw new Error('Missing or inconclusive alias probe for ' + command);
      }
      if (probe[1] === 'help') countAliases.push(command);
    }
    if (shape.includes('session=') && !(raw.includes('[default: intraday]') && raw.includes('all'))) {
      throw new Error('Changed session selector for ' + command);
    }
    if (!command || command in syntax) throw new Error('Duplicate or empty command ' + file);
    syntax[command] = shape;
  }
  const root = read('root.txt');
  if (!/^  update\s/m.test(root)) throw new Error('Missing update');
  syntax.update = '';
  for (const verb of ['login', 'logout', 'status']) {
    if (!read('auth.txt').includes('  ' + verb + ' ')) throw new Error('Missing auth ' + verb);
    syntax['auth ' + verb] = '';
  }
  const quote = read('quote.txt');
  const extended = [...quote.matchAll(/\b(?:pre_market|post_market|overnight)_quote\b/g)].map(m => m[0]);
  if (!quote.includes('Extended Hours') || !quote.includes('nested objects')) throw new Error('Changed quote format');
  console.log(JSON.stringify({ version: read('version.txt'), syntax, countAliases, extended }, null, 2));
}
