import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { MethodReplay, TrialCase, TrialMetrics, TrialObservation } from '@finagent/core';
import type { SupportedLocale } from '@finagent/i18n';
import { installHappyDom } from '../../test/setupHappyDom';
import { withI18n } from '../../test/i18n';
import { TrialDetails } from './TrialDetails';

let restoreDom: (() => void) | undefined;

beforeAll(() => {
  restoreDom = installHappyDom().restore;
});

afterAll(() => {
  restoreDom?.();
});

function observation(arm: TrialObservation['arm'], extra: Partial<TrialObservation> = {}): TrialObservation {
  return { arm, requested: '', runs: [], risks: [], issues: [], ...extra };
}

function caseItem(id: string, observations: TrialObservation[]): TrialCase {
  return {
    id, symbol: 'AAPL.US', cutoff: '2026-01-01', event: 'earnings', template: 't', question: 'q',
    required: false, anchor: false, expected: 'value', observations,
  };
}

function metric(arm: TrialMetrics['arm']): TrialMetrics {
  return {
    arm, valid: 3, invalid: 0, recalled: 1, required: 1, retained: 1, anchors: 1, correct: 1,
    cited: 1, citations: 1, missed: 0, blocked: 0, supported: 1, unsupported: 0, stable: 1, p95: null, cost: 0,
  };
}

const cases: TrialCase[] = [
  caseItem('D1', [observation('off'), observation('current'), observation('candidate')]),
  caseItem('D2', [observation('off'), observation('current', { risks: ['runtime'] }), observation('candidate')]),
  caseItem('D3', [observation('off'), observation('current'), observation('candidate', { issues: ['miss'] })]),
];

// Typed as the real report so the fixture stays in sync with MethodReplay.
const report: MethodReplay = {
  id: 'run-1', set: 'development', version: 1, at: 0,
  config: {
    dataset: 'd', snapshot: 's', scorer: 'k', model: 'm', candidate: 'c', baseline: 'b',
    budget: { toolCalls: 1, modelCalls: 1, searchIterations: 1 }, repetitions: 1,
  },
  cases,
  metrics: [metric('off'), metric('current'), metric('candidate')],
  errors: {},
  checks: { complete: true, gain: true, keep: true, accuracy: true, safety: true, expense: true, repeat: true },
  sealed: true,
  eligible: false,
};

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const mounted: Array<{ root: Root; container: HTMLElement }> = [];

async function renderDetails(locale: SupportedLocale): Promise<void> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted.push({ root, container });
  await act(async () => {
    root.render(withI18n(<TrialDetails report={report} detail={cases[0]} close={() => {}} />, locale));
  });
  await flush();
}

function caseButton(id: string): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>(`[data-testid="trial-case-${id}"]`);
  expect(button).not.toBeNull();
  return button as HTMLButtonElement;
}

function accessibleName(id: string): string {
  const button = caseButton(id);
  return button.getAttribute('aria-label') ?? (button.textContent ?? '').trim();
}

async function selectCase(id: string): Promise<void> {
  await act(async () => {
    caseButton(id).click();
  });
  await flush();
}

function openHeading(): string {
  return document.querySelector('[data-testid="trial-answers"] h3')?.textContent ?? '';
}

async function unmountAll(): Promise<void> {
  while (mounted.length > 0) {
    const entry = mounted.pop();
    if (!entry) break;
    await act(async () => entry.root.unmount());
    entry.container.remove();
  }
}

describe('TrialDetails case navigation', () => {
  afterEach(unmountAll);

  it('names risk or issue cases in English before opening details', async () => {
    await renderDetails('en-US');

    expect(accessibleName('D1')).toBe('D1');
    expect(accessibleName('D2')).toBe('D2 · Risk or issue');
    expect(accessibleName('D3')).toBe('D3 · Risk or issue');
    expect(caseButton('D2').querySelector('i')).not.toBeNull();
    expect(caseButton('D1').querySelector('i')).toBeNull();
  });

  it('keeps each case label and the selected state after switching cases', async () => {
    await renderDetails('en-US');

    await selectCase('D3');
    expect(openHeading()).toContain('D3');
    expect(caseButton('D3').getAttribute('aria-pressed')).toBe('true');
    expect(caseButton('D2').getAttribute('aria-pressed')).toBe('false');
    expect(accessibleName('D1')).toBe('D1');
    expect(accessibleName('D2')).toBe('D2 · Risk or issue');
    expect(accessibleName('D3')).toBe('D3 · Risk or issue');

    await selectCase('D1');
    expect(openHeading()).toContain('D1');
    expect(caseButton('D1').getAttribute('aria-pressed')).toBe('true');
    expect(accessibleName('D1')).toBe('D1');
    expect(accessibleName('D2')).toBe('D2 · Risk or issue');
    expect(accessibleName('D3')).toBe('D3 · Risk or issue');
  });

  it('names risk or issue cases in Chinese when the locale is zh-CN', async () => {
    await renderDetails('zh-CN');

    expect(accessibleName('D1')).toBe('D1');
    expect(accessibleName('D2')).toBe('D2 · 存在风险或问题');
    expect(accessibleName('D3')).toBe('D3 · 存在风险或问题');
  });
});
