import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { common as zhCommon } from '../../../../i18n/src/locales/zh-CN/common';
import { settings as zhSettings } from '../../../../i18n/src/locales/zh-CN/settings';
import { fallbackClient, FinagentClientProvider, type FinagentClient, type SkillListItem } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { SkillsView } from './SkillsView';

let restoreDom: (() => void) | undefined;
beforeAll(() => {
  restoreDom = installHappyDom().restore;
});
afterAll(() => {
  restoreDom?.();
});

const SKILL: SkillListItem = {
  id: 'longbridge',
  name: 'Longbridge',
  keywords: ['quote'],
  enabled: true,
  description: 'Market data via Longbridge CLI',
  riskLevel: 'read_only',
  tier: 'read',
};

// A private zh-CN instance, passed through a provider so no global i18n state changes.
function zhI18n() {
  const instance = createInstance();
  void instance.init({
    resources: { 'zh-CN': { common: zhCommon, settings: zhSettings } },
    lng: 'zh-CN',
    defaultNS: 'common',
    ns: ['common', 'settings'],
    interpolation: { escapeValue: false },
    nsSeparator: '.',
    keySeparator: '.',
    initImmediate: false,
  });
  return instance;
}

async function failToggle(setEnabled: FinagentClient['skills']['setEnabled']): Promise<string> {
  const client: FinagentClient = {
    ...fallbackClient,
    skills: {
      list: async () => ({ ok: true, data: [SKILL] }),
      setEnabled,
      listResources: async () => ({ ok: true, data: [] }),
      readResource: async () => ({ ok: true, data: '' }),
      readiness: async () => ({ ok: true, data: [] }),
    },
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <I18nextProvider i18n={zhI18n()}>
        <FinagentClientProvider client={client}>
          <SkillsView />
        </FinagentClientProvider>
      </I18nextProvider>
    );
  });
  await act(async () => {
    container.querySelector('[role="switch"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  const text = container.querySelector('[data-testid="skill-toggle-error-longbridge"]')?.textContent ?? '';
  await act(async () => root.unmount());
  container.remove();
  return text;
}

describe('useSkillToggle fallback error', () => {
  it('is localized when the IPC returns no message', async () => {
    const text = await failToggle(async () => ({ ok: false, error: { code: 'IPC_FAIL', message: '' } }));
    expect(text).toBe('更新技能失败。');
  });

  it('is localized when the IPC throws', async () => {
    const text = await failToggle(async () => {
      throw new Error('boom');
    });
    expect(text).toBe('更新技能失败。');
  });
});
