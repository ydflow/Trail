import { expect, test } from 'bun:test';
import { appConfigSchema, getDefaultConfig } from './index.ts';

test('fills nested defaults for an empty config and preserves partial settings', () => {
  const defaults = getDefaultConfig();
  expect(defaults.longbridge.cache).toEqual({ quoteTTL: 30000, klineTTL: 300000, portfolioTTL: 120000 });
  expect(defaults.ui).toEqual({ theme: 'system', fontSize: 14 });
  expect(defaults.storage.sessionsPath).toBe('~/.finagent/sessions');
  const partial = appConfigSchema.parse({ longbridge: { cache: { quoteTTL: 5 } }, ui: { fontSize: 18 } });
  expect(partial.longbridge).toEqual({ ...defaults.longbridge, cache: { ...defaults.longbridge.cache, quoteTTL: 5 } });
  expect(partial.ui).toEqual({ theme: 'system', fontSize: 18 });
  expect(appConfigSchema.safeParse({ ui: { fontSize: '18' } }).success).toBe(false);
});
