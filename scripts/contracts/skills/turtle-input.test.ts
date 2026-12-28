import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AccountAssets, Holding } from '@finagent/core';
import { parseAssetsResponse, parsePositionsResponse } from '../../../packages/longbridge-tools/src/parser.ts';
import { createFullRegistry } from '../../../packages/shared/src/capabilities/index.ts';
import type { CapabilityFetchers } from '../../../packages/shared/src/capabilities/fetchers.ts';
import { listing, scanList, turtleInput } from './turtle-input.ts';
import { exampleCommands, invocationError, root } from './cli.ts';

const request = { target: 'NVDA', asked: false, sizing: true, held: true };
function source(length = 60) {
  const calls: string[] = [];
  const registry = createFullRegistry({
    getAssets: async () => {
      calls.push('assets');
      return parseAssetsResponse('[{"currency":"USD","net_assets":"500000"},{"currency":"SGD","net_assets":"2000"}]');
    },
    getAccountPositions: async () => {
      calls.push('positions');
      return parsePositionsResponse('[{"symbol":"NVDA.US","quantity":"536","currency":"USD","cost_price":"100"}]');
    },
    getKline: async (q) => {
      calls.push([q.symbol, q.period, q.limit].join(' '));
      return Array.from({ length }, (_, i) => ({ symbol: q.symbol, timestamp: 1_700_000_000 + i * 86400,
        open: 100, high: 101, low: 99, close: 100, volume: 5000 }));
    },
  } as CapabilityFetchers);
  const grant = {
    async assets() { return (await registry.get('portfolio.assets')!.execute({}, {})).data as AccountAssets[]; },
    async positions() { return (await registry.get('portfolio.positions')!.execute({}, {})).data as Holding[]; },
  };
  return { calls, registry, grant };
}

it('resolves explicit listings before company nicknames and asks once before assuming Hong Kong', async () => {
  for (const [input, symbol] of [['茅台', '600519.SH'], ['600519', '600519.SH'], ['nvda', 'NVDA.US'],
    ['D05.sg', 'D05.SG'], ['茅台 1234.HK', '1234.HK']] as const) {
    expect(listing(input)).toEqual({ symbol, confirm: false });
  }
  expect(listing('茅台 港股')).toEqual({ confirm: true });
  expect(listing('茅台 ADR')).toEqual({ confirm: true });
  const { calls, registry, grant } = source();
  for (const asked of [false, true]) {
    expect(await turtleInput({ ...request, target: '700', asked }, registry, grant))
      .toEqual({ symbol: '700.HK', ask: asked ? [] : ['listing'] });
  }
  expect(calls).toEqual([]);
  expect(scanList([])).toEqual({ offerIndex: true, symbols: [] });
  expect(scanList(['NVDA.US', 'NVDA.US']).symbols).toEqual(['NVDA.US']);
  expect(scanList(['NVDA.US'], ['700.HK']).symbols).toEqual(['700.HK']);
});

it('never reads an account without a per-operation grant or when the public history is incomplete', async () => {
  const { registry, calls, grant } = source();
  expect(await turtleInput(request, registry)).toMatchObject({ ask: ['equity+cost'], equity: undefined });
  expect(calls).toEqual(['NVDA.US 1d 60']);
  expect(await turtleInput(request, registry, { assets: grant.assets })).toMatchObject({ equity: 500000, ask: ['cost'] });
  expect(calls).toEqual(['NVDA.US 1d 60', 'NVDA.US 1d 60', 'assets']);
  await turtleInput({ ...request, equity: 1000, latest: 101 }, registry, grant);
  expect(calls.slice(3)).toEqual(['NVDA.US 1d 60']);
  const short = source(59);
  await turtleInput(request, short.registry, short.grant);
  expect(short.calls).toEqual(['NVDA.US 1d 60']);
});

it('uses matching account currency and positions and degrades once on denied scope without echoing errors', async () => {
  const { registry, calls, grant } = source();
  expect(await turtleInput(request, registry, grant)).toMatchObject({
    equity: 500000, currency: 'USD', shares: 536, averageCost: 100, ask: [],
  });
  expect(calls).toEqual(['NVDA.US 1d 60', 'assets', 'positions']);
  const denied = async () => { throw new Error('private-detail'); };
  for (const asked of [false, true]) {
    const input = await turtleInput({ ...request, asked }, registry, { positions: denied, assets: denied });
    expect(input).toMatchObject({ ask: asked ? [] : ['equity+cost'], equity: undefined, averageCost: undefined });
    expect(JSON.stringify(input)).not.toContain('private-detail');
  }
  expect(await turtleInput({ ...request, target: '700.HK' }, registry, grant)).toMatchObject({ ask: ['equity+cost'] });
});

it('limits shipped samples to JSON read commands and keeps stderr away from the parser', () => {
  const source = readFileSync(join(root, 'longbridge-technical/references/turtle-signal.md'), 'utf8');
  expect(source).not.toContain('2>&1');
  const commands = exampleCommands(source);
  expect(commands).toContain('longbridge kline <SYMBOL> --period day --count 60 --format json');
  for (const cmd of commands) {
    expect(invocationError(cmd), cmd).toBeUndefined();
    expect(cmd).toEndWith('--format json');
    expect(cmd).toMatch(/^longbridge (?:kline|assets|positions|order --history) /);
  }
});
