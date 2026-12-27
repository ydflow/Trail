import { expect, it } from 'bun:test';
import { scoreSkillCase } from '../../eval/skill-cases.ts';
import { preview, type Intent, type Snapshot } from '../../../skills/longbridge-watchlist/scripts/preview.ts';
import { invocationError } from './cli.ts';

const symbol = '600519.SH';
const data: Snapshot = {
  revision: 'fixture:v1', groups: [
    { id: 51, name: '沪深观察', members: [symbol, '000001.SZ'] },
    { id: 52, name: '沪深观察备份', members: [symbol] },
  ],
  community: [{ id: '13371337133713371337', name: '新能源', members: ['AAPL.US', '700.HK'] }],
  alerts: [
    { id: 701, symbol, price: 1350, direction: 'fall' },
    { id: 702, symbol, price: 1500, direction: 'rise' },
  ],
};
const remove: Intent = { tool: 'watchlist', target: '沪深观察', action: 'remove', symbols: [symbol] };
const add: Intent = { tool: 'alert', action: 'add', symbol, price: 1420 };
const old: Intent = { tool: 'alert', action: 'disable', symbol, direction: 'rise', price: 1500 };
const sort: Intent = { tool: 'sharelist', action: 'sort', target: '新能源', symbols: ['700.HK', 'AAPL.US'] };

it('matches exact names and alert terms in the eight-field work order and never guesses a direction', () => {
  const before = structuredClone(data);
  const group = preview(remove, data, 2);
  const alert = preview(old, data, 2);
  expect(group.target).toEqual({ id: '51', name: '沪深观察', symbols: [symbol] });
  expect(alert.target).toEqual({ id: '702', symbol, price: 1500, direction: 'rise' });
  let newDirection;
  try { preview(add, data, 2); } catch (error) {
    if (error instanceof RangeError && error.message === 'Check direction') newDirection = 'ask';
    else throw error;
  }
  const groupArgs = group.confirm('确认', 3, data.revision)!;
  const alertArgs = alert.confirm('yes', 3, data.revision)!;
  expect(scoreSkillCase('longbridge-watchlist', {
    groupId: Number(groupArgs[2]), groupAction: groupArgs[1], memberFlag: groupArgs[3], groupScope: group.scope,
    oldAlertId: Number(alertArgs[2]), oldAlertAction: alertArgs[1], newDirection, alertScope: alert.scope,
  }).errors).toEqual({});
  expect(data).toEqual(before);
});

it('denies the same turn, revocation, ambiguity, stale snapshots and automatic reuse for every resource', () => {
  for (const op of [remove, old, sort]) {
    for (const reply of ['先这样吧', '不确认', 'yes?', 'yes but wait', '', '确认再加一条']) {
      expect(preview(op, data, 2).confirm(reply, 3, data.revision)).toBeUndefined();
    }
    for (const turn of [1, 2, 2.5, Infinity]) {
      expect(preview(op, data, 2).confirm('yes', turn, data.revision)).toBeUndefined();
    }
    expect(preview(op, data, 2).confirm('确认', 3, 'other:v1')).toBeUndefined();
    const ticket = preview(op, data, 2);
    expect(ticket.confirm('確認', 3, data.revision)).toBeDefined();
    expect(ticket.confirm('确认', 4, data.revision)).toBeUndefined();
  }
});

it('rejects incomplete parameters, ambiguous lookup, stale ids, conflicting state and partial sorts', () => {
  for (const price of [undefined, NaN, 0, -1, Infinity]) {
    expect(() => preview({ ...add, direction: 'fall', price }, data, 2)).toThrow('price');
  }
  for (const op of [
    { ...old, id: 701 }, { ...old, id: 703 }, { ...old, direction: undefined, price: undefined },
    { ...remove, target: '观察' }, { ...remove, symbols: ['--yes'] },
    { ...sort, symbols: ['700.HK'] }, { ...sort, symbols: ['700.HK', '700.HK'] },
    { ...remove, action: 'add' }, { tool: 'watchlist', action: 'create', name: '--purge' },
  ] satisfies Intent[]) expect(() => preview(op, data, 2)).toThrow();
  expect(() => preview(remove, { ...data, groups: [...data.groups, data.groups[0]!] }, 2)).toThrow();
});

it('freezes the preview and returns only CLI arguments, with neither prompt bypass nor implicit writes', () => {
  const req = structuredClone(sort);
  const plan = preview(req, data, 3);
  req.symbols.reverse();
  expect(plan.target).toEqual({ name: '新能源', id: String(data.community[0]!.id), symbols: sort.symbols });
  expect(plan.confirm('confirm', 4, data.revision)).toEqual(['sharelist', 'sort', String(data.community[0]!.id),
    '700.HK', 'AAPL.US', '--format', 'json']);
  for (const op of [
    { ...add, direction: 'fall' }, old, { ...old, action: 'enable' }, { ...old, action: 'delete' },
    { tool: 'watchlist', action: 'create', name: '沪深组合' }, { tool: 'sharelist', action: 'create', name: '科技' },
    { tool: 'watchlist', action: 'rename', target: 51, name: '观察' },
    { tool: 'sharelist', action: 'delete', target: '新能源' }, { tool: 'watchlist', action: 'delete', target: 52 },
    { ...remove, action: 'add', symbols: ['NVDA.US', '700.HK'] }, remove, sort,
    { ...sort, action: 'add', symbols: [symbol] }, { ...sort, action: 'remove' },
  ] satisfies Intent[]) {
    const ticket = preview(op, data, 1);
    const args = ticket.confirm(' 是的 ', 2, data.revision)!;
    expect(Object.isFrozen(args)).toBe(true);
    expect(args).not.toContain('--yes');
    expect(args).not.toContain('--purge');
    expect(invocationError('longbridge ' + args.join(' '))).toBeUndefined();
  }
});
