import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { TimeSeriesChartBlock } from '@finagent/core';
import { installHappyDom } from '../../../test/setupHappyDom';
import { withI18n } from '../../../test/i18n';
import { TimeSeriesChartBlockView } from './TimeSeriesChartBlockView';

let dom: ReturnType<typeof installHappyDom>;

beforeAll(() => {
  dom = installHappyDom();
});

afterAll(() => {
  dom.restore();
});

describe('TimeSeriesChartBlockView', () => {
  test('keeps the hover point valid when a streamed series gets shorter', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const points = [
      { t: '2026-01-01', v: 10 },
      { t: '2026-01-02', v: 20 },
      { t: '2026-01-03', v: 30 },
      { t: '2026-01-04', v: 40 },
    ];
    const block: TimeSeriesChartBlock = {
      type: 'time_series_chart',
      title: 'Fixture series',
      version: 1,
      unit: 'count',
      points,
    };

    try {
      await act(() => root.render(withI18n(<TimeSeriesChartBlockView block={block} />)));
      const svg = host.querySelector('svg') as SVGSVGElement;
      expect(svg).not.toBeNull();
      svg.getBoundingClientRect = () => new dom.window.DOMRect(0, 0, 320, 110);
      const moveTo = (x: number) => act(() => {
        svg.dispatchEvent(new MouseEvent('mousemove', { clientX: x, bubbles: true }));
      });
      const tooltip = () => svg.nextElementSibling?.textContent ?? '';

      await moveTo(320);
      expect(svg.querySelector('circle')?.getAttribute('cx')).toBe('316');
      expect(tooltip()).toContain('40');

      await act(() => root.render(withI18n(<TimeSeriesChartBlockView block={{ ...block, points: points.slice(0, 2) }} />)));
      expect(svg.querySelector('circle')?.getAttribute('cx')).toBe('316');
      expect(tooltip()).toContain('20');
      expect(tooltip()).not.toContain('40');

      await moveTo(0);
      expect(svg.querySelector('circle')?.getAttribute('cx')).toBe('4');
      expect(tooltip()).toContain('10');
    } finally {
      await act(() => root.unmount());
      host.remove();
    }
  });

  test.each(['Asia/Shanghai', 'America/Los_Angeles'])('shows the calendar days of the points in %s', async (zone) => {
    const originalZone = process.env.TZ;
    process.env.TZ = zone;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const block: TimeSeriesChartBlock = {
      type: 'time_series_chart',
      title: 'Fixture series',
      version: 1,
      unit: 'count',
      points: [
        { t: '2026-01-02', v: 3 },
        { t: '2026-01-03', v: 4 },
        { t: '2026-01-04', v: 5 },
        { t: '2026-01-05', v: 6 },
      ],
    };

    try {
      await act(() => root.render(withI18n(<TimeSeriesChartBlockView block={block} />)));
      const svg = host.querySelector('svg') as SVGSVGElement;
      svg.getBoundingClientRect = () => new dom.window.DOMRect(0, 0, 320, 110);
      await act(() => {
        svg.dispatchEvent(new MouseEvent('mousemove', { clientX: 320, bubbles: true }));
      });

      expect(host.textContent).toContain('Jan 2, 2026 – Jan 5, 2026');
      expect(Array.from(svg.querySelectorAll('text'), (label) => label.textContent).slice(-2)).toEqual(['01-05', '01-02']);
      expect(svg.nextElementSibling?.textContent).toContain('01-05');
    } finally {
      await act(() => root.unmount());
      host.remove();
      if (originalZone === undefined) delete process.env.TZ;
      else process.env.TZ = originalZone;
    }
  });
});
