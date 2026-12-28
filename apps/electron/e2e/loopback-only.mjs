// Applied before importing Electron main or the local Pi CLI in the model-service test.
import { Socket } from 'node:net';
import { appendFileSync } from 'node:fs';

export function restrictNetwork(origin, deny) {
  const gateway = origin && new URL(origin);
  if (gateway && (gateway.protocol !== 'http:' || gateway.hostname !== '127.0.0.1' || !gateway.port)) {
    throw new Error('Expected a loopback fixture on a dedicated port');
  }
  const connect = Socket.prototype.connect;
  Socket.prototype.connect = function (...args) {
    const [options, host] = Array.isArray(args[0]) ? args[0] : args;
    const target = typeof options === 'object' ? options : { port: options, host };
    if (!gateway || target?.host !== gateway.hostname || String(target?.port) !== gateway.port) return deny();
    return connect.apply(this, args);
  };
  const request = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    if (!gateway || new URL(input.url ?? input).origin !== gateway.origin) return deny();
    return request(input, { ...options, redirect: 'error' });
  };
}

if (process.env.TRAIL_PI_TEST_DENIALS) {
  restrictNetwork(process.env.TRAIL_TEST_MODEL_ORIGIN, () => {
    appendFileSync(process.env.TRAIL_PI_TEST_DENIALS, 'denied\n');
    throw new Error('Pi test request outside the fixture');
  });
}
