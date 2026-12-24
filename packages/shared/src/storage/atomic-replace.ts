import { rename } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

// A Windows reader or scanner may briefly hold the destination without delete
// sharing. Keep the write lock and the last good file throughout the retries.
export async function replaceFile(
  temporary: string, destination: string,
  move = rename, platform: NodeJS.Platform = process.platform,
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await move(temporary, destination);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (platform !== 'win32' || attempt === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '')) throw error;
      await delay(20 * 2 ** attempt);
    }
  }
}
