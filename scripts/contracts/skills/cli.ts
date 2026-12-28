import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { calendarDay } from '../../../skills/longbridge-research/scripts/date.ts';
import snapshot from './cli-syntax.json';

export const root = join(import.meta.dir, '../../../skills');
const syntax: Record<string, string> = snapshot.syntax;

// Literal invocations only. This is not a shell, and no example can cause a trade.
export function invocationError(line: string): string | undefined {
  const parts = line.replace(/\s+(?:#|\||\d?>).*$/, '').match(/"[^"]*"|'[^']*'|<[^>]+>|\S+/g) ?? [];
  if (parts.shift() !== 'longbridge') return 'missing binary';
  if (parts.length === 1 && ['--help', '--version', 'help'].includes(parts[0]!)) return;
  if (parts[0]?.startsWith('<') && parts[1] === '--help') return;
  const head = [3, 2, 1].find(n => n <= parts.length && Object.hasOwn(syntax, parts.slice(0, n).join(' ')));
  if (!head) return 'unknown command ' + parts[0];
  const command = parts.splice(0, head).join(' ');
  const shape = syntax[command]!;
  const flags = new Set(['format=', 'lang=', 'verbose', 'schema', 'help', ...shape.split(' ').filter(x => /^[a-z]/.test(x))]);
  const positional: string[] = [];
  const seen = new Set<string>();
  let start: number | undefined, end: number | undefined;
  while (parts.length) {
    const part = parts.shift()!;
    if (!part.startsWith('-')) {
      positional.push(part);
      continue;
    }
    const opt = /^--([\w-]+)(?:=(.+))?$/.exec(part);
    if (!opt) return 'invalid option ' + part;
    const name = opt[1] === 'limit' && snapshot.countAliases.includes(command) ? 'count' : opt[1]!;
    if (seen.has(name) && !(command === 'watchlist update' && ['add', 'remove'].includes(name))) return 'duplicate --' + name;
    seen.add(name);
    if (flags.has(name + '=')) {
      const value = opt[2] ?? parts.shift();
      if (!value || value.startsWith('--')) return 'missing value for --' + name;
      if (command.startsWith('profit-analysis') && ['start', 'end'].includes(name) && !value.startsWith('<')) {
        const date = calendarDay(value);
        if (date === undefined) return 'invalid P&L calendar date';
        if (name === 'start') start = date;
        else end = date;
      }
      if (command === 'alert add' && name === 'direction' && !['rise', 'fall', '<rise|fall>'].includes(value)) return 'invalid direction';
      if (command === 'alert add' && name === 'price' && value !== '<PRICE>' &&
          !(Number.isFinite(Number(value)) && Number(value) > 0)) return 'invalid price';
      if (command === 'quant run' && name === 'language' && !['navi', 'pine'].includes(value)) return 'invalid script language';
      if (command === 'quant run' && name === 'input' && !value.startsWith('<')) {
        try {
          if (!Array.isArray(JSON.parse(value.replace(/^'|'$/g, '')))) return 'invalid script inputs';
        } catch {
          return 'invalid script inputs';
        }
      }
      if (name === 'session' && !['intraday', 'all'].includes(value)) return 'invalid session';
      if (name === 'lang' && !['zh-CN', 'en'].includes(value)) return 'invalid CLI language';
      if (name === 'format' && !['json', 'table'].includes(value)) return 'invalid format';
      if (name === 'count' && !/^(?:[1-9]\d*|<[^>]+>)$/.test(value)) return 'invalid count';
      if (command === 'trades' && name === 'count' && Number(value) > 1000) return 'trade count exceeds 1000';
      if (name === 'period' && (command.startsWith('kline') || command === 'quant run') &&
          !(command === 'quant run' && value === '60m') &&
          !/^(?:1m|5m|15m|30m|1h|day|week|month|year|minute|hour|d|1d|w|m|1mo|y|<[^>]+>)$/.test(value)) return 'invalid period ' + value;
      if (name === 'adjust' && !['forward', 'none'].includes(value)) return 'invalid adjustment ' + value;
    } else if (!flags.has(name) || opt[2]) return command + ' rejects ' + part;
  }
  if (start !== undefined && end !== undefined && start >= end) return 'invalid P&L period';
  if (seen.has('help') || seen.has('schema')) return;
  if (command === 'watchlist delete' && (seen.has('yes') || seen.has('purge'))) return 'destructive shortcut';
  if (command === 'alert add' && !seen.has('direction')) return 'missing explicit direction';
  for (const required of shape.matchAll(/--([\w-]+) <[^>]+>/g)) {
    if (!seen.has(required[1]!)) return 'missing ' + required[0];
  }
  if (shape.includes('<COMMAND>')) return command + ' needs a subcommand';
  const args = shape.replace(/--[\w-]+ <[^>]+>/g, '').match(/(?:<[^>]+>|\[[^\]]+\])(?:\.\.\.)?/g) ?? [];
  const min = args.filter(a => a.startsWith('<') || (a.startsWith('[SYMBOL') && command !== 'alert')).length;
  if (positional.length < min) return 'missing argument for ' + command;
  if (!shape.includes('...') && positional.length > args.length) return 'extra argument for ' + command;
  for (const [i, value] of positional.entries()) {
    const type = args[Math.min(i, args.length - 1)] ?? '';
    if (/MARKET/.test(type) && !value.startsWith('<')) {
      if (['market-temp', 'trading days'].includes(command) && !/^(HK|US|CN|SH|SZ|SG)$/i.test(value)) return 'invalid market';
      if (command === 'security-list' && !/^(HK|US|CN|SG)$/i.test(value)) return 'invalid market';
    }
    if (/SYMBOL/.test(type) && !value.startsWith('<') && command !== 'option quote' &&
        !/^[.\w-]+\.[A-Z]{2,4}$/.test(value)) return 'invalid symbol ' + value;
  }
}

export function exampleCommands(source: string): string[] {
  const commands: string[] = [];
  for (const block of source.matchAll(/^ *\x60{3}([^\r\n]*)\r?\n(.*?)^ *\x60{3} *\r?$/gms)) {
    if (!/^(?:bash|sh|shell|console|zsh)?$/.test(block[1]!.trim())) continue;
    const joined = block[2]!.replace(/\\\r?\n\s*/g, ' ');
    for (const line of joined.split(/\r?\n/)) {
      const command = /^\s*(?:\$\s*)?(?:cat\s+\S+\s*\|\s*)?(longbridge\s+.+)$/.exec(line);
      if (command) {
        for (const invocation of command[1]!.split(/\s+&&?\s+/)) {
          if (invocation.startsWith('longbridge ')) commands.push(invocation);
        }
      }
    }
  }
  for (const m of source.matchAll(/(?<!\x60)\x60(longbridge [^\x60\n]+?)\x60/g)) {
    const cmd = m[1]!.replaceAll('\\|', '|');
    if (/ --format json(?:\s|$)/.test(cmd)) commands.push(cmd);
  }
  return commands;
}

export function auditCli() {
  const issues: string[] = [];
  const commands = new Set<string>();
  let count = 0;
  for (const rel of new Bun.Glob('**/*.md').scanSync({ cwd: root })) {
    const text = readFileSync(join(root, rel), 'utf8');
    for (const line of exampleCommands(text)) {
      count++;
      const name = line.split(/\s+/)[1]!;
      if (/^[a-z][\w-]*$/.test(name) && name !== 'help') commands.add(name);
      const problem = invocationError(line);
      if (problem) issues.push([rel.replaceAll('\\', '/'), problem, line].join(' | '));
    }
  }
  return { issues: issues.sort(), commands, count };
}

if (import.meta.main) {
  const { issues, count, commands } = auditCli();
  console.log(snapshot.version, count, 'examples,', commands.size, 'commands,', issues.length, 'issues');
  for (const issue of issues) console.log(issue);
  if (issues.length) process.exitCode = 1;
}
