import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Quote } from '@finagent/core';
import { i18nCurrentLocale, i18nSetCurrentLocale } from '@finagent/i18n';
import { installHappyDom } from '../../../test/setupHappyDom';
import { TestI18n, i18nInstance } from '../../../test/testI18n';
import { QuoteCard } from './QuoteCard';

let restore: () => void;
let initialLocale = i18nCurrentLocale();
beforeAll(() => {
  i18nInstance();
  initialLocale = i18nCurrentLocale();
  restore = installHappyDom().restore;
});
afterEach(() => i18nSetCurrentLocale(initialLocale));
afterAll(() => restore());

const QUOTE: Quote = {
  symbol: '0700.HK',
  lastPrice: 4120.5,
  change: 1.5,
  changePercent: 0.4,
  volume: 1_200_000_000,
  timestamp: 1_700_000_000_000,
  high: 4150,
  low: 4100,
  open: 4110,
  prevClose: 4119,
};

async function render(locale: 'zh-CN' | 'en-US', quote: Quote = QUOTE): Promise<string> {
  i18nInstance(); // creating the shared instance resets the formatter locale, so do it first
  i18nSetCurrentLocale(locale);
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <TestI18n>
        <QuoteCard quote={quote} />
      </TestI18n>
    );
  });
  const text = container.textContent ?? '';
  await act(async () => root.unmount());
  return text;
}

describe('QuoteCard number formatting', () => {
  it('uses locale compaction and no hardcoded $ in zh-CN', async () => {
    const text = await render('zh-CN');
    expect(text).toContain('12亿');
    expect(text).toContain('4,120.50');
    expect(text).not.toContain('$');
    expect(text).not.toMatch(/\d(B|M|K)(?![a-z])/);
  });

  it('uses en-US compaction and grouping in en-US', async () => {
    const text = await render('en-US');
    expect(text).toContain('1.2B');
    expect(text).toContain('4,120.50');
    expect(text).not.toContain('$');
  });
});

it('accepts seconds and milliseconds but leaves missing quote times unknown', async () => {
  const seconds = 1_699_559_040;
  const ms = seconds * 1000;
  const stamp = new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const fromSeconds = await render('en-US', { ...QUOTE, timestamp: seconds });
  expect(fromSeconds).toContain(stamp);
  expect(await render('en-US', { ...QUOTE, timestamp: ms })).toBe(fromSeconds);
  const unknown = await render('en-US', { ...QUOTE, timestamp: 0 });
  expect(unknown).toBe(fromSeconds.replace(stamp, '—'));
  expect(await render('en-US', { ...QUOTE, timestamp: seconds, timestampUnverified: true })).toBe(unknown);
});
