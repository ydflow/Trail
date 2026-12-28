import { execa } from 'execa';
import { LongBridgeError, isLongBridgeError } from './errors.ts';
import { QuoteQueue } from './quote-queue.ts';

const quotes = new QuoteQueue();

export interface ExecutorOptions {
  timeout?: number;
  /** Cancels a pending market read before the CLI launches. */
  signal?: AbortSignal;
}

export async function executeLongBridge(
  args: string[],
  options: ExecutorOptions = {}
): Promise<string> {
  if (!Array.isArray(args) || args.some(arg => typeof arg !== 'string')) {
    throw new LongBridgeError('LongBridge requires an array of string arguments', 'INVALID_ARGUMENT');
  }
  const { timeout = 30000 } = options;

  const request = args.slice();
  try {
    return await quotes.run(request[0] ?? '', timeout, async budget => {
      const { stdout } = await execa('longbridge', request, { shell: false, timeout: budget });
      return stdout;
    }, options.signal);
  } catch (error) {
    throw normalizeLongBridgeError(error);
  }
}

interface ExecaLikeError extends Error {
  code?: string;
  syscall?: string;
  path?: string;
  exitCode?: number;
  timedOut?: boolean;
  stderr?: string;
  stdout?: string;
}

export function normalizeLongBridgeError(error: unknown): LongBridgeError {
  if (isLongBridgeError(error)) {
    return error;
  }

  if (error instanceof Error) {
    const execaError = error as ExecaLikeError;
    const details = `${error.message}\n${execaError.stderr ?? ''}\n${execaError.stdout ?? ''}`.toLowerCase();

    // On Windows a missing executable can reach cmd.exe. The program token survives
    // even when the localized error uses a different encoding from the parent.
    const windowsMissing = process.platform === 'win32' && execaError.exitCode === 1 &&
      /^'"?longbridge(?:\.exe)?"?'[ \t]/i.test(execaError.stderr?.trimStart() ?? '');
    if (
      windowsMissing ||
      (execaError.code === 'ENOENT' && /^spawn\b/i.test(execaError.syscall ?? '') &&
        /^(?:.*[\\/])?longbridge(?:\.exe)?$/i.test(execaError.path ?? '')) ||
      /\bspawn\s+longbridge(?:\.exe)?\s+enoent\b/.test(details) ||
      /\b(?:command failed with enoent|command not found):[ \t]*longbridge(?:\.exe)?(?:[ \t]|$)/m.test(details) ||
      /(?:^|:\s+)longbridge(?:\.exe)?:[ \t]*command not found\s*$/m.test(details)
    ) {
      return new LongBridgeError(
        'LongBridge CLI is not on PATH. Install the CLI or check PATH. If your host has an authorized Longbridge MCP connection, you can use it instead.',
        'LONGBRIDGE_NOT_INSTALLED'
      );
    }
    if (execaError.timedOut || details.includes('timed out') || details.includes('timeout')) {
      return new LongBridgeError('LongBridge command timed out', 'LONGBRIDGE_TIMEOUT');
    }
    if (details.includes('403308') || details.includes('scope is not in authorized scopes')) {
      return new LongBridgeError('Longbridge authorization does not include the required account-data scope.', 'LONGBRIDGE_PERMISSION_DENIED');
    }
    if (
      details.includes('429002') ||
      details.includes('rate limited') ||
      details.includes('request is limited') ||
      details.includes('slow down request frequency')
    ) {
      return new LongBridgeError(
        'LongBridge API rate limit reached. Wait a moment and retry.',
        'LONGBRIDGE_RATE_LIMITED'
      );
    }
    if (
      details.includes('not authenticated') ||
      /\bnot logged in\b/.test(details) ||
      details.includes('authentication failed') ||
      details.includes('auth required') ||
      details.includes('unauthorized') ||
      details.includes('oauth failed') ||
      details.includes('please login') ||
      details.includes('please log in')
    ) {
      return new LongBridgeError('LongBridge authentication is required. Run longbridge auth login.', 'LONGBRIDGE_NOT_AUTHED');
    }

    // Execa messages can contain the command, stdout and stderr, including account details.
    const exit = execaError.exitCode;
    const suffix = Number.isSafeInteger(exit) ? ' (exit ' + exit + ')' : '';
    return new LongBridgeError('LongBridge CLI failed' + suffix, 'LONGBRIDGE_UNKNOWN');
  }

  return new LongBridgeError('Unknown LongBridge failure', 'LONGBRIDGE_UNKNOWN');
}
