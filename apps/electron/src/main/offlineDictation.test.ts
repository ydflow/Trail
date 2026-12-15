import { expect, it } from 'bun:test';
import { authorizeDictation, type DictationGate } from './offlineDictation.ts';

// Exercise permission decisions only. A test must never attach an audio device.
function gate(): DictationGate {
  return {
    access: () => true,
    supports: async () => true,
    confirm: async () => ({ response: 0 }),
  };
}

it('rejects unknown values and denied OS access before a PowerShell probe or a native prompt', async () => {
  const signal = new AbortController().signal;
  const host = gate();
  host.supports = async () => { throw new Error('Unexpected preflight'); };
  host.confirm = async () => { throw new Error('Unexpected consent request'); };
  for (const input of [null, {}, 'en', 'zh-CN; echo bad', ['zh-CN']]) {
    expect(await authorizeDictation(input, host, signal)).toBe('unavailable');
  }
  host.access = () => false;
  expect(await authorizeDictation('zh-CN', host, signal)).toBe('denied');
});

it('requires the system recognizer and a new affirmative native choice for each utterance', async () => {
  const signal = new AbortController().signal;
  const host = gate();
  let prompts = 0;
  host.confirm = async options => {
    ++prompts;
    expect(options.defaultId).toBe(0);
    expect(options.cancelId).toBe(0);
    expect(options.signal).toBe(signal);
    expect(options.buttons?.[0]).toBe('取消');
    return { response: prompts === 1 ? 1 : 0 };
  };
  expect(await authorizeDictation('zh-CN', host, signal)).toBe('zh-CN');
  expect(await authorizeDictation('zh-CN', host, signal)).toBe('denied');
  host.supports = async () => false;
  expect(await authorizeDictation('zh-CN', host, signal)).toBe('unavailable');
  expect(prompts).toBe(2);
});

it('refuses late confirmation after permission was revoked or the page was closed', async () => {
  const controller = new AbortController();
  const host = gate();
  host.confirm = async options => {
    expect(options.buttons?.[0]).toBe('Cancel');
    host.access = () => false;
    return { response: 1 };
  };
  expect(await authorizeDictation('en-US', host, controller.signal)).toBe('denied');
  host.access = () => true;
  host.supports = async () => { controller.abort(); return true; };
  host.confirm = async () => { throw new Error('Unexpected consent request'); };
  expect(await authorizeDictation('en-US', host, controller.signal)).toBe('denied');
});
