// Offline only. Caller supplies a fresh, account-bound snapshot identifier and actual turn numbers.
type Id = string | number;
type Quote = { symbol: string; price?: number; direction?: 'rise' | 'fall' };
type List = { id: Id; name: string; members: string[] };
export type Snapshot = {
  revision: string; groups: List[]; community: List[];
  alerts: (Required<Quote> & { id: Id })[];
};
export type Intent =
  | ({ tool: 'alert'; action: 'add' } & Quote)
  | ({ tool: 'alert'; action: 'enable' | 'disable' | 'delete'; id?: Id } & Quote)
  | { tool: 'watchlist' | 'sharelist'; action: 'create'; name: string }
  | { tool: 'watchlist' | 'sharelist'; action: 'delete'; target: Id }
  | { tool: 'watchlist'; action: 'rename'; target: Id; name: string }
  | { tool: 'watchlist' | 'sharelist'; action: 'add' | 'remove'; target: Id; symbols: string[] }
  | { tool: 'sharelist'; action: 'sort'; target: Id; symbols: string[] };

function checked(value: unknown, field: string): asserts value {
  if (!value) throw new RangeError('Check ' + field);
}
function name(s: string) {
  checked(typeof s === 'string' && s.trim() === s && s && !/^-|[\p{Cc}\p{Cf}]/u.test(s), 'name');
  return s;
}
function id(n: Id) {
  checked(typeof n === 'number' ? Number.isSafeInteger(n) && n > 0 : typeof n === 'string' && /^[1-9]\d*$/.test(n), 'id');
  return String(n);
}
function ticker(s: string) {
  checked(typeof s === 'string' && /^[A-Z0-9][A-Z0-9.-]*\.[A-Z]{2,4}$/.test(s), 'symbol');
  return s;
}
function unique<T>(rows: T[], lookup: string): T {
  checked(rows.length === 1, lookup);
  return rows[0]!;
}

function describe(req: Intent, snapshot: Snapshot) {
  const { tool, action } = req;
  if (tool === 'alert') {
    const symbol = ticker(req.symbol);
    const alert = action === 'add' ? req : unique(snapshot.alerts.filter(row =>
      row.symbol === symbol && (req.id === undefined || id(row.id) === id(req.id)) &&
      (req.price === undefined || req.price === row.price) &&
      (req.direction === undefined || req.direction === row.direction)), 'alert list and id');
    const { price, direction } = alert;
    checked(price !== undefined && Number.isFinite(price) && price > 0, 'price');
    checked(direction === 'rise' || direction === 'fall', 'direction');
    if ('id' in alert) {
      checked(['delete', 'enable', 'disable'].includes(action), 'alert action');
      return { target: { symbol, price, direction, id: id(alert.id) }, args: [tool, action, id(alert.id)] };
    }
    checked(action === 'add', 'alert action');
    return { target: { symbol, price, direction }, args: [tool, action, symbol, '--price', String(price), '--direction', direction] };
  }

  checked(tool === 'watchlist' || tool === 'sharelist', 'tool');
  const group = tool === 'watchlist';
  if (action === 'create') return { target: { name: name(req.name) },
    args: [tool, action, ...(group ? [] : ['--name']), req.name] };
  const row = unique((group ? snapshot.groups : snapshot.community).filter(list =>
    typeof req.target === 'string' && !/^\d+$/.test(req.target) ?
      list.name === name(req.target) : id(list.id) === id(req.target)), 'list name or id');
  const target = { name: name(row.name), id: id(row.id) };
  if (action === 'delete') return { target: { ...target, members: Object.freeze(row.members.map(ticker)) },
    args: [tool, action, target.id] };
  if (action === 'rename') {
    checked(group, 'rename');
    return { target: { ...target, newName: name(req.name) }, args: [tool, 'update', target.id, '--name', req.name] };
  }
  const symbols = Object.freeze(req.symbols.map(ticker));
  checked(symbols.length && new Set(symbols).size === symbols.length, 'symbols');
  checked(action === 'add' || action === 'remove' || (!group && action === 'sort' && symbols.length === row.members.length), 'action');
  checked(symbols.every(s => row.members.includes(s) === (action !== 'add')), 'membership');
  return { target: { ...target, symbols }, args: group ?
    [tool, 'update', target.id, ...symbols.flatMap(s => ['--' + action, s])] : [tool, action, target.id, ...symbols] };
}

export function preview(req: Intent, snapshot: Snapshot, turn: number) {
  const { revision } = snapshot;
  checked(revision && Number.isSafeInteger(turn) && turn >= 0, 'snapshot and turn');
  const { target, args } = describe(req, snapshot);
  let pending = true;
  return Object.freeze({
    tool: req.tool, action: req.action, target: Object.freeze(target),
    scope: req.tool === 'watchlist' ? 'trade' : req.tool === 'alert' ? 'basic' : 'login',
    // Single-use, including cancellation or a later failed write. No shell, credentials, execution or retry.
    confirm(reply: string, userTurn: number, currentRevision: string) {
      if (!pending) return;
      pending = false;
      if (!Number.isSafeInteger(userTurn) || userTurn <= turn || revision !== currentRevision ||
          typeof reply !== 'string' || !/^(确认|確認|是的|yes|confirm)$/iu.test(reply.trim())) return;
      return Object.freeze([...args, '--format', 'json']);
    },
  });
}
