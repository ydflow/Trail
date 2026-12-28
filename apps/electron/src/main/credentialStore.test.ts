import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';

// safeStorage is unavailable outside Electron; encrypt/decrypt through a
// deterministic stand-in so the round-trip contract is still exercised.
let encryptionAvailable = true;

mock.module('electron', () => ({
  app: {
    getPath: () => '/tmp/finagent-test',
  },
  safeStorage: {
    isEncryptionAvailable: () => encryptionAvailable,
    encryptString: (value: string) =>
      Buffer.from(`enc:${Buffer.from(value, 'utf8').toString('base64')}`, 'utf8'),
    decryptString: (buffer: Buffer) =>
      buffer.toString('utf8').startsWith('enc:')
        ? Buffer.from(buffer.toString('utf8').slice(4), 'base64').toString('utf8')
        : '',
  },
  shell: {
    openExternal: async () => undefined,
  },
  Notification: {
    isSupported: () => false,
  },
}));

const { redactSecrets, CredentialStore } = await import('./credentialStore.ts');
let dir = '';
let file = '';

beforeEach(async () => {
  encryptionAvailable = true;
  dir = await mkdtemp(join(tmpdir(), 'credstore-'));
  file = join(dir, 'credentials.json');
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('redactSecrets', () => {
  it('redacts key-shaped and JSON apiKey material', () => {
    expect(redactSecrets('key sk-abcdef1234567890 is bad')).toContain('[REDACTED]');
    expect(redactSecrets('{"apiKey": "sk-abcdef1234567890xyz"}')).toContain('[REDACTED]');
    expect(redactSecrets('no secrets here')).toBe('no secrets here');
  });
});

describe('CredentialStore', () => {
  it('round-trips credentials without persisting plaintext', async () => {
    const store = new CredentialStore(file);
    await store.setCredential('anthropic', 'sk-test-secret-value-123');
    await store.setCredential('openai', 'sk-openai-secret-456');

    const raw = await readFile(file, 'utf8');
    expect(raw).not.toContain('sk-test-secret-value-123');
    expect(raw).not.toContain('sk-openai-secret-456');

    expect(await store.getCredential('anthropic')).toBe('sk-test-secret-value-123');
    expect(await store.getCredential('openai')).toBe('sk-openai-secret-456');

    const infos = await store.listCredentials();
    expect(infos.find((info) => info.provider === 'anthropic')?.configured).toBe(true);
    expect(infos.find((info) => info.provider === 'anthropic')?.updatedAt).toBeNumber();
  });

  it('removes credentials', async () => {
    const store = new CredentialStore(file);
    await store.setCredential('anthropic', 'sk-secret');
    await store.removeCredential('anthropic');

    expect(await store.getCredential('anthropic')).toBeUndefined();
    expect(await store.listCredentials()).toEqual([]);
  });

  it('stores custom provider configs with encrypted keys', async () => {
    const store = new CredentialStore(file);
    await store.setCustomProvider({
      name: 'myproxy',
      displayName: 'My Proxy',
      baseUrl: 'https://llm.example.com/v1',
      apiKey: 'sk-custom-abcdefgh',
      models: [{ id: 'model-a', name: 'Model A', contextWindow: 128000, reasoning: true }],
    });

    const raw = await readFile(file, 'utf8');
    expect(raw).not.toContain('sk-custom-abcdefgh');

    const loaded = await store.getCustomProvider('myproxy');
    expect(loaded?.displayName).toBe('My Proxy');
    expect(loaded?.apiKey).toBe('sk-custom-abcdefgh');
    expect(loaded?.models[0]?.id).toBe('model-a');
    expect(loaded?.api).toBe('openai-completions');

    const infos = await store.listCredentials();
    expect(infos).toMatchObject([{ provider: 'myproxy', custom: true, configured: true }]);
    await store.removeCredential('custom:myproxy');
    expect(await store.listCredentials()).toMatchObject([{ provider: 'myproxy', custom: true, configured: false }]);
    expect((await store.getCustomProvider('myproxy'))?.apiKey).toBeUndefined();
  });

  it('upgrades an existing v1 model list in place without rewriting its encrypted key', async () => {
    const store = new CredentialStore(file);
    const original = { name: 'proxy', displayName: 'My Proxy', baseUrl: 'https://relay.example/v1',
      models: [{ id: 'old', name: 'Legacy', reasoning: true }] };
    const encrypted = 'v1:' + Buffer.from('enc:' + Buffer.from('legacy-secret').toString('base64')).toString('base64');
    const entry = { encrypted, updatedAt: 1 };
    await writeFile(file, JSON.stringify({ version: 1, credentials: { 'custom:proxy': entry, deepseek: entry },
      customProviders: { proxy: { ...original, updatedAt: 1 } } }));
    expect(await store.getDefaultModel()).toBeUndefined();
    expect((await store.getCustomProvider('proxy'))?.apiKey).toBe('legacy-secret');
    await store.setCustomProvider({ ...original, headers: { 'x-group': 'private-group' },
      models: [...original.models, { id: 'new', name: 'New Model', api: 'openai-responses' }] }, 'new');
    await store.setEnabled('proxy', false);
    const reloaded = new CredentialStore(file);
    const list = await reloaded.listCredentials();
    expect(list.find(c => c.custom)?.config).toMatchObject({ enabled: false, hasHeaders: true, models: [
      { id: 'old', reasoning: true }, { id: 'new', api: 'openai-responses' },
    ] });
    expect(await reloaded.getDefaultModel()).toEqual({ provider: 'proxy', id: 'new' });
    expect((await reloaded.getCustomProvider('proxy'))?.headers).toEqual({ 'x-group': 'private-group' });
    const disk = await readFile(file, 'utf8');
    expect(JSON.parse(disk).credentials).toEqual({ 'custom:proxy': entry, deepseek: entry });
    for (const secret of ['private-group', 'legacy-secret']) {
      expect(disk).not.toContain(secret);
      expect(JSON.stringify(list)).not.toContain(secret);
    }
    await reloaded.removeCustomProvider('proxy');
    expect(await reloaded.getDefaultModel()).toBeNull();
    expect(await reloaded.getCredential('custom:proxy')).toBeUndefined();
    expect(await reloaded.getCredential('deepseek')).toBe('legacy-secret');
  });

  it('preserves encrypted headers and key across a metadata edit, disable and re-enable', async () => {
    const store = new CredentialStore(file);
    const config = { name: 'proxy', displayName: 'Gateway', baseUrl: 'https://proxy.example', models: [{ id: 'm', name: 'M' }] };
    const secrets = { apiKey: 'fixture-local-key', headers: { 'x-project': 'fixture-private' } };
    await store.setCustomProvider({ ...config, ...secrets });
    await store.setCustomProvider({ ...config, displayName: 'Edited' });
    await store.setEnabled('proxy', false);
    await store.setEnabled('proxy', true);
    const reloaded = new CredentialStore(file);
    expect(await reloaded.getCustomProvider('proxy')).toMatchObject({ ...secrets, displayName: 'Edited', enabled: true });
    await reloaded.setCustomProvider({ ...config, headers: {} });
    const cleared = await reloaded.getCustomProvider('proxy');
    expect(cleared?.headers).toBeUndefined();
    expect(cleared?.apiKey).toBe(secrets.apiKey);
    await reloaded.removeCustomProvider('proxy');
    expect(await reloaded.listCredentials()).toEqual([]);
  });

  it('never replaces damaged or unknown vaults with empty credentials', async () => {
    for (const original of ['{', '{"version":2,"credentials":{}}', '{"version":1,"credentials":[]}']) {
      await writeFile(file, original);
      await expect(new CredentialStore(file).setCredential('openai', 'new-key')).rejects.toThrow('credential storage');
      expect(await readFile(file, 'utf8')).toBe(original);
    }
  });

  it('survives reload from disk (encryption is deterministic per machine)', async () => {
    const store = new CredentialStore(file);
    await store.setCredential('anthropic', 'sk-persisted-999');

    const reloaded = new CredentialStore(file);
    expect(await reloaded.getCredential('anthropic')).toBe('sk-persisted-999');
  });

  it('refuses to persist credentials when secure storage is unavailable', async () => {
    encryptionAvailable = false;
    const store = new CredentialStore(file);

    await expect(store.setCredential('anthropic', 'sk-must-not-hit-disk')).rejects.toThrow(
      'Secure credential storage is unavailable'
    );
    await expect(readFile(file, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('preserves the previous file and cache when an atomic write fails', async () => {
    const store = new CredentialStore(file);
    await store.setCredential('anthropic', 'sk-original-value');
    const original = await readFile(file, 'utf8');
    await mkdir(`${file}.tmp`);

    await expect(store.setCredential('openai', 'sk-new-value')).rejects.toBeDefined();
    expect(await readFile(file, 'utf8')).toBe(original);
    expect(await store.getCredential('openai')).toBeUndefined();
    expect(await store.getCredential('anthropic')).toBe('sk-original-value');
  });

  it('serializes concurrent credential updates without losing either value', async () => {
    const store = new CredentialStore(file);
    await Promise.all([
      store.setCredential('anthropic', 'sk-anthropic-concurrent'),
      store.setCredential('openai', 'sk-openai-concurrent'),
    ]);

    const reloaded = new CredentialStore(file);
    expect(await reloaded.getCredential('anthropic')).toBe('sk-anthropic-concurrent');
    expect(await reloaded.getCredential('openai')).toBe('sk-openai-concurrent');
  });
});
