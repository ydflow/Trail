import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createStore, Provider } from 'jotai';
import type { LlmModel } from '@finagent/core';
import { i18nCurrentLocale, i18nSetCurrentLocale, type SupportedLocale } from '@finagent/i18n';
import { getI18n, setI18n } from 'react-i18next';
import { disclaimersAcceptedAtom, llmStateAtom, setLlmModelAtom } from '../../atoms';
import { fallbackClient, FinagentClientProvider } from '../../client';
import type { HealthCheckReport } from '../../client/connections';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { I18nProvider } from '../../i18n/I18nProvider';

let restore: () => void;
let OnboardingOverlay: typeof import('./OnboardingOverlay')['OnboardingOverlay'];
let EnvironmentStep: typeof import('./EnvironmentStep')['EnvironmentStep'];
let node: HTMLElement;
let root: Root;

beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ OnboardingOverlay } = await import('./OnboardingOverlay'));
  ({ EnvironmentStep } = await import('./EnvironmentStep'));
});
afterAll(() => restore());
beforeEach(() => {
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
});

const ready = { ok: true, detail: 'fixture', error: null };
const reportFor = (ai: HealthCheckReport['ai']): HealthCheckReport =>
  ({ ai, marketData: ready, skills: ready, agentRuntime: ready });
const overlay = () => node.querySelector('[data-testid="onboarding-overlay"]');
const aiRow = () =>
  Array.from(node.querySelectorAll('span')).find((span) => span.textContent === 'AI')?.nextElementSibling?.textContent;

describe('EnvironmentStep AI row', () => {
  const failure = { code: 'FIXTURE', message: 'raw backend text' };
  const cases: Array<[HealthCheckReport['ai'], string, string]> = [
    [{ status: 'local', ok: true, detail: 'raw', error: null },
      '✓本地运行模式可用，无需在线模型', '✓Local mode is available; no online model needed'],
    [{ status: 'unconfigured', ok: false, detail: null, error: failure },
      '✗尚未配置可用的模型', '✗No usable model configured'],
    [{ status: 'unverified', ok: true, detail: 'demo · m1', error: null },
      '○已配置 demo · m1，连接待验证，完成引导后可在设置 → 模型服务中测试',
      '○demo · m1 is configured but not verified; after setup, test it in Settings → Model services'],
    [{ status: 'verified', ok: true, detail: 'demo · m1', error: null },
      '✓demo · m1 连接验证成功', '✓demo · m1 connection verified'],
    [{ status: 'failed', ok: false, detail: 'demo · m1', error: failure },
      '✗demo · m1 连接验证失败，完成引导后请在设置 → 模型服务中检查并重新测试',
      '✗demo · m1 failed the connection test; after setup, check it in Settings → Model services'],
    [{ status: 'unavailable', ok: false, detail: null, error: failure }, '✗不可用', '✗Unavailable'],
  ];
  it.each(cases)('shows %o in Chinese and English', async (ai, zh, en) => {
    for (const [locale, text] of [['zh-CN', zh], ['en-US', en]] as Array<[SupportedLocale, string]>) {
      await act(async () => root.render(withI18n(<EnvironmentStep report={reportFor(ai)} loading={false} />, locale)));
      expect(aiRow()).toBe(text);
    }
  });
});

