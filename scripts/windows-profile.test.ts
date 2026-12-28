import { expect, it, spyOn } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { transfer } from './windows-profile.ts';

function put(path: string, value: unknown) {
  fs.mkdirSync(dirname(path), { recursive: true });
  fs.writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
}
const get = (path: string) => JSON.parse(fs.readFileSync(path, 'utf8'));

function fixture() {
  const root = fs.mkdtempSync(join(tmpdir(), 'trail-migration-'));
  const source = join(root, 'old');
  const workspace = join(root, 'vault');
  const preview = join(workspace, 'Trail Preview', 'profile-v2');
  const restored = join(workspace, 'restored-v1');
  const backup = join(workspace, 'snapshot-v1', 'data');
  const sessions = 'store/sessions.json';
  const rule = { id: 'a', enabled: true };
  put(join(source, sessions), { sessions: [{ id: 's', runtimeSessionPath: join(source, 'pi-sessions/s.jsonl'), messageCount: 1 }] });
  put(join(source, 'store/sessions/s/messages.json'), { messages: [{ role: 'user', content: 'local test' }] });
  put(join(source, 'pi-sessions/s.jsonl'), { type: 'session', version: 3, id: 's' });
  put(join(source, 'credentials.json'), { version: 1, credentials: {} });
  put(join(source, 'Local Storage/leveldb/record.ldb'), 'preferences');
  put(join(source, 'manual-portfolios.json'), { portfolios: [{ id: 'manual', holdings: [] }] });
  put(join(source, 'skills-state.json'), { enabled: { a: false, b: true } });
  put(join(source, 'automations.json'), [rule]);
  put(join(source, 'alerts.json'), [rule]);
  put(join(source, 'connections.json'), { connections: [], configs: { massive: { enabled: true } } });
  put(join(source, 'milvus/research.db'), 'never attach this database');
  const upgrade = (version = '0.4.0-beta.3') => transfer({ action: 'upgrade', source, version, workspace });
  const rollback = () => transfer({ action: 'rollback', workspace });
  return { source, workspace, preview, restored, backup, upgrade, rollback, sessions };
}

it('replays both operations without overwriting either generation or regranting access', () => {
  const { source, workspace, preview, backup, restored, upgrade, rollback, sessions } = fixture();
  expect(upgrade().status).toBe('created');
  put(join(preview, 'record.json'), { new: true });
  put(join(preview, 'skills-state.json'), { enabled: { a: true, b: false } });
  expect(upgrade().status).toBe('unchanged');
  expect(rollback().status).toBe('created');
  expect(rollback().status).toBe('unchanged');
  for (const dir of [source, backup]) {
    expect(get(join(dir, sessions)).sessions[0].runtimeSessionPath).toBe(join(source, 'pi-sessions/s.jsonl'));
    expect(get(join(dir, 'automations.json'))[0].enabled).toBe(true);
    expect(fs.existsSync(join(dir, 'credentials.json'))).toBe(true);
  }
  for (const dir of [preview, restored]) {
    expect(get(join(dir, sessions)).sessions[0].runtimeSessionPath).toBe(join(dir, 'pi-sessions/s.jsonl'));
    expect(get(join(dir, 'manual-portfolios.json')).portfolios).toHaveLength(1);
    expect(fs.readFileSync(join(dir, 'Local Storage/leveldb/record.ldb'), 'utf8')).toBe('preferences');
    expect(get(join(dir, 'alerts.json'))[0].enabled).toBe(false);
    expect(get(join(dir, 'automations.json'))[0].enabled).toBe(false);
    expect(get(join(dir, 'connections.json')).configs.massive.enabled).toBe(false);
    expect(fs.existsSync(join(dir, 'credentials.json'))).toBe(false);
    expect(fs.existsSync(join(dir, 'milvus'))).toBe(false);
  }
  expect(get(join(restored, 'skills-state.json')).enabled).toEqual({ a: false, b: false });
  expect(get(join(workspace, 'snapshot-v2/data/record.json')).new).toBe(true);
  expect(fs.existsSync(join(restored, 'record.json'))).toBe(false);
  expect(fs.existsSync(join(restored, 'trail-profile.json'))).toBe(false);
  expect(fs.readFileSync(join(workspace, 'migration.jsonl'), 'utf8')).not.toContain('local test');
});

it('rejects unknown versions and paths that overlap the profile', () => {
  const { source, upgrade, workspace } = fixture();
  expect(() => upgrade('beta-future')).toThrow();
  expect(() => transfer({ action: 'upgrade', source, version: '0.4.0-beta.3', workspace: join(source, 'dir') })).toThrow();
  expect(fs.existsSync(workspace)).toBe(false);
  put(join(source, 'trail-profile.json'), { format: 99 });
  expect(() => upgrade()).toThrow();
});

it('refuses active writers and a second migration writer', () => {
  const { workspace, source, upgrade, preview } = fixture();
  fs.mkdirSync(workspace);
  const db = new Database(join(workspace, 'writer.sqlite'));
  try {
    db.exec('BEGIN IMMEDIATE');
    expect(() => upgrade()).toThrow();
  } finally {
    db.close();
  }
  put(join(source, 'lockfile'), '');
  expect(() => upgrade()).toThrow();
  expect(fs.existsSync(preview)).toBe(false);
});

