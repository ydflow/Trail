import { expect, it } from 'bun:test';
import { join } from 'node:path';

it('restricts model probes to one loopback port and leaves offline runs fully blocked', () => {
  // Install fakes before wrapping the transports so a broken guard cannot reach the network.
  const check = Bun.spawnSync(['node', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { Socket } from 'node:net';
    import { restrictNetwork } from './loopback-only.mjs';
    let requests = 0;
    const deny = () => { throw new Error('denied'); };
    Socket.prototype.connect = () => requests++;
    globalThis.fetch = async () => requests++;
    assert.throws(() => restrictNetwork('http://example.invalid:1888', deny));
    const base = 'http://127.0.0.1:1888';
    restrictNetwork(base, deny);
    const socket = new Socket();
    await fetch(base + '/v1/models');
    socket.connect({ host: '127.0.0.1', port: 1888 });
    for (const host of ['http://example.invalid:1888', 'http://127.0.0.1:1889', 'https://127.0.0.1:1888']) {
      await assert.rejects(fetch(host), /denied/);
    }
    assert.throws(() => socket.connect(1888, 'example.invalid'), /denied/);
    assert.throws(() => socket.connect({ host: '127.0.0.1', port: 1889 }), /denied/);
    restrictNetwork(undefined, deny);
    await assert.rejects(fetch(base), /denied/);
    assert.throws(() => socket.connect(1888, '127.0.0.1'), /denied/);
    assert.equal(requests, 2);
  `], { cwd: join(import.meta.dir, '../../apps/electron/e2e') });
  expect(check.exitCode, check.stderr.toString()).toBe(0);
});
