import { expect, it } from 'bun:test';
import { replaceFile } from './atomic-replace.ts';

it('retries the same rename after Windows readers release the file', async () => {
  const errors = ['EPERM', 'EACCES', 'EBUSY'];
  const calls: string[][] = [];
  await replaceFile('next.tmp', 'runs.json', async (from, to) => {
    calls.push([String(from), String(to)]);
    const code = errors.shift();
    if (code) throw Object.assign(new Error(), { code });
  }, 'win32');
  expect(calls).toEqual(Array(4).fill(['next.tmp', 'runs.json']));
});

it('limits the delay for a permanently locked Windows destination', async () => {
  let attempts = 0;
  const denied = Object.assign(new Error('locked'), { code: 'EPERM' });
  await expect(replaceFile('next.tmp', 'runs.json', async () => {
    attempts++;
    throw denied;
  }, 'win32')).rejects.toBe(denied);
  expect(attempts).toBe(6);
});

it('propagates disk errors and non-Windows permission failures immediately', async () => {
  for (const [code, platform] of [['ENOSPC', 'win32'], ['EPERM', 'linux']] as const) {
    let attempts = 0;
    const failure = Object.assign(new Error(), { code });
    await expect(replaceFile('next.tmp', 'runs.json', async () => {
      attempts++;
      throw failure;
    }, platform)).rejects.toBe(failure);
    expect(attempts).toBe(1);
  }
});