for (const [file, content] of [
  ['alerts.json', '['],
  ['credentials.json', { version: 99 }],
  ['pi-sessions/s.jsonl', { type: 'session', version: 999 }],
  ['store/sessions.json', { sessions: [{ id: '../../outside', messageCount: 0 }] }],
  ['store/sessions/s/messages.json', { messages: [] }],
  ['store/research/runs.json', { runs: [{ id: 'test', status: 'interrupted' }] }],
  ['store/research/checkpoints/test.json', { payload: '{}', checksum: 'bad' }],
  ['store/research/index.json', { reports: [{ id: 'absent' }] }],
] as const) {
  it('refuses damaged or unsupported ' + file, () => {
    const { source, preview, upgrade } = fixture();
    put(join(source, file), content);
    const before = fs.readFileSync(join(source, file));
    expect(() => upgrade()).toThrow();
    expect(fs.existsSync(preview)).toBe(false);
    expect(fs.readFileSync(join(source, file))).toEqual(before);
  });
}

it('does not publish a partial snapshot after disk exhaustion and retries into a fresh directory', () => {
  const { source, backup, preview, upgrade } = fixture();
  const copy = spyOn(fs, 'copyFileSync').mockImplementationOnce(() => {
    throw Object.assign(new Error('Disk full'), { code: 'ENOSPC' });
  });
  try {
    expect(() => upgrade()).toThrow('Disk full');
  } finally {
    copy.mockRestore();
  }
  expect(fs.existsSync(backup)).toBe(false);
  expect(fs.existsSync(preview)).toBe(false);
  expect(get(join(source, 'alerts.json'))[0].enabled).toBe(true);
  expect(upgrade().status).toBe('created');
});

it('aborts a changing source and never modifies the original from a second transfer', () => {
  const { source, preview, upgrade } = fixture();
  const original = fs.copyFileSync;
  const copy = spyOn(fs, 'copyFileSync').mockImplementationOnce((from, to, mode) => {
    original(from, to, mode);
    put(join(source, 'late.json'), {});
  });
  try {
    expect(() => upgrade()).toThrow('Source changed');
  } finally {
    copy.mockRestore();
  }
  expect(fs.existsSync(preview)).toBe(false);
});

it('stops recovery when the backup is corrupted, keeping new work intact', () => {
  const { preview, restored, backup, upgrade, rollback } = fixture();
  upgrade();
  put(join(preview, 'new.json'), { saved: true });
  put(join(backup, 'alerts.json'), []);
  expect(rollback).toThrow('Snapshot verification');
  expect(fs.existsSync(restored)).toBe(false);
  expect(get(join(preview, 'new.json')).saved).toBe(true);
});

it('does not accept a new profile version or an unrelated destination', () => {
  const { preview, restored, upgrade, rollback } = fixture();
  upgrade();
  put(join(preview, 'trail-profile.json'), { format: 42 });
  expect(rollback).toThrow();
  expect(() => upgrade()).toThrow();
  expect(fs.existsSync(restored)).toBe(false);
  expect(get(join(preview, 'trail-profile.json')).format).toBe(42);
});

it('does not publish either generation with a duplicate session or mismatched report identity', () => {
  const { source, workspace, sessions, preview, backup, upgrade, rollback } = fixture();
  const valid = get(join(source, sessions));
  put(join(source, sessions), { sessions: [...valid.sessions, ...valid.sessions] });
  expect(upgrade).toThrow('Invalid session identity');
  put(join(source, sessions), valid);
  put(join(source, 'store/research/index.json'), { reports: [{ id: 'first' }] });
  const report = 'store/research/reports/first.json';
  put(join(source, report), { id: 'second' });
  expect(upgrade).toThrow('Broken report index');
  expect(fs.existsSync(backup)).toBe(false);
  expect(fs.existsSync(preview)).toBe(false);
  put(join(source, report), { id: 'first' });
  const result = upgrade();
  expect(get(join(preview, report))).toEqual({ id: 'first' });
  expect(upgrade().status).toBe('unchanged');
  put(join(backup, report), { id: 'second' });
  expect(rollback).toThrow('Snapshot verification');
  expect(fs.existsSync(join(workspace, 'snapshot-v2'))).toBe(false);
  const journal = fs.readFileSync(join(workspace, 'migration.jsonl'), 'utf8');
  const entries = journal.trim().split('\n').map(line => JSON.parse(line));
  expect(entries.map(e => e.event)).toEqual([
    'begin', 'failed', 'begin', 'failed', 'begin', 'verified', 'created',
    'begin', 'verified', 'unchanged', 'begin', 'failed',
  ]);
  for (const e of entries.filter(e => e.event === 'verified')) {
    expect(e.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(e.sha256).toBe(result.sha256);
    expect(e.files).toBe(result.files);
    expect(e.bytes).toBeGreaterThan(0);
  }
  expect(journal).not.toMatch(/local test|first|second|messages\.json/);
});
