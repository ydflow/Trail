import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { TrailTrace } from '@finagent/core';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';

let restore: () => void;
let TraceInspector: typeof import('./TraceInspector')['TraceInspector'];
beforeAll(async () => {
  restore = installHappyDom().restore;
  ({ TraceInspector } = await import('./TraceInspector'));
});
afterAll(async () => {
  // Radix FocusScope fires a timer after the dialog unmounts and needs CustomEvent: let it run first.
  await new Promise((resolve) => setTimeout(resolve, 10));
  restore();
});

function traceWith(status: TrailTrace['status']): TrailTrace {
  return {
    runId: `run-${status}`,
    status,
    startedAt: 1_700_000_000_000,
    input: 'hello',
    completeness: 'complete',
    sources: [],
    tools: [],
    steps: [],
    context: [],
  };
}

async function statusLabel(status: TrailTrace['status']): Promise<string> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <TestI18n>
        <TraceInspector trace={traceWith(status)} onClose={() => {}} />
      </TestI18n>
    );
  });
  const label = document.body.querySelector('span.font-medium.text-foreground')?.textContent ?? '';
  await act(async () => root.unmount());
  container.remove();
  return label;
}

describe('TraceInspector status row', () => {
  it.each([
    ['completed', 'Success'],
    ['failed', 'Failed'],
    ['cancelled', 'Cancelled'],
    ['running', 'running'],
  ] as const)('labels a %s run as %s', async (status, label) => {
    expect(await statusLabel(status)).toBe(label);
  });
});

describe('TraceInspector provider labels', () => {
  async function render(trace: TrailTrace, onOpen: (url: string) => void) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <TestI18n>
          <TraceInspector trace={trace} onClose={() => {}} onOpenLangSmith={onOpen} />
        </TestI18n>
      );
    });
    const button = document.body.querySelector('[data-testid="trace-open-langsmith"]');
    const text = document.body.textContent ?? '';
    return { button, text, cleanup: async () => { await act(async () => root.unmount()); container.remove(); } };
  }

  it.each([
    ['langfuse', 'Open in Langfuse', 'Langfuse'],
    ['langsmith', 'Open in LangSmith', 'LangSmith'],
  ] as const)('labels a %s trace and its external action', async (backend, action, chip) => {
    const opened: string[] = [];
    const url = `https://${backend}.example/trace/1`;
    const trace: TrailTrace = { ...traceWith('completed'), sources: [backend], traceRef: { backend, url } };
    const { button, text, cleanup } = await render(trace, (u) => opened.push(u));
    expect(button?.textContent).toBe(action);
    expect(text).toContain(chip);
    await act(async () => (button as HTMLElement).click());
    expect(opened).toEqual([url]);
    await cleanup();
  });

  it.each(['local', 'none'] as const)('hides the external action for a %s trace reference that has a URL', async (backend) => {
    const opened: string[] = [];
    const trace: TrailTrace = { ...traceWith('completed'), sources: [backend], traceRef: { backend, url: 'https://example.test/trace/1' } };
    const { button, cleanup } = await render(trace, (u) => opened.push(u));
    expect(button).toBeNull();
    expect(opened).toEqual([]);
    await cleanup();
  });
});
