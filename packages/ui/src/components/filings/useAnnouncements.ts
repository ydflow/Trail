import { useCallback, useEffect, useRef, useState } from 'react';
import { isMainlandStockSymbol, type AnnouncementCommand, type AnnouncementStatus } from '@finagent/core';
import { useFinagentClient } from '../../client';

type Command = AnnouncementCommand['action'];

// Only local status is polled. The main process enforces the consent, network
// schedule, checkpoint and rate limit, even when both workspaces are closed.
export function useAnnouncements(symbol: string) {
  const { announcements } = useFinagentClient();
  const [status, setStatus] = useState<AnnouncementStatus>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState<Command>();
  const write = useRef(0);
  const read = useRef(0);

  const send = useCallback(async (input: AnnouncementCommand) => {
    if (!announcements || !isMainlandStockSymbol(symbol) || input.symbol !== symbol) return;
    const local = input.action === 'status';
    const operation = local ? write.current : ++write.current;
    const lookup = ++read.current;
    if (!local) setPending(input.action);
    setError(undefined);
    const stale = () => operation !== write.current || (local && lookup !== read.current);
    try {
      const result = await announcements.command(input);
      if (stale()) return;
      if (!result.ok) setError(result.error.code);
      else if (result.data.symbol !== symbol) setError('INVALID_INPUT');
      else setStatus(result.data);
    } catch {
      if (!stale()) setError('UNKNOWN');
    } finally {
      // Revocation can overtake a long download. Never allow its eventual
      // completion, or a local read begun mid-download, to undo the stop.
      if (!local && !stale()) {
        read.current++;
        setPending(undefined);
      }
    }
  }, [announcements, symbol]);

  const reload = useCallback(() => send({ action: 'status', symbol }), [send, symbol]);
  useEffect(() => {
    void reload();
    return () => { write.current++; };
  }, [reload]);

  const delay = pending === 'revoke' ? 0 : pending || status?.state === 'syncing' ? 1200 : status?.enabled ? 30000 : 0;
  useEffect(() => {
    if (!delay) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      timer = setTimeout(async () => {
        await reload();
        if (!disposed) poll();
      }, delay);
    };
    poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [delay, reload]);
  return { supported: !!announcements, status, pending, error, reload, send };
}
