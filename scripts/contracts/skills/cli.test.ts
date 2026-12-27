import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditCli, exampleCommands, invocationError, root } from './cli.ts';
import { syntaxFromHelp } from './cli-snapshot.ts';
import snapshot from './cli-syntax.json';

it('checks shell samples and inline JSON invocations against the saved Longbridge command grammar', () => {
  const { issues, commands, count } = auditCli();
  expect(issues).toEqual([]);
  expect(count).toBeGreaterThan(250);
  const known = new Set(Object.keys(snapshot.syntax).map(command => command.split(' ')[0]));
  expect([...commands].filter(name => !known.has(name))).toEqual([]);
  for (const name of ['filing', 'news', 'topic', 'kline', 'alert', 'watchlist', 'sharelist', 'option', 'quant']) {
    expect(commands.has(name), name).toBe(true);
  }
});

it('rejects obsolete aliases, missing inputs and arguments taken from sibling commands', () => {
  for (const input of [
    'company TSLA.US AAPL.US', 'company 700.HK --lang invalid', 'executive', 'valuation-rank',
    'filing list NVDA.US --format json', 'filing detail AAPL.US', 'filing TSLA.US --type 10-K',
    'news --format json', 'topic search', 'news search "AI chips" --format', 'quote --format json',
    'kline 600519.SH --period 60m', 'kline 600519.SH --count -3', 'kline history 700.HK --count 50',
    'trading session HK', 'trading days --market US', 'industry-rank', 'max-qty 700.HK',
    'finance-calendar --format json', 'ipo', 'profit-analysis by-market --market HK',
    'basicinfo NVDA.US', 'industry-overview HK', 'option chain NVDA.US --count 2',
    'alert add 600519.SH --price 1200', 'alert add 600519.SH --price 100 --direction up',
    'alert add 600519.SH --price NaN --direction rise', 'watchlist delete 52 --yes', 'watchlist delete 52 --purge',
    'alert add 600519.SH --direction rise', 'dca create AAPL.US --frequency monthly',
    'watchlist show 2 --add 600519.SH', 'quant run AAPL.US --start 2025-01-01',
  ]) expect(invocationError('longbridge ' + input), input).toBeTruthy();
  for (const input of [
    'company TSLA.US --lang zh-CN', 'company 700.HK --lang en', 'industry-valuation dist 600519.SH',
    'valuation-rank 700.HK --start 20240101 --end 20241231', 'valuation-rank 700.HK',
    'filing --help', 'filing detail 600519.SH 123 --file-index 1 --format json',
    'news search "AI chips" --format json', 'topic search "earnings" --count 10',
    'quote 600519.SH 700.HK --format json', 'watchlist update 3 --add 600519.SH --add 700.HK',
    'option quote AAPL240119C190000', 'trading days CN --start 2026-01-01 --end 2026-03-01',
    'alert add 600519.SH --price 1320 --direction rise',
  ]) expect(invocationError('longbridge ' + input), input).toBeUndefined();
});

it('recognizes mandatory flags and global options from help without invoking the CLI', () => {
  const help = [
    'Usage: longbridge.exe alert add [OPTIONS] --price <PRICE> <SYMBOL>',
    '      --price <PRICE>', '      --direction <DIRECTION>', '      --alert-type <ALERT_TYPE>',
    '      --frequency <FREQUENCY>', '      --note <NOTE>', '      --format <FORMAT>',
    '  -v, --verbose', '      --lang <LANG>', '      --schema', '  -h, --help',
  ].join('\n');
  expect(syntaxFromHelp(help)).toEqual({ command: 'alert add', shape: snapshot.syntax['alert add'] });
  expect(() => syntaxFromHelp(help.replace('--format', '--changed'))).toThrow();
  expect(exampleCommands(['```bash', 'longbridge filing 600519.SH --format json', '```',
    'See `longbridge news TSLA.US --format json`.'].join('\n'))).toHaveLength(2);
  const shell = ['```nv', 'plot(1)', '```', '```bash',
    'cat rsi.nv | longbridge quant run AAPL.US --start 2025-01-01 --end 2025-02-01',
    'longbridge quote 600519.SH & longbridge filing list TSLA.US & wait', '```'].join('\n');
  expect(exampleCommands(shell).map(invocationError)).toEqual([undefined, undefined, 'extra argument for filing']);
});

