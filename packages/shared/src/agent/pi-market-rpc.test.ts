import { describe, expect, it } from 'bun:test';
import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';
import { PassThrough } from 'node:stream';
import type { ToolCallRecord } from '@finagent/core';
import { PiRpcClient, type PiRpcClientOptions, type PiRuntimeLog } from './pi-rpc-client.ts';

// Drain JSONL writes and promise continuations without sleeping for a network timeout.
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const cancelled = (id: string) => ({ type: 'extension_ui_response', id, cancelled: true });
const quote = { symbol: '600519.SH', lastPrice: 1234 };

class FakePiProcess extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  pid = 1234;
  killed = false;
  received: Record<string, unknown>[] = [];
  logs: PiRuntimeLog[] = [];

  constructor() {
    super();
    createInterface({ input: this.stdin }).on('line', line => {
      const message = JSON.parse(line);
      this.received.push(message);
      if (message.type === 'abort') this.emitEvent({ type: 'response', id: message.id, command: 'abort', success: true });
    });
  }

  kill() {
    this.killed = true;
    this.emit('exit', 0, null);
    return true;
  }

  get replies() { return this.received.filter(message => message.type === 'extension_ui_response'); }
  emitEvent(event: object) { this.stdout.write(JSON.stringify(event) + '\n'); }
  start(toolCallId: string, symbol = quote.symbol) {
    this.emitEvent({ type: 'tool_execution_start', toolCallId, toolName: 'get_quote', args: { symbol } });
  }
  request(id: string, placeholder: string, extra: object = {}) {
    this.emitEvent({ type: 'extension_ui_request', id, method: 'input', title: 'trail:public-market:v1', placeholder, ...extra });
  }
  end(toolCallId: string) { this.emitEvent({ type: 'tool_execution_end', toolCallId, result: 'complete' }); }
  finish() {
    this.emitEvent({ type: 'agent_end', messages: [{ role: 'assistant', content: [{ type: 'text', text: 'done' }] }] });
  }
}

async function withPi(
  publicMarketTool: PiRpcClientOptions['publicMarketTool'],
  run: (pi: FakePiProcess, client: PiRpcClient) => Promise<void>,
) {
  const pi = new FakePiProcess();
  const client = new PiRpcClient({ publicMarketTool, spawnProcess: () => pi as never, onLog: log => pi.logs.push(log) });
  try { await run(pi, client); } finally { await client.dispose(); }
}

describe('Pi public market bridge', () => {
  it('leaves extension UI requests alone when the bridge is disabled', async () => {
    await withPi(undefined, async (pi, client) => {
      const result = client.prompt('quote');
      await flush();
      pi.start('tool');
      pi.request('dialog', 'tool');
      await flush();
      pi.end('tool');
      pi.finish();
      expect((await result).answer).toBe('done');
      expect(pi.replies).toEqual([]);
    });
  });

  it('binds the dialog to the matching live tool and trusts only its original arguments', async () => {
    const calls: ToolCallRecord[] = [];
    await withPi(async call => { calls.push(call); return quote; }, async (pi, client) => {
      const stream = client.promptStreaming('quote');
      const consume = (async () => {
        for await (const item of stream) if (item.kind === 'end') return item.result;
      })();
      await flush();
      pi.start('first', 'AAPL.US');
      pi.start('second');
      pi.request('other-title', 'second', { title: 'unrelated' });
      pi.request('other-method', 'second', { method: 'confirm' });
      pi.request('dialog', 'second', { toolName: 'get_positions', args: { symbol: 'FORGED' } });
      pi.request('duplicate', 'second');
      await flush();
      pi.request('replay', 'second');
      await flush();
      pi.end('first');
      pi.end('second');
      pi.finish();
      expect((await consume)?.answer).toBe('done');
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ id: 'second', toolName: 'get_quote', args: { symbol: quote.symbol } });
      expect(pi.replies.filter(reply => 'value' in reply)).toEqual([
        { type: 'extension_ui_response', id: 'dialog', value: JSON.stringify(quote) },
      ]);
      expect(pi.replies).toContainEqual(cancelled('duplicate'));
      expect(pi.replies).toContainEqual(cancelled('replay'));
    });
  });

  it('rejects unknown, completed and previous-prompt tools', async () => {
    const calls: string[] = [];
    await withPi(async call => { calls.push(call.id); return quote; }, async (pi, client) => {
      const initial = client.prompt('initial');
      await flush();
      pi.start('previous');
      pi.finish();
      await initial;
      const current = client.prompt('current');
      await flush();
      pi.start('active');
      pi.start('closed');
      pi.end('closed');
      pi.request('unknown', 'missing');
      pi.request('ended', 'closed');
      pi.request('stale', 'previous');
      await flush();
      pi.end('active');
      pi.finish();
      await current;
      expect(calls).toEqual([]);
      expect(pi.replies).toEqual(['unknown', 'ended', 'stale'].map(cancelled));
    });
  });

  it('cancels a failed lookup once and never forwards or traces its exception', async () => {
    let count = 0;
    await withPi(async () => { count++; throw new Error('synthetic-private-error'); }, async (pi, client) => {
      const result = client.prompt('quote');
      await flush();
      pi.start('tool');
      pi.request('dialog', 'tool');
      await flush();
      pi.request('repeat', 'tool');
      await flush();
      pi.end('tool');
      pi.finish();
      const response = await result;
      expect(count).toBe(1);
      expect(pi.replies).toEqual([cancelled('dialog'), cancelled('repeat')]);
      expect(JSON.stringify([response, pi.received, pi.logs])).not.toContain('synthetic-private-error');
    });
  });

  for (const stop of ['abort', 'agent_end', 'tool_execution_end']) {
    it('aborts the lookup and drops its late value on ' + stop, async () => {
      const signals: AbortSignal[] = [];
      let release!: () => void;
      const blocked = new Promise<void>(resolve => { release = resolve; });
      await withPi(async (_, signal) => {
        signals.push(signal);
        await blocked;
        return quote;
      }, async (pi, client) => {
        const result = client.prompt('quote');
        await flush();
        pi.start('tool');
        pi.request('dialog', 'tool');
        await flush();
        const initiallyLive = signals.length === 1 && !signals[0].aborted;
        if (stop === 'abort') await client.abortCurrentPrompt();
        else if (stop === 'agent_end') pi.finish();
        else pi.end('tool');
        await flush();
        const aborted = signals[0]?.aborted;
        release();
        await flush();
        if (stop === 'tool_execution_end') pi.finish();
        await result;
        expect(initiallyLive).toBe(true);
        expect(aborted).toBe(true);
        expect(pi.replies.some(reply => 'value' in reply)).toBe(false);
      });
    });
  }
});
