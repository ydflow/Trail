import { describe, expect, it } from 'bun:test';
import { resolve } from 'node:path';
import { withWriteLock } from './write-lock.ts';

describe('withWriteLock', () => {
  it('serializes path aliases while allowing unrelated files to proceed', async () => {
    const target = 'profile/state.json';
    const absolute = resolve(target);
    const alias = process.platform === 'win32' ? absolute.toUpperCase() : absolute;
    const started = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const steps: string[] = [];

    const first = withWriteLock(target, async () => {
      started.resolve();
      await finish.promise;
      steps.push('first');
    });
    await started.promise;

    const second = withWriteLock(alias, async () => {
      steps.push('second');
    });
    try {
      await withWriteLock('other-profile/state.json', async () => {
        steps.push('independent');
      });
    } finally {
      finish.resolve();
    }

    await Promise.all([first, second]);
    expect(steps).toEqual(['independent', 'first', 'second']);
  });

  it('preserves a task error and runs the next queued task', async () => {
    const target = 'profile/state.json';
    const error = new Error('write failed');
    const first = withWriteLock(target, async () => {
      throw error;
    });
    const second = withWriteLock(target, async () => 'saved');

    await expect(first).rejects.toBe(error);
    await expect(second).resolves.toBe('saved');
  });
});
