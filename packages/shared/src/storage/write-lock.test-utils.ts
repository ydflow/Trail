import { JsonFileStore } from './json-file-store.ts';

interface Gate {
  promise: Promise<void>;
  release: () => void;
}

/** Explicit scheduling for storage tests, without timing sleeps. */
export function createGate(): Gate {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

/** Hold a real file snapshot before the repository can modify it. */
export class PausedReadStore extends JsonFileStore {
  readonly captured = createGate();
  readonly resume = createGate();
  private paused = false;

  constructor(rootDir: string, private readonly file: string) {
    super(rootDir);
  }

  override async read<T>(file: string, fallback: T): Promise<T> {
    const pause = file === this.file && !this.paused;
    if (pause) this.paused = true;
    const value = await super.read(file, fallback);
    if (pause) {
      this.captured.release();
      await this.resume.promise;
    }
    return value;
  }
}

/** Observe the read boundary while still using real JSON persistence. */
export class ObservedReadStore extends JsonFileStore {
  readStarts = 0;

  override read<T>(file: string, fallback: T): Promise<T> {
    this.readStarts++;
    return super.read(file, fallback);
  }
}

/** Reject one write so the next transaction must recover the file lock. */
export class RejectOnceStore extends JsonFileStore {
  private rejected = false;

  constructor(rootDir: string, private readonly failure: Error) {
    super(rootDir);
  }

  override async write(file: string, data: unknown): Promise<void> {
    if (!this.rejected) {
      this.rejected = true;
      throw this.failure;
    }
    await super.write(file, data);
  }
}

/** Bound a wait and still let the test release its held transaction. */
export async function within<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Storage transaction did not settle')), 2_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
