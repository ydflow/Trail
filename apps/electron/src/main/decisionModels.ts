import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { net, safeStorage } from 'electron';
import { decisionPresets, type DecisionCommand, type DecisionConfig, type DecisionRoute, type DecisionStatus } from '@finagent/core';
import { createCodeError, JsonFileStore, type Decide } from '@finagent/shared';
import { checkedConfig, cloudDecision } from './decisionApi.ts';
import { MiniLM, probeDecision, type DecisionFetch } from './miniLM.ts';

type Account = DecisionConfig & { revision: string; key: string };
type Settings = { preferred: string; accounts: Record<string, string> };
const file = 'decision-models.json';
const unavailable = () => createCodeError('DECISION_UNAVAILABLE', 'Check the decision model, endpoint and credentials.');
const secure = () => safeStorage.isEncryptionAvailable() &&
  (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');

// Isolated from the assistant's credential store. Encrypt the endpoint and key
// together so editing the preferences file cannot redirect an existing credential.
export class DecisionModels {
  private readonly store: JsonFileStore;
  private readonly local: MiniLM;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(root: string, private readonly request: DecisionFetch = (url, init) => net.fetch(url, init)) {
    this.store = new JsonFileStore(root);
    this.local = new MiniLM(join(root, 'models'), request);
  }

  private read() { return this.store.read<Settings>(file, { preferred: 'keyword', accounts: {} }); }

  private account(settings: Settings, provider: string): Account | undefined {
    if (!secure() || !Object.hasOwn(settings.accounts, provider)) return;
    const secret = settings.accounts[provider];
    const account: Account = JSON.parse(safeStorage.decryptString(Buffer.from(secret, 'base64')));
    if (account.provider !== provider || typeof account.key !== 'string' || !account.key) throw unavailable();
    return { ...checkedConfig(account), revision: account.revision, key: account.key };
  }

  private async status(): Promise<DecisionStatus> {
    const settings = await this.read();
    const routes: DecisionStatus['routes'] = [];
    for (const { id } of decisionPresets) {
      try {
        const account = this.account(settings, id);
        if (account) routes.push({ ...checkedConfig(account), revision: account.revision, origin: new URL(account.endpoint).origin });
      } catch { /* Keychain may have changed. Other providers and local search still work. */ }
    }
    const local = this.local.status();
    const available = settings.preferred === 'local' ? ['ready', 'manual'].includes(local.local)
      : routes.some(r => r.provider === settings.preferred);
    return { ...local, preferred: available ? settings.preferred : 'keyword', secure: secure(), routes };
  }

  // Route is validated both when previewing the plan and immediately before sending a batch.
  async scorer(route?: DecisionRoute): Promise<Decide | null> {
    if (!route) return this.local.scorer();
    try {
      const account = this.account(await this.read(), route.provider);
      if (!account || account.revision !== route.revision || account.model !== route.model ||
          new URL(account.endpoint).origin !== route.origin) return null;
      return cloudDecision(account, account.key, this.request);
    } catch { return null; }
  }

  private async change(command: DecisionCommand) {
    const settings = await this.read();
    switch (command.action) {
      case 'remove':
        if (!decisionPresets.some(p => p.id === command.provider)) throw unavailable();
        delete settings.accounts[command.provider];
        if (settings.preferred === command.provider) settings.preferred = 'keyword';
        break;
      case 'select':
        if (command.provider === 'local' ? !this.local.scorer()
          : command.provider !== 'keyword' && !this.account(settings, command.provider)) throw unavailable();
        settings.preferred = command.provider;
        break;
      case 'test':
      case 'save': {
        const config = checkedConfig(command.config);
        const previous = !command.key && this.account(settings, config.provider);
        const key = command.key || (previous && previous.endpoint === config.endpoint &&
          previous.protocol === config.protocol && previous.key);
        if (!key || typeof key !== 'string' || !secure()) throw unavailable();
        const score = cloudDecision(config, key, this.request);
        if (command.action === 'test') return probeDecision(score);
        settings.accounts[config.provider] = safeStorage.encryptString(JSON.stringify({
          ...config, revision: randomUUID(), key,
        })).toString('base64');
        settings.preferred = config.provider;
        break;
      }
      default: throw unavailable();
    }
    await this.store.write(file, settings);
  }

  private mutate(command: DecisionCommand) {
    const operation = this.queue.then(() => this.change(command));
    this.queue = operation.catch(() => undefined);
    return operation;
  }

  async command(input: unknown): Promise<DecisionStatus> {
    try {
      const command = input as DecisionCommand;
      switch (command.action) {
        case 'status': break;
        case 'cancel': this.local.cancel(); break;
        case 'install':
          if (await this.local.install()) await this.mutate({ action: 'select', provider: 'local' });
          break;
        case 'testLocal': {
          const score = this.local.scorer();
          if (!score) throw unavailable();
          await probeDecision(score);
          break;
        }
        default: await this.mutate(command);
      }
      return await this.status();
    } catch { throw unavailable(); }
  }

  dispose() { this.local.cancel(); }
}
