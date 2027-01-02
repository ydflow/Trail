import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fallbackClient, FinagentClientProvider, type FinagentClient } from '../../client'
import type { ConnectionEntry, HealthCheckReport } from '../../client/connections'
import { installHappyDom } from '../../test/setupHappyDom'
import { createStore, Provider } from 'jotai'
import { navSectionAtom, settingsProviderAtom, settingsTabAtom } from '../../atoms'
import { withI18n } from '../../test/i18n'
import { ProfileSecurityView } from './ProfileSecurityView'

let restoreDom: (() => void) | undefined

beforeAll(() => {
  restoreDom = installHappyDom().restore
})

afterAll(() => {
  restoreDom?.()
})

const CONNECTION: ConnectionEntry = {
  providerId: 'longbridge',
  kind: 'broker-account',
  name: 'Longbridge',
  status: 'connected',
  health: null,
  coverage: null,
  configurable: false,
  configured: true,
  hasAccount: true,
  accountLabel: 'Demo account',
  error: null,
}

const HEALTH: HealthCheckReport = {
  ai: { status: 'verified', ok: true, detail: 'ok', error: null },
  marketData: { ok: false, detail: 'offline', error: { code: 'OFFLINE', message: 'offline' } },
  skills: { ok: true, detail: 'ok', error: null },
  agentRuntime: { ok: true, detail: 'ok', error: null },
}

async function flushAsync(rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
}

async function render(client: FinagentClient, locale: 'en-US' | 'zh-CN' = 'en-US') {
  const store = createStore()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(withI18n(
      <FinagentClientProvider client={client}>
        <ProfileSecurityView />
      </FinagentClientProvider>,
      locale,
      <Provider store={store}>
        <FinagentClientProvider client={client}>
          <ProfileSecurityView />
        </FinagentClientProvider>
      </Provider>, locale,
    ))
  })
  return { container, root, store }
}

describe('ProfileSecurityView', () => {
  it('renders connection and health state from existing client channels', async () => {
    const client: FinagentClient = {
      ...fallbackClient,
      connections: { ...fallbackClient.connections!, list: async () => ({ ok: true, data: [CONNECTION] }) },
      health: { check: async () => ({ ok: true, data: HEALTH }) },
      about: { get: async () => ({ ok: true, data: { version: '1.2.3', channel: 'test', build: 'abc123' } }) },
    }
    const { container, root } = await render(client)
    await flushAsync()

    expect(container.querySelector('[data-testid="profile-view"]')).not.toBeNull()
    expect(container.textContent).toContain('Local Trail workspace')
    expect(container.textContent).toContain('Longbridge')
    expect(container.textContent).toContain('Demo account')
    expect(container.textContent).toContain('1.2.3')
    expect(container.textContent).toContain('Needs attention')

    await act(async () => root.unmount())
    container.remove()
  })

  it('keeps the last known state on refresh failure and routes to the relevant settings', async () => {
    let offline = false
    const { container, root, store } = await render({
      ...fallbackClient,
      connections: { ...fallbackClient.connections!, list: async () => {
        if (offline) throw new Error('private diagnostic')
        return { ok: true, data: [{ ...CONNECTION, accountLabel: ' null ' }] }
      } },
      health: { check: async () => ({ ok: true, data: HEALTH }) },
      about: { get: async () => ({ ok: true, data: { version: '1.2.3', channel: 'test', build: 'dev' } }) },
    }, 'zh-CN')
    const button = (id: string) => container.querySelector<HTMLButtonElement>('[data-testid="' + id + '"]')!
    try {
      await flushAsync()
      expect(container.querySelector('details')?.open).toBe(false)
      expect(button('profile-service-longbridge').textContent).toContain('券商账户')
      expect(button('profile-service-longbridge').textContent).toContain('已连接')
      expect(container.textContent).not.toContain('null')
      offline = true
      await act(async () => button('profile-refresh').click())
      await flushAsync()
      expect(container.textContent).toContain('部分连接状态未更新')
      expect(container.textContent).not.toContain('private diagnostic')
      expect(button('profile-service-longbridge').textContent).toContain('Longbridge')
      await act(async () => button('profile-service-longbridge').click())
      expect(store.get(navSectionAtom)).toBe('settings')
      expect(store.get(settingsTabAtom)).toBe('connections')
      expect(store.get(settingsProviderAtom)).toBe('longbridge')
      await act(async () => button('profile-health-ai').click())
      expect(store.get(settingsTabAtom)).toBe('llm')
      expect(store.get(settingsProviderAtom)).toBeNull()
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('shows unavailable states without fabricating identity data', async () => {
    const { container, root } = await render({ ...fallbackClient, connections: undefined, health: undefined })
    await flushAsync()

    expect(container.textContent).toContain('No connection entries are available')
    expect(container.textContent).toContain('—')
    expect(container.textContent).not.toContain('Alex')
    expect(container.textContent).not.toContain('alex@example.com')

    await act(async () => root.unmount())
    container.remove()
  })

  it('localizes connection status labels in zh-CN and en-US while keeping names intact', async () => {
    const notInstalled: ConnectionEntry = {
      ...CONNECTION,
      providerId: 'massive',
      name: 'Massive',
      status: 'not-installed',
      configured: false,
      hasAccount: false,
      accountLabel: 'API key',
    }
    const client: FinagentClient = {
      ...fallbackClient,
      connections: { ...fallbackClient.connections!, list: async () => ({ ok: true, data: [CONNECTION, notInstalled] }) },
      health: { check: async () => ({ ok: true, data: HEALTH }) },
    }

    const zh = await render(client, 'zh-CN')
    await flushAsync()
    expect(zh.container.textContent).toContain('Longbridge')
    expect(zh.container.textContent).toContain('Demo account')
    expect(zh.container.textContent).toContain('Massive')
    expect(zh.container.textContent).toContain('API key')
    expect(zh.container.textContent).toContain('已连接')
    expect(zh.container.textContent).toContain('未安装')
    expect(zh.container.textContent).not.toContain('not installed')
    await act(async () => zh.root.unmount())
    zh.container.remove()

    const en = await render(client, 'en-US')
    await flushAsync()
    expect(en.container.textContent).toContain('Longbridge')
    expect(en.container.textContent).toContain('Massive')
    expect(en.container.textContent).toContain('Connected')
    expect(en.container.textContent).toContain('Not installed')
    await act(async () => en.root.unmount())
    en.container.remove()
  })
})
