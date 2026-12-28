import { afterAll, afterEach, beforeAll, beforeEach, expect, it, jest } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'jotai';
import type { HoldingLine, HoldingValuation } from '@finagent/core';
import { fallbackClient, FinagentClientProvider } from '../../client';
import { installHappyDom } from '../../test/setupHappyDom';
import { TestI18n } from '../../test/testI18n';
import { HoldingStress } from './HoldingStress';

const names: Record<string, string> = { '600519.SH': '贵州茅台', '300750.SZ': '宁德时代' };

function line(symbol: string, weight: number, shock: number, impact: number, name?: string): HoldingLine {
  return { symbol, currency: 'CNY', weight, shock, impact, name: name ?? names[symbol] };
}

function valuation(rows: HoldingLine[], impact: number): HoldingValuation {
  return { at: '2026-01-01T00:00:00Z', source: 'manual', rows, impact, delta: impact * 10000 };
}

let restoreDom: () => void;
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => restoreDom());
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(props: {
  stocks: HoldingLine[];
  active: HoldingLine;
  current: HoldingValuation;
  choose?: (symbol: string) => void;
  send?: (command: { action: string; symbol?: string; value?: number }) => void;
  names?: Record<string, string>;
}) {
  const choose = props.choose ?? jest.fn();
  const send = props.send ?? jest.fn();
  const known = props.names ?? names;
  await act(async () => {
    root.render(<Provider><TestI18n><FinagentClientProvider client={fallbackClient}>
      <HoldingStress aside={null} current={props.current} stocks={props.stocks}
        name={r => known[r.symbol] || r.name || r.symbol} active={props.active} choose={choose} send={send} />
    </FinagentClientProvider></TestI18n></Provider>);
  });
  const formulas = () => Array.from(container.querySelectorAll<HTMLButtonElement>('.mh-formula'))
    .map(button => button.textContent ?? '');
  return { choose, send, formulas };
}

it('names the only contributor when a single stock has a non-zero shock', async () => {
  const stocks = [line('600519.SH', 60, -10, -6), line('300750.SZ', 40, 0, 0)];
  const { formulas } = await render({ stocks, active: stocks[0], current: valuation(stocks, -6) });
  expect(formulas()).toEqual(['贵州茅台 · 60% × (-10%) ≈ -6.00%']);
  const switched = await render({ stocks, active: stocks[1], current: valuation(stocks, -6) });
  expect(switched.formulas()).toEqual(['贵州茅台 · 60% × (-10%) ≈ -6.00%']);
  expect(container.querySelector('[data-testid="holding-impact"]')?.textContent).toBe('-6.00%');
});

it('keeps every assumption while the selection changes', async () => {
  const stocks = [line('600519.SH', 60, -10, -6), line('300750.SZ', 40, -10, -4)];
  const first = await render({ stocks, active: stocks[0], current: valuation(stocks, -10) });
  const before = first.formulas();
  expect(before).toEqual([
    '贵州茅台 · 60% × (-10%) ≈ -6.00%',
    '宁德时代 · 40% × (-10%) ≈ -4.00%',
  ]);
  expect(container.querySelector('[data-testid="holding-impact"]')?.textContent).toBe('-10.00%');
  const second = await render({ stocks, active: stocks[1], current: valuation(stocks, -10) });
  expect(second.formulas()).toEqual(before);
});

it('falls back to the symbol when the name is hidden', async () => {
  const stocks = [line('600519.SH', 60, -10, -6, ''), line('300750.SZ', 40, 0, 0, '')];
  stocks.forEach(row => { delete row.name; });
  const { formulas } = await render({ stocks, active: stocks[0], current: valuation(stocks, -6), names: {} });
  expect(formulas()).toEqual(['600519.SH · 60% × (-10%) ≈ -6.00%']);
});

it('clears the formulas after reset and asks the desk to reset the shocks', async () => {
  const stocks = [line('600519.SH', 60, -10, -6)];
  const send = jest.fn();
  const { formulas } = await render({ stocks, active: stocks[0], current: valuation(stocks, -6), send });
  expect(formulas()).toHaveLength(1);
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[data-testid="holding-reset"]')!.click();
  });
  expect(send).toHaveBeenCalledWith({ action: 'reset' });
  const reset = [line('600519.SH', 60, 0, 0)];
  const cleared = await render({ stocks: reset, active: reset[0], current: valuation(reset, 0), send });
  expect(cleared.formulas()).toEqual([]);
});

it('sends a shock for the selected stock and focuses a formula row on click', async () => {
  const stocks = [line('600519.SH', 60, -10, -6), line('300750.SZ', 40, 0, 0)];
  const send = jest.fn();
  const choose = jest.fn();
  await render({ stocks, active: stocks[1], current: valuation(stocks, -6), send, choose });
  await act(async () => {
    container.querySelector<HTMLButtonElement>('[data-testid="holding-down"]')!.click();
    container.querySelector<HTMLButtonElement>('.mh-formula')!.click();
  });
  expect(send).toHaveBeenCalledWith({ action: 'shock', symbol: '300750.SZ', value: -10 });
  expect(choose).toHaveBeenCalledWith('600519.SH');
});
