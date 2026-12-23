// Offline unit tests for budget-smoke CLI flag parsing: missing, blank, or
// flag-like values for text options must fail before credential or runtime setup.
import { describe, expect, it } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { parseFlags } from './budget-smoke.ts';

const SCRIPT_PATH = fileURLToPath(new URL('./budget-smoke.ts', import.meta.url));

describe('budget-smoke parseFlags', () => {
  it('parses valid multi-word prompts, numeric budgets, search tools, and optional defaults', () => {
    const defaults = parseFlags(['--prompt', 'summarize market risk in detail']);
    expect(defaults).toEqual({
      help: false,
      prompt: 'summarize market risk in detail',
      provider: 'anthropic',
      searchTools: [],
      expect: '',
      timeoutMs: 120_000,
      healthTimeoutMs: 180_000,
      waitMs: 600_000,
    });

    const configured = parseFlags([
      '--prompt',
      'check repeated search calls',
      '--provider',
      ' openai ',
      '--model',
      ' gpt-5 ',
      '--max-model-calls',
      '2',
      '--max-tool-calls',
      '10',
      '--wall-clock-ms',
      '30000',
      '--max-cost-usd',
      '0.5',
      '--max-input-tokens',
      '4096',
      '--loop-threshold',
      '3',
      '--search-tools',
      'web_search, fetch_url',
      '--expect',
      'budget_exhausted',
      '--timeout-ms',
      '15000',
      '--health-timeout-ms',
      '20000',
      '--wait-ms',
      '45000',
    ]);
    expect(configured).toEqual({
      help: false,
      prompt: 'check repeated search calls',
      provider: 'openai',
      model: 'gpt-5',
      maxModelCalls: 2,
      maxToolCalls: 10,
      wallClockMs: 30_000,
      maxCostUsd: 0.5,
      maxInputTokens: 4096,
      loopThreshold: 3,
      searchTools: ['web_search', 'fetch_url'],
      expect: 'budget_exhausted',
      timeoutMs: 15_000,
      healthTimeoutMs: 20_000,
      waitMs: 45_000,
    });
  });

  it('returns help mode for standalone --help and -h without requiring --prompt', () => {
    expect(parseFlags(['--help']).help).toBe(true);
    expect(parseFlags(['-h']).help).toBe(true);
  });

  it.each(['--expect', '--model', '--provider', '--search-tools', '--prompt'])(
    'rejects missing, blank, and flag-like values for %s',
    (flag) => {
      const base = flag === '--prompt' ? [] : ['--prompt', 'demo'];

      expect(() => parseFlags([...base, flag])).toThrow(flag);
      expect(() => parseFlags([...base, flag, '   '])).toThrow(flag);
      expect(() => parseFlags([...base, flag, '--help'])).toThrow(flag);
      expect(() => parseFlags([...base, flag, '-h'])).toThrow(flag);
    },
  );

  it('rejects comma-only --search-tools values', () => {
    expect(() => parseFlags(['--prompt', 'demo', '--search-tools', ' , , '])).toThrow('--search-tools');
  });

  it('fails CLI invocation on invalid --expect before checking credentials', () => {
    const result = Bun.spawnSync([process.execPath, SCRIPT_PATH, '--prompt', 'demo', '--expect'], {
      env: { ...process.env, ANTHROPIC_API_KEY: '', FINAGENT_PROVIDER_OVERRIDES: '' },
    });
    const stderr = result.stderr.toString();

    expect(result.exitCode).toBe(1);
    expect(stderr).toContain('--expect');
    expect(stderr).not.toContain('no LLM credential');
  });

  it('exits 0 and prints usage for standalone --help', () => {
    const result = Bun.spawnSync([process.execPath, SCRIPT_PATH, '--help']);

    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain('Usage: bun scripts/eval/budget-smoke.ts');
  });
});