describe('OnboardingWizard environment check', () => {
  const models: LlmModel[] = ['m1', 'm2'].map((id) => ({ provider: 'demo', id, name: id }));
  const preference = { preference: 'zh-CN', systemLocale: 'zh-CN', effectiveLocale: 'zh-CN' } as const;
  let previousI18n: ReturnType<typeof getI18n>;
  let previousLocale: SupportedLocale;

  beforeEach(() => {
    previousI18n = getI18n();
    previousLocale = i18nCurrentLocale();
  });
  afterEach(() => {
    setI18n(previousI18n);
    i18nSetCurrentLocale(previousLocale);
  });

  const prefs: typeof fallbackClient.prefs = {
    get: async () => ({ ok: true, data: preference }),
    update: async () => ({ ok: true, data: preference }),
  };
  const click = async (text: string) => {
    const button = Array.from(node.querySelectorAll('button')).find((item) => item.textContent === text);
    expect(button, text).toBeDefined();
    await act(async () => button!.click());
  };
  async function mount(client: typeof fallbackClient) {
    const store = createStore();
    store.set(disclaimersAcceptedAtom, true);
    store.set(llmStateAtom, { ...store.get(llmStateAtom), model: undefined });
    await act(async () => root.render(
      <Provider store={store}>
        <FinagentClientProvider client={client}><I18nProvider><OnboardingOverlay /></I18nProvider></FinagentClientProvider>
      </Provider>
    ));
    return store;
  }

  async function open(accepted: boolean) {
    const probes: string[] = [];
    const results = new Map<string, boolean>();
    let selected: LlmModel | undefined;
    const runtime = () => ({
      runtimeProvider: 'pi-runtime', model: selected, thinkingLevel: 'off', availableThinkingLevels: [], isStreaming: false,
    });
    const client: typeof fallbackClient = {
      ...fallbackClient,
      prefs,
      llm: {
        ...fallbackClient.llm,
        getState: async () => ({ ok: true, data: runtime() }),
        listModels: async () => ({ ok: true, data: models }),
        getProviders: async () => ({ ok: true, data: [{ provider: 'demo', status: 'connected' }] }),
        listCredentials: async () => ({ ok: true, data: [] }),
        setModel: async (_provider, modelId) => {
          selected = models.find((model) => model.id === modelId);
          return { ok: true, data: runtime() };
        },
        testProvider: async (provider, modelId) => {
          probes.push(modelId);
          results.set(modelId, accepted);
          return { ok: true, data: { ok: accepted, message: accepted ? 'OK' : '401 invalid key', provider, modelId } };
        },
      },
      health: {
        check: async () => {
          const passed = selected && results.get(selected.id);
          const status = !selected ? 'unconfigured' : passed === undefined ? 'unverified' : passed ? 'verified' : 'failed';
          return { ok: true, data: reportFor({
            status, ok: !!selected && passed !== false, detail: selected ? `demo · ${selected.id}` : null, error: null,
          }) };
        },
      },
    };
    const store = await mount(client);
    return {
      probes,
      choose: (modelId: string) => act(async () => { await store.set(setLlmModelAtom, { client, provider: 'demo', modelId }); }),
    };
  }

  it.each([
    ['LLM_UNAVAILABLE', true],
    ['PI_LLM_ENV_MISSING', false],
  ] as const)('continues without a model only in local mode, before the environment is checked (%s)', async (code, local) => {
    const note = '本地运行模式可用，无需在线模型';
    const report = reportFor({ status: 'local', ok: true, detail: null, error: null });
    const health = Promise.withResolvers<{ ok: true; data: HealthCheckReport }>();
    let checks = 0;
    await mount({
      ...fallbackClient,
      prefs,
      llm: { ...fallbackClient.llm, getState: async () => ({ ok: false, error: { code, message: code } }) },
      health: {
        check: () => {
          checks += 1;
          return health.promise;
        },
      },
    });
    await click('继续');
    expect(node.textContent).toContain('连接 AI');
    expect(node.textContent?.includes(note)).toBe(local);
    expect(checks).toBe(0);
    for (let step = 0; step < 3; step += 1) await click('继续');
    expect(node.textContent?.includes('正在检查环境…')).toBe(local);
    await act(async () => health.resolve({ ok: true, data: report }));
    expect(aiRow()).toBe(local ? '✓' + note : undefined);
    expect(checks).toBe(local ? 1 : 0);
  });

  it('checks the model chosen in the wizard and leaves it unverified without sending a probe', async () => {
    const { probes, choose } = await open(true);
    await click('继续');
    await choose('m1');
    await click('继续');
    await click('继续');
    expect(aiRow()).toBe('○已配置 demo · m1，连接待验证，完成引导后可在设置 → 模型服务中测试');
    expect(probes).toEqual([]);
  });

  it.each([
    [true, 'm1', '✓demo · m1 连接验证成功'],
    [false, 'm1', '✗demo · m1 连接验证失败，完成引导后请在设置 → 模型服务中检查并重新测试'],
    [true, 'm2', '○已配置 demo · m2，连接待验证，完成引导后可在设置 → 模型服务中测试'],
  ])('shows the existing manual test (accepted: %p) for the model %s', async (accepted, chosen, text) => {
    const { probes, choose } = await open(accepted);
    await click('继续');
    await click('测试');
    expect(probes).toEqual([]);
    await click('开始测试');
    expect(probes).toEqual(['m1']);
    await choose(chosen);
    await click('继续');
    await click('继续');
    expect(aiRow()).toBe(text);
    expect(probes).toEqual(['m1']);
  });

  it('still leaves the wizard on the first page when the configured model loads late', async () => {
    const { choose } = await open(true);
    expect(overlay()).not.toBeNull();
    await choose('m1');
    expect(overlay()).toBeNull();
  });

  it.each(['暂时跳过', '开始使用研迹'])('closes a wizard that went on after the model was chosen with %s', async (last) => {
    const { choose } = await open(true);
    await click('继续');
    await choose('m1');
    await click('继续');
    await click('继续');
    expect(overlay()).not.toBeNull();
    await click(last);
    expect(overlay()).toBeNull();
  });
});
