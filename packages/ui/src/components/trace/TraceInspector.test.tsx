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
    const trace: TrailTrace = { ...traceWith('completed'), sources: [], traceRef: { backend, url: 'https://example.test/trace/1' } };
    const { button, cleanup } = await render(trace, (u) => opened.push(u));
    expect(button).toBeNull();
    expect(opened).toEqual([]);
    await cleanup();
  });
});

describe('TraceInspector tabs', () => {
  const names = ['Overview', 'Timeline', 'Context', 'Details'];
  const trace: TrailTrace = {
    ...traceWith('completed'),
    steps: [{ id: 'step-1', kind: 'user', label: 'hello', timestamp: 1_700_000_000_000, source: 'event' }],
  };

  async function render() {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <TestI18n>
          <TraceInspector trace={trace} onClose={() => {}} />
        </TestI18n>
      );
    });
    const tabs = () => Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const selected = () => tabs().filter((tab) => tab.getAttribute('aria-selected') === 'true');
    return {
      tabs,
      expectActive: (name: string) => {
        const [tab, ...others] = selected();
        expect(others).toEqual([]);
        expect(tab.textContent).toBe(name);
        const panels = document.body.querySelectorAll('[role="tabpanel"]');
        expect(panels).toHaveLength(1);
        expect(tab.getAttribute('aria-controls')).toBe(panels[0].id);
        expect(panels[0].getAttribute('aria-labelledby')).toBe(tab.id);
        return panels[0];
      },
      press: async (key: string, shiftKey = false) => {
        await act(async () => {
          document.activeElement!.dispatchEvent(new window.KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));
          await new Promise((resolve) => setTimeout(resolve, 5));
        });
      },
      cleanup: async () => { await act(async () => root.unmount()); container.remove(); },
    };
  }

  it('names the tab list and starts on the overview', async () => {
    const view = await render();
    expect(document.body.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe('Trace');
    expect(view.tabs().map((tab) => tab.textContent)).toEqual(names);
    expect(view.expectActive('Overview').querySelector('[data-testid="trace-overview"]')).not.toBeNull();
    await view.cleanup();
  });

  it('moves focus and switches the view with the arrow keys, Home and End', async () => {
    const view = await render();
    await act(async () => view.tabs()[0].focus());
    for (const [key, name] of [
      ['ArrowRight', 'Timeline'], ['ArrowRight', 'Context'], ['ArrowLeft', 'Timeline'], ['End', 'Details'], ['Home', 'Overview'],
    ]) {
      await view.press(key);
      expect(document.activeElement?.textContent).toBe(name);
      expect(view.expectActive(name).querySelector(`[data-testid="trace-${name.toLowerCase()}"]`)).not.toBeNull();
      expect(view.tabs().filter((tab) => tab.tabIndex === 0).map((tab) => tab.textContent)).toEqual([name]);
    }
    await view.cleanup();
  });

  it('leaves the tab list backwards with Shift+Tab', async () => {
    const view = await render();
    await act(async () => view.tabs()[0].focus());
    await view.press('Tab', true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close dialog');
    await view.cleanup();
  });

  it('switches the view with the mouse', async () => {
    const view = await render();
    await act(async () => {
      view.tabs()[3].dispatchEvent(new window.MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
    });
    expect(view.expectActive('Details').querySelector('[data-testid="trace-details"]')).not.toBeNull();
    expect(document.body.querySelector('[data-testid="trace-overview"]')).toBeNull();
    await view.cleanup();
  });
});

describe('TraceInspector timeline step accessibility', () => {
  it('exposes aria-expanded and unique aria-controls only while each tool step is open', async () => {
    const toolSteps: TrailTrace['steps'] = ['AAA.US', 'BBB.US'].map((symbol, i) => ({
      id: `step-${i}`,
      kind: 'tool' as const,
      label: 'get_quote',
      timestamp: 1_700_000_000_000 + i,
      source: 'event' as const,
      tool: {
        id: `call-${i}`,
        toolName: 'get_quote',
        args: { symbol },
        status: 'success' as const,
        source: 'event' as const,
        startedAt: 1_700_000_000_000 + i,
        durationMs: 25,
      },
    }));
    const trace: TrailTrace = {
      ...traceWith('completed'),
      steps: [
        { id: 'step-user', kind: 'user', label: 'check quotes', timestamp: 1_699_999_999_999, source: 'event' },
        ...toolSteps,
      ],
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <TestI18n>
          <TraceInspector trace={trace} onClose={() => {}} />
        </TestI18n>
      );
    });

    const timelineTab = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
      .find((tab) => tab.textContent === 'Timeline')!;
    await act(async () => {
      timelineTab.dispatchEvent(new window.MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
    });

    const timeline = document.body.querySelector('[data-testid="trace-timeline"]')!;
    expect(timeline.textContent).toContain('check quotes');
    const buttons = Array.from(timeline.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons).toHaveLength(2);

    const expanded = () => buttons.map((b) => b.getAttribute('aria-expanded'));
    const controls = () => buttons.map((b) => b.getAttribute('aria-controls'));

    expect(expanded()).toEqual(['false', 'false']);
    expect(controls()).toEqual([null, null]);

    // 1. Open first tool step
    await act(async () => buttons[0].click());
    expect(expanded()).toEqual(['true', 'false']);
    const firstId = controls()[0];
    expect(firstId).toBeTruthy();
    expect(controls()[1]).toBeNull();
    expect(document.getElementById(firstId!)?.textContent).toContain('AAA.US');

    // 2. Open second tool step as well
    await act(async () => buttons[1].click());
    expect(expanded()).toEqual(['true', 'true']);
    const secondId = controls()[1];
    expect(secondId).toBeTruthy();
    expect(secondId).not.toBe(firstId);
    expect(document.getElementById(firstId!)?.textContent).toContain('AAA.US');
    expect(document.getElementById(secondId!)?.textContent).toContain('BBB.US');

    // 3. Collapse first tool step — aria-controls clears cleanly without dangling ref
    await act(async () => buttons[0].click());
    expect(expanded()).toEqual(['false', 'true']);
    expect(controls()).toEqual([null, secondId]);
    expect(document.getElementById(firstId!)).toBeNull();
    expect(document.getElementById(secondId!)?.textContent).toContain('BBB.US');

    await act(async () => root.unmount());
    container.remove();
  });
});
