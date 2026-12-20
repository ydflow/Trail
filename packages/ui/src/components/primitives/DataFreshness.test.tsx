import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installHappyDom } from '../../test/setupHappyDom';
import { DataFreshness } from './DataFreshness';
import { I18nextProvider, makeTestI18n } from '../../test/i18nTest';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

function renderText(element: React.ReactElement, locale: 'en-US' | 'zh-CN' = 'en-US'): string {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<I18nextProvider i18n={makeTestI18n(locale)}>{element}</I18nextProvider>);
  });
  const text = container.textContent ?? '';
  act(() => root.unmount());
  container.remove();
  return text;
}

describe('DataFreshness', () => {
  it('renders provider + updated time when a timestamp is present', () => {
    const text = renderText(<DataFreshness providerName="Longbridge" updatedAtMs={1_700_000_000_000} />);
    expect(text).toMatch(/Longbridge · Updated/);
  });

  it('appends a Delayed marker when flagged', () => {
    const text = renderText(<DataFreshness providerName="Massive" updatedAtMs={1_700_000_000_000} delayed />);
    expect(text).toContain('· Delayed');
  });

  it('uses the selected Chinese locale for the time and both freshness labels', () => {
    const at = 1_700_000_000_000;
    const time = new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    expect(renderText(<DataFreshness updatedAtMs={at} delayed />, 'zh-CN')).toBe(`更新于 ${time} · 延迟行情`);
  });

  it('renders nothing without a valid timestamp', () => {
    expect(renderText(<DataFreshness providerName="Longbridge" />)).toBe('');
    expect(renderText(<DataFreshness providerName="Longbridge" updatedAtMs={NaN} />)).toBe('');
    expect(renderText(<DataFreshness providerName="Longbridge" updatedAtMs={0} />)).toBe('');
  });

  it('renders nothing for a finite timestamp outside the Date range', () => {
    expect(renderText(<DataFreshness providerName="Longbridge" updatedAtMs={8_640_000_000_000_001} delayed />)).toBe('');
  });
});
