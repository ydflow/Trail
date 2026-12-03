import { resolve } from 'node:path';

/**
 * Serialize read-modify-write transactions for a file across store instances
 * in this process. Different files can be updated independently.
 *
 * Pass the full path from `store.resolve(file)` so stores rooted in different
 * directories keep separate queues. The task owns the entire transaction and
 * must not reacquire this lock for the same file. JsonFileStore separately
 * serializes atomic replacement while the transaction is in progress.
 */
const writeLocks = new Map<string, Promise<unknown>>();

export async function withWriteLock<T>(target: string, task: () => Promise<T>): Promise<T> {
  const path = resolve(target);
  const key = process.platform === 'win32' ? path.toLowerCase() : path;
  const previous = writeLocks.get(key) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(task);
  writeLocks.set(key, current);
  try {
    return await current;
  } finally {
    if (writeLocks.get(key) === current) writeLocks.delete(key);
  }
}
