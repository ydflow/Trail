import { LongBridgeError } from './errors.ts';

// Bound local launches. Other processes, SDK retries and account-specific quotas remain upstream.
const reads = new Set([
  'quote', 'kline', 'intraday', 'static', 'trades', 'depth', 'capital', 'calc-index', 'market-status', 'market-temp',
]);
const windowMs = 1000;
const maxStarts = 10;
const maxActive = 5;

interface Waiting {
  deadline: number;
  start(now: number): void;
  rejectIfStopped(now: number): boolean;
}

export class QuoteQueue {
  private readonly starts: number[] = [];
  private waiting: Waiting[] = [];
  private active = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly clock: () => number = () => performance.now()) {}

  run(
    command: string, timeout: number, launch: (budget: number) => Promise<string>, signal?: AbortSignal
  ): Promise<string> {
    if (!reads.has(command)) return launch(timeout);
    const now = this.clock();
    const deadline = timeout > 0 ? now + timeout : Infinity;
    return new Promise((resolve, reject) => {
      const onAbort = () => this.pump();
      const detach = () => signal?.removeEventListener('abort', onAbort);
      signal?.addEventListener('abort', onAbort, { once: true });
      this.waiting.push({
        deadline,
        rejectIfStopped: time => {
          if (!signal?.aborted && time < deadline) return false;
          detach();
          reject(signal?.aborted
            ? new LongBridgeError('LongBridge quote request aborted', 'LONGBRIDGE_ABORTED')
            : new LongBridgeError('LongBridge quote queue timed out', 'LONGBRIDGE_TIMEOUT'));
          return true;
        },
        start: async time => {
          detach();
          const budget = timeout > 0 ? Math.ceil(timeout - (time - now)) : timeout;
          try {
            resolve(await launch(budget));
          } catch (error) {
            reject(error);
          } finally {
            this.active--;
            this.pump();
          }
        },
      });
      this.pump(now);
    });
  }

  private pump(now = this.clock()) {
    clearTimeout(this.timer);
    let wake = Infinity;
    this.waiting = this.waiting.filter(job => !job.rejectIfStopped(now));
    while (this.waiting.length && this.active < maxActive) {
      while (this.starts.length && this.starts[0]! + windowMs <= now) this.starts.shift();
      if (this.starts.length >= maxStarts) {
        wake = this.starts[0]! + windowMs;
        break;
      }
      const job = this.waiting.shift()!;
      if (job.rejectIfStopped(now)) continue;
      this.starts.push(now);
      this.active++;
      job.start(now);
      now = this.clock();
    }
    for (const job of this.waiting) wake = Math.min(wake, job.deadline);
    if (Number.isFinite(wake)) this.timer = setTimeout(() => this.pump(), Math.max(1, Math.ceil(wake - now)));
  }
}
