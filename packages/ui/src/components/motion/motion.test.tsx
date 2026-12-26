import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { installHappyDom } from '../../test/setupHappyDom'
import { AgentAmbientField } from './AgentAmbientField'
import { SubtleDotField } from './SubtleDotField'

let restoreDom: (() => void) | undefined

beforeAll(() => {
  restoreDom = installHappyDom().restore
})

afterAll(() => {
  restoreDom?.()
})

async function render(element: React.ReactElement) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(element)
  })
  return { container, root }
}

describe('motion foundation', () => {
  it('maps agent states to a stable semantic field without animating idle or error', async () => {
    const { container: thinking } = await render(<AgentAmbientField state="thinking" particleCount={20} />)
    expect(thinking.querySelector('[data-testid="agent-ambient-field"]')?.getAttribute('data-motion-state')).toBe('thinking')
    expect(thinking.querySelectorAll('.trail-motion-ambient__particle')).toHaveLength(20)

    const { container: idle } = await render(<AgentAmbientField state="idle" />)
    expect(idle.querySelectorAll('.trail-motion-ambient__particle')).toHaveLength(0)

    const { container: error } = await render(<AgentAmbientField state="error" />)
    expect(error.querySelector('[data-testid="agent-ambient-field"]')?.getAttribute('data-motion-state')).toBe('error')
    expect(error.querySelectorAll('.trail-motion-ambient__particle')).toHaveLength(0)
  })

  it('keeps Discover scanning dots bounded and decorative', async () => {
    const { container } = await render(<SubtleDotField dotCount={100} />)
    const field = container.querySelector('[data-testid="subtle-dot-field"]')
    expect(field?.getAttribute('aria-hidden')).toBe('true')
    expect(field?.querySelectorAll('.trail-motion-dot-field__dot')).toHaveLength(48)
  })

  it('honors a reduced-motion media query without changing semantic state', async () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = (() => ({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia

    const { container } = await render(<AgentAmbientField state="tool" particleCount={12} />)
    const field = container.querySelector('[data-testid="agent-ambient-field"]')
    expect(field?.getAttribute('data-reduced-motion')).toBe('true')
    expect(field?.getAttribute('data-motion-state')).toBe('tool')
    window.matchMedia = originalMatchMedia
  })

  it('preserves bounded, deterministic positions and pauses until visible and on screen', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver')
    const hidden = Object.getOwnPropertyDescriptor(document, 'hidden')
    let callback!: IntersectionObserverCallback
    let disconnected = 0
    let background = false
    class Observer {
      constructor(cb: IntersectionObserverCallback) { callback = cb }
      observe() {}
      disconnect() { disconnected++ }
    }
    Object.defineProperty(globalThis, 'IntersectionObserver', { configurable: true, value: Observer })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => background })
    try {
      const { container, root } = await render(<AgentAmbientField state="thinking" particleCount={500} />)
      const field = container.querySelector('[data-testid="agent-ambient-field"]')!
      const positions = () => Array.from(field.querySelectorAll('.trail-motion-ambient__particle'), el => el.getAttribute('style'))
      const initial = positions()
      expect(initial).toHaveLength(60)
      expect(new Set(initial).size).toBeGreaterThan(1)
      const visible = async (onScreen: boolean) => act(async () => {
        callback([{ isIntersecting: onScreen } as IntersectionObserverEntry], {} as IntersectionObserver)
      })
      const hide = async (value: boolean) => act(async () => {
        background = value
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(field.getAttribute('data-paused')).toBe('false')
      await visible(false)
      expect(field.getAttribute('data-paused')).toBe('true')
      await hide(true)
      await visible(true)
      expect(field.getAttribute('data-paused')).toBe('true')
      await hide(false)
      expect(field.getAttribute('data-paused')).toBe('false')
      await act(async () => root.render(<AgentAmbientField state="tool" particleCount={600} />))
      expect(positions()).toEqual(initial)
      await act(async () => root.unmount())
      expect(disconnected).toBe(1)
    } finally {
      if (original) Object.defineProperty(globalThis, 'IntersectionObserver', original)
      else Reflect.deleteProperty(globalThis, 'IntersectionObserver')
      if (hidden) Object.defineProperty(document, 'hidden', hidden)
      else Reflect.deleteProperty(document, 'hidden')
    }
  })
})
