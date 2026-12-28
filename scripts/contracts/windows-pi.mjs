// Exercise the same dependency filtering, preset registration and streaming RPC as Windows.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import windows from '../package-windows.cjs';

const root = resolve(import.meta.dirname, '../..');
const resources = process.argv[2] ? resolve(process.argv[2]) : dirname(windows.prepare(root, false, false).appDir);
const pi = join(resources, 'pi');
const dist = join(pi, 'node_modules/@earendil-works/pi-coding-agent/dist');
const { default: register } = await import(pathToFileURL(join(pi, 'pi-presets.mjs')));
const { resolveConfigValue } = await import(pathToFileURL(join(dist, 'core/resolve-config-value.js')));
const presets = JSON.parse(readFileSync(join(pi, 'llm-presets.json'), 'utf8'));
const credentials = Object.keys(presets).map(provider => ({ provider, apiKey: 'test-$LITERAL-' + provider }));
const registered = new Map();
process.chdir(resources);
process.env.FINAGENT_PROVIDER_OVERRIDES = JSON.stringify(credentials);
register({ registerProvider: (name, config) => registered.set(name, config) });
assert.equal(registered.size, 4);
for (const { provider, apiKey } of credentials) {
  const config = registered.get(provider);
  assert.equal(resolveConfigValue(config.apiKey, process.env), apiKey);
  assert.equal(config.baseUrl, presets[provider].baseUrl);
  assert.ok(config.models.length);
}
console.log('PASS staged Pi credential resolution for', [...registered.keys()].join(', '));
execFileSync(process.execPath, ['apps/electron/e2e/model-services.mjs'], {
  cwd: root, stdio: 'inherit',
  env: { ...process.env, TRAIL_TEST_PI_CLI: join(dist, 'cli.js'), TRAIL_TEST_BUNX: process.execPath },
});
