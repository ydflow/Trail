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