it('keeps command-specific help consistent and avoids repeating global flags across resources', () => {
  for (const rel of new Bun.Glob('**/references/*.md').scanSync({ cwd: root })) {
    const doc = readFileSync(join(root, rel), 'utf8');
    expect(doc.includes('--format <FORMAT>'), rel).toBe(false);
    for (const [, name, body] of doc.matchAll(/^Usage: longbridge ([a-z-]+(?: [a-z-]+)?) .+?\n([\s\S]*?)(?=^\x60{3}|^---$)/gm)) {
      const spec = (snapshot.syntax as Record<string, string>)[name!];
      expect(spec, rel).toBeDefined();
      for (const [, option, value] of body!.matchAll(/^ +--([\w-]+)( +<.+?>)?/gm)) {
        expect(spec!.split(' '), rel).toContain(option + (value ? '=' : ''));
      }
    }
  }
});

it('resolves packaged relative Markdown links and rejects instructions to relay raw CLI diagnostics', () => {
  for (const rel of new Bun.Glob('**/references/**/*.md').scanSync({ cwd: root })) {
    const doc = readFileSync(join(root, rel), 'utf8');
    expect(doc, rel).not.toMatch(/\b(?:yes|echo\s+['"]?y(?:es)?['"]?)\s*\|\s*longbridge\s+(?:watchlist|alert|sharelist)\b/i);
    expect(doc, rel).not.toMatch(/(?:stderr|(?:relay|surface) (?:any )?error).*(?:verbatim|原[样樣]|原始错)/i);
    for (const [, target] of doc.matchAll(/\]\(([^ )]+\.(?:md|go|rs|ts|py))(?:#[^)]*)?\)/g)) {
      if (/^https?:/.test(target!)) continue;
      const path = join(root, rel, '..', target!);
      expect(readFileSync(path, 'utf8').trim().length, rel).toBeGreaterThan(0);
    }
  }
});

it('resolves skill-owned Python examples relative to the skill package', () => {
  for (const rel of new Bun.Glob('**/references/*.md').scanSync({ cwd: root })) {
    const doc = readFileSync(join(root, rel), 'utf8');
    for (const [, script] of doc.matchAll(/\bscripts\/([\w-]+\.py)\b/g)) {
      expect(readFileSync(join(root, rel.split(/[\\/]/)[0]!, 'scripts', script!), 'utf8').length).toBeGreaterThan(0);
    }
  }
});

it('checks trade bounds, single-symbol capital and positional market calendars against the command grammar', () => {
  for (const line of ['trades 600519.SH --count 0', 'trades 600519.SH --count 1001',
    'capital AAPL.US 700.HK', 'capital AAPL.US --start 2025-01-01',
    'market-temp --market CN', 'market-temp XX', 'trading days XX', 'trading session CN', 'security-list XX']) {
    expect(invocationError('longbridge ' + line), line).toBeTruthy();
  }
  for (const line of ['trades 600519.SH --count 1', 'trades 600519.SH --count 1000',
    'market-temp HK --history --start 2026-01-01 --end 2026-04-28',
    'trading session', 'trading days US --start 2026-04-28 --end 2026-05-31',
    'security-list HK', 'security-list US', 'market-temp SZ', 'market-temp SG']) {
    expect(invocationError('longbridge ' + line + ' --format json'), line).toBeUndefined();
  }
});

it('allows explicit Navi and Pine syntax and rejects undocumented language and malformed input fallbacks', () => {
  const run = (tail: string) => invocationError('longbridge quant run 600519.SH --start 2026-01-01 --end 2026-02-01 ' + tail);
  for (const valid of ["--input '[14,2]' --language navi", '--language pine', '--format json', '--input []', '--period 60m', '--period day']) {
    expect(run(valid)).toBeUndefined();
  }
  for (const invalid of ['--language unknown', '--input {}', '--input bad', '--period 2h', '--period daily']) expect(run(invalid)).toBeTruthy();
});

it('keeps sample windows aligned with the out-of-sample and calendar fixtures', () => {
  for (const [name, size] of Object.entries({
    'ml-strategy': 504, 'strategy-optimizer': 500, seasonality: 1260,
    'volatility-strategy': 253, multifactor: 61, hedging: 61,
  })) {
    const doc = readFileSync(join(root, 'longbridge-quant', 'references', name + '.md'), 'utf8');
    const samples = exampleCommands(doc).filter(s => s.startsWith('longbridge kline ') && !s.includes('--help'));
    expect(samples.length, name).toBeGreaterThan(0);
    for (const command of samples) expect(command).toContain('--count ' + size);
  }
});

it('distinguishes hidden count aliases from shareholder and native limit arguments', () => {
  const all = Object.entries(snapshot.syntax).filter(([, shape]) => shape.split(' ').includes('count='));
  expect(all.map(([cmd]) => cmd).filter(cmd => !snapshot.countAliases.includes(cmd))).toEqual(['shareholder']);
  expect(new Set(snapshot.countAliases).size).toBe(all.length - 1);
  expect(invocationError('longbridge shareholder TSLA.US --limit 3')).toBeDefined();
  expect(invocationError('longbridge shareholder TSLA.US --count 3')).toBeUndefined();
  expect(invocationError('longbridge industry-rank --market US --limit 3')).toBeUndefined();
  expect(invocationError('longbridge trades 700.HK --limit 1001')).toBeDefined();
  expect(invocationError('longbridge kline TSLA.US --count 3 --limit 3')).toBeDefined();
  expect(invocationError('longbridge order --limit 3 --format json')).toBeUndefined();
});

it('scopes session flags to candle and intraday pulls, never applying them to quote', () => {
  for (const cmd of ['intraday', 'kline', 'kline history']) {
    for (const mode of ['intraday', 'all']) {
      expect(invocationError('longbridge ' + cmd + ' TSLA.US --session ' + mode + ' --format json')).toBeUndefined();
    }
    expect(invocationError('longbridge ' + cmd + ' TSLA.US --session overnight')).toBeDefined();
  }
  expect(invocationError('longbridge quote TSLA.US --session all')).toBeDefined();
  expect(snapshot.extended).toEqual(['pre_market_quote', 'post_market_quote', 'overnight_quote']);
});

it('keeps shared CLI setup advice in one place and rejects empty reference sections', () => {
  const issues: string[] = [];
  const repeated = new Map<string, string[]>();
  const reminder = /(?:\brun\s+\x60?(?:longbridge(?: [\w<>-]+)? )?--help|\bverify flags? with \x60?--help|longbridge <subcommand> --help)/i;
  for (const rel of new Bun.Glob('**/*.md').scanSync({ cwd: root })) {
    const lines = readFileSync(join(root, rel), 'utf8').split(/\r?\n/);
    let fence = '';
    const examples = new Set(exampleCommands(lines.join('\n'))
      .filter(s => !s.includes('--help'))
      .map(s => s.split(/\s+/)[1]));
    for (const [i, line] of lines.entries()) {
      const cmd = line.trim().match(/^longbridge ([\w-]+) --help$/)?.[1];
      if ((cmd && examples.has(cmd)) || reminder.test(line)) {
        issues.push(rel + ':' + (i + 1) + ' redundant flag lookup');
      }
      if (fence) {
        if (line.trim().startsWith(fence)) fence = '';
        continue;
      }
      const block = line.match(/^[ ]{0,3}(\x60{3,}|~{3,})/);
      if (block) {
        fence = block[1]!;
        continue;
      }
      const location = rel + ':' + (i + 1);
      const heading = line.match(/^(#{1,6})\s/);
      if (heading) {
        const next = lines.slice(i + 1).find(s => s.trim());
        if (!next || (next.match(/^(#{1,6})\s/)?.[1]?.length ?? Infinity) <= heading[1]!.length) {
          issues.push(location + ' empty heading');
        }
      }
      if (/^\|\s*Situation\s*\|/i.test(lines[i - 1] ?? '') &&
          /^\|\s*:?-+:?\s*\|[\s|:-]*$/.test(line) && !lines[i + 1]?.startsWith('|')) {
        issues.push(location + ' empty table');
      }
      if (/^Prompt-only (?:analysis )?skill\./i.test(line)) issues.push(location + ' obsolete skill label');
      const key = /^\|[^|]*(?:CLI unavailable|command not found: longbridge)[^|]*\|.*\bMCP\b/i.test(line) ? 'CLI fallback'
        : /^\|[^|]*not logged in[^|]*\|.*auth login/i.test(line) && !/\b(?:scope|Trade)\b/i.test(line) ? 'CLI login'
        : undefined;
      if (key) {
        const paths = repeated.get(key) ?? [];
        paths.push(location);
        repeated.set(key, paths);
      }
    }
    if (fence) issues.push(rel + ' unterminated code block');
  }
  for (const [key, paths] of repeated) if (paths.length > 1) issues.push(key + ': ' + paths.join(', '));
  expect(issues).toEqual([]);
});
