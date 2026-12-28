import { expect, it } from 'bun:test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerProviderOverrides } from '../../packages/pi-extension/src/index.ts';
import trailPresets from '../windows-pi/pi-presets.mjs';

function withOverrides(overrides, test) {
  const saved = new Map(Object.entries(process.env));
  const cwd = process.cwd();
  const home = mkdtempSync(join(tmpdir(), 'trail-pi-overrides-'));
  try {
    cpSync(join(import.meta.dir, '../windows-pi/llm-presets.json'), join(home, 'pi/llm-presets.json'));
    process.chdir(home);
    process.env.FINAGENT_PROVIDER_OVERRIDES = JSON.stringify(overrides);
    const providers = new Map();
    test({ registerProvider: (name, config) => providers.set(name, config) }, providers);
  } finally {
    process.chdir(cwd);
    for (const name of Object.keys(process.env)) {
      if (!/^(?:FINAGENT_PROVIDER_OVERRIDES|\$?TRAIL_MODEL_|TRAIL_PI_PRESET_)/.test(name)) continue;
      if (saved.has(name)) process.env[name] = saved.get(name);
      else delete process.env[name];
    }
    rmSync(home, { recursive: true, force: true });
  }
}

it('binds private provider values for both legacy Pi and the packaged template resolver', () => {
  const key = '!synthetic-key-$VALUE';
  const header = '$SECRET_LITERAL';
  withOverrides([{ provider: 'isolated', apiKey: key, headers: { 'X-Marker': header } }], (pi, providers) => {
    registerProviderOverrides(pi);
    const config = providers.get('isolated');
    expect(JSON.stringify(config)).not.toContain(key);
    expect(JSON.stringify(config)).not.toContain(header);
    for (const [ref, value] of [[config.apiKey, key], [config.headers['X-Marker'], header]]) {
      expect(ref).toMatch(/^\$TRAIL_MODEL_\d+_(KEY|HEADER_\d+)$/);
      expect(process.env[ref]).toBe(value);
      expect(process.env[ref.slice(1)]).toBe(value);
    }
  });
});

it('the locked Windows Pi preset resolves keys and keeps unconfigured and overridden transports separate', () => {
  const secret = 'synthetic-test-only';
  withOverrides([{ provider: 'DeepSeek', apiKey: secret }, { provider: 'Kimi', baseUrl: 'http://127.0.0.1:1' }],
    (pi, providers) => {
      trailPresets(pi);
      const { apiKey, api } = providers.get('DeepSeek');
      expect(api).toBe('openai-completions');
      expect(apiKey).toBe('$TRAIL_PI_PRESET_DEEPSEEK');
      expect(process.env[apiKey.slice(1)]).toBe(secret);
      expect(providers.has('Kimi')).toBe(false);
      const setup = providers.get('Qwen');
      expect(setup.baseUrl).toBe('local://setup');
      expect(setup.streamSimple).toThrow();
    });
});
