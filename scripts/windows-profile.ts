// Offline, copy-only bridge from the Windows beta.3 profile. Never run in the renderer.
import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { decodeCheckpoint, SETTLED_RESEARCH_STATUSES } from '../packages/shared/src/research/checkpoint.ts';

const legacy = '0.4.0-beta.3';
const marker = 'trail-profile.json';
const exists = fs.existsSync;
const validId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]+$/.test(id);
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const check = (ok: unknown, reason: string) => { if (!ok) throw new Error(reason); };
const write = (path: string, data: unknown) =>
  fs.writeFileSync(path, JSON.stringify(data) + '\n', { flag: 'wx', mode: 0o600, flush: true });

function localPath(input: string) {
  const path = resolve(input);
  check(!/^[\\/]{2}/.test(path), 'Use a local directory');
  for (let p = path; dirname(p) !== p; p = dirname(p)) {
    if (exists(p)) check(fs.lstatSync(p).isDirectory(), 'Expected a directory without links');
  }
  return path;
}

function inside(parent: string, child: string) {
  const rel = relative(parent, child);
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
}

type Inventory = ReturnType<typeof inventory>;
function inventory(dir: string) {
  const files: [string, string][] = [];
  let bytes = 0;
  function visit(rel: string) {
    for (const name of fs.readdirSync(join(dir, rel)).sort()) {
      const key = rel ? rel + '/' + name : name;
      check(!/^(lockfile|SingletonLock)$/i.test(key) && !/\.tmp$/i.test(name), 'Profile busy or interrupted');
      const file = join(dir, key);
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) visit(key);
      else {
        check(stat.isFile() && stat.nlink === 1, 'Linked or special profile file');
        bytes += stat.size;
        files.push([key, digest(fs.readFileSync(file))]);
      }
    }
  }
  visit('');
  return { bytes, files, sha256: digest(JSON.stringify(files)) };
}

function copyChecked(src: string, dest: string, sha: string) {
  fs.mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
  fs.copyFileSync(src, dest, fs.constants.COPYFILE_EXCL);
  check(digest(fs.readFileSync(dest)) === sha, 'Copy verification failed');
}

function verify(dir: string, kind: string) {
  localPath(dir);
  const data = localPath(join(dir, 'data'));
  const manifest = join(dir, 'manifest.json');
  check(fs.lstatSync(manifest).isFile(), 'Invalid snapshot manifest');
  const saved = read(manifest);
  const current = inventory(data);
  check(saved.format === 1 && saved.kind === kind && saved.sha256 === current.sha256 &&
    saved.count === current.files.length && saved.bytes === current.bytes, 'Snapshot verification failed');
  return current;
}

function snapshot(src: string, dir: string, kind: string, before: Inventory) {
  if (!exists(dir)) {
    const space = fs.statfsSync(dirname(dir));
    check(space.bavail * space.bsize > before.bytes * 2, 'Not enough free space for verified copies');
    const stage = fs.mkdtempSync(dir + '.pending-');
    const data = join(stage, 'data');
    fs.mkdirSync(data);
    for (const [key, sha] of before.files) copyChecked(join(src, key), join(data, key), sha);
    write(join(stage, 'manifest.json'), {
      format: 1, kind, sha256: before.sha256, count: before.files.length, bytes: before.bytes,
    });
    verify(stage, kind);
    check(inventory(src).sha256 === before.sha256, 'Source changed while copying');
    fs.renameSync(stage, dir);
  }
  check(verify(dir, kind).sha256 === before.sha256, 'Source differs from existing snapshot');
}

// These are data files, not a list of everything under Chromium's userData.
// Cookies, service configuration, credentials, caches and external databases stay out.
const dataFile = /^(?:Local Storage\/leveldb\/[^/]+|(?:app-preferences|onboarding|skills-state|manual-portfolios|alerts|alerts-events|alerts-snapshots|automations|automation-runs|outcomes)\.json|thesis\/[\w./-]+\.json|store\/(?:sessions\.json|sessions\/[\w-]+\/(?:runs|messages)\.json|research\/(?:(?:runs|index)\.json|(?:checkpoints|reports)\/[\w-]+\.json)|stream-events\/[\w.-]+\.jsonl)|pi-sessions\/[\w-]+\.jsonl)$/;

function validateLegacy(dir: string, inv: Inventory) {
  check(!exists(join(dir, marker)), 'A marked profile cannot be read as beta.3');
  const file = (name: string) => join(dir, name);
  check(exists(file('store/sessions.json')) || exists(file('app-preferences.json')) ||
    exists(file('onboarding.json')), 'Not a recognized beta.3 profile');
  for (const [key] of inv.files) {
    check(!/^(?:filings|announcements|tushare|store\/evolution)\//i.test(key), 'Unexpected newer profile data');
    if (key.endsWith('.jsonl') && dataFile.test(key)) {
      const rows = fs.readFileSync(file(key), 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
      if (key.startsWith('pi-sessions/')) {
        check(rows[0]?.type === 'session' && [1, 2, 3].includes(rows[0].version), 'Unknown Pi session format');
      }
    }
    if (!key.endsWith('.json')) continue;
    const value = read(file(key));
    if (key === 'credentials.json') check(value.version === 1, 'Unsupported credential format');
    if (key === 'manual-portfolios.json') {
      check(Array.isArray(value.portfolios) && value.portfolios.every((p: { holdings: unknown }) =>
        Array.isArray(p.holdings)), 'Invalid portfolio index');
    }
    if (key === 'store/research/runs.json') {
      check(Array.isArray(value.runs) && value.runs.every((r: { id: string; status: string }) =>
        validId(r.id) && SETTLED_RESEARCH_STATUSES.has(r.status)), 'Pending or invalid research run');
    }
    if (key === 'automations.json' || key === 'alerts.json') check(Array.isArray(value), 'Invalid rule list');
    if (key === 'store/sessions.json') {
      check(Array.isArray(value.sessions), 'Invalid session index');
      const ids = new Set<string>();
      for (const row of value.sessions) {
        check(validId(row.id) && !ids.has(row.id), 'Invalid session identity');
        ids.add(row.id);
        const messages = file('store/sessions/' + row.id + '/messages.json');
        const history = exists(messages) ? read(messages).messages : [];
        check(Array.isArray(history) && history.length === row.messageCount, 'Incomplete session history');
      }
    }
    if (key === 'store/research/index.json') {
      for (const row of value.reports) {
        check(validId(row.id) &&
          read(file('store/research/reports/' + row.id + '.json')).id === row.id, 'Broken report index');
      }
    }
    if (key.startsWith('store/research/checkpoints/')) {
      const cp = decodeCheckpoint(fs.readFileSync(file(key), 'utf8'), basename(key, '.json'));
      check(cp.version === 1 && SETTLED_RESEARCH_STATUSES.has(cp.summary.status),
        'Finish or discard pending work in the old application first');
    }
  }
}

function materialize(backup: string, dest: string, inv: Inventory, ensureClosed: () => void, current?: string) {
  localPath(dest);
  const targetMarker = current ? 'trail-recovery.json' : marker;
  if (exists(dest)) {
    const existing = join(dest, targetMarker);
    check(fs.lstatSync(existing).isFile(), 'Unrecognized destination');
    const meta = read(existing);
    check(meta.format === (current ? 1 : 2) && meta.source === inv.sha256, 'Unrelated destination');
    return 'unchanged';
  }

  fs.mkdirSync(dirname(dest), { recursive: true });
  const stage = fs.mkdtempSync(dest + '.pending-');
  for (const [key, sha] of inv.files) {
    if (!dataFile.test(key)) continue;
    const src = join(backup, 'data', key);
    const out = join(stage, key);
    fs.mkdirSync(dirname(out), { recursive: true });
    if (key === 'store/sessions.json') {
      const index = read(src);
      for (const row of index.sessions) row.runtimeSessionPath = join(dest, 'pi-sessions', row.id + '.jsonl');
      write(out, index);
    } else if (key === 'alerts.json' || key === 'automations.json') {
      write(out, read(src).map((rule: object) => ({ ...rule, enabled: false })));
    } else if (key !== 'skills-state.json') {
      copyChecked(src, out, sha);
    }
  }
  // A disabled skill must remain disabled even if its newer opt-out is the only record.
  const disabled: Record<string, boolean> = {};
  for (const root of [join(backup, 'data'), current]) {
    if (!root || !exists(join(root, 'skills-state.json'))) continue;
    for (const [id, enabled] of Object.entries(read(join(root, 'skills-state.json')).enabled)) {
      if (enabled === false) disabled[id] = false;
    }
  }
  write(join(stage, 'skills-state.json'), { enabled: disabled });
  write(join(stage, 'connections.json'), {
    connections: [], configs: { longbridge: { enabled: false }, 'longbridge-broker': { enabled: false }, massive: { enabled: false } },
  });
  write(join(stage, targetMarker), { format: current ? 1 : 2, source: inv.sha256 });
  check(verify(backup, legacy).sha256 === inv.sha256, 'Backup changed');
  ensureClosed();
  check(!exists(dest), 'Destination appeared during migration');
  fs.renameSync(stage, dest);
  return 'created';
}

export type Transfer =
  | { action: 'upgrade'; source: string; version: string; workspace: string }
  | { action: 'rollback'; workspace: string };

export function transfer(request: Transfer) {
  const root = localPath(request.workspace);
  const backup = join(root, 'snapshot-v1');
  const preview = join(root, 'Trail Preview', 'profile-v2');
  const recovery = join(root, 'restored-v1');
  const journal = join(root, 'migration.jsonl');
  const lock = join(root, 'writer.sqlite');
  const upgrading = request.action === 'upgrade';
  const source = localPath(upgrading ? request.source : preview);
  if (upgrading) {
    check(request.version === legacy, 'Unsupported Windows source version');
    check(!inside(source, root) && !inside(root, source), 'Overlapping profile directories');
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  }
  for (const f of [journal, lock, lock + '-journal', lock + '-wal', lock + '-shm']) {
    if (exists(f)) {
      const stat = fs.lstatSync(f);
      check(stat.isFile() && stat.nlink === 1, 'Invalid migration workspace');
    }
  }
  check(!fs.readdirSync(root).length || exists(lock), 'Choose an empty migration workspace');
  const log = (event: string, data = {}) => fs.appendFileSync(journal,
    JSON.stringify({ at: new Date().toISOString(), action: request.action, event, ...data }) + '\n',
    { mode: 0o600, flush: true });

  // The OS releases SQLite's writer lock even on process termination.
  const db = new Database(lock);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      log('begin');
      const before = inventory(source);
      if (upgrading && exists(preview)) {
        localPath(preview);
        check(!exists(join(preview, 'lockfile')), 'Close the preview first');
      }
      if (upgrading) {
        validateLegacy(source, before);
        check(!exists(recovery), 'Recovery already completed in this workspace');
        snapshot(source, backup, legacy, before);
      }
      const original = verify(backup, legacy);
      validateLegacy(join(backup, 'data'), original);
      if (!upgrading) {
        const meta = read(join(source, marker));
        check(meta.format === 2 && meta.source === original.sha256, 'Preview does not match the original');
        snapshot(source, join(root, 'snapshot-v2'), 'preview-2', before);
      }
      log('verified', { files: before.files.length, bytes: before.bytes, sha256: before.sha256 });
      const ensureClosed = () => check(inventory(source).sha256 === before.sha256, 'Source changed');
      ensureClosed();
      const status = materialize(backup, upgrading ? preview : recovery, original, ensureClosed,
        upgrading ? undefined : join(root, 'snapshot-v2', 'data'));
      log(status, { credentials: 'reauthenticate', rules: 'paused', memory: 'separate' });
      return { status, files: before.files.length, sha256: before.sha256 };
    } catch (error) {
      log('failed');
      throw error;
    }
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  const [action, folder, workspace, version, ...rest] = process.argv.slice(2);
  try {
    if (action === 'upgrade' && folder && workspace && version && !rest.length) {
      console.log(transfer({ action, source: folder, workspace, version }));
    } else if (action === 'rollback' && folder && !workspace) {
      console.log(transfer({ action, workspace: folder }));
    } else {
      throw new Error('Invalid arguments');
    }
  } catch {
    // Filesystem and parse errors may contain profile paths or actual conversation text.
    console.error('Migration stopped. Close both apps and verify version, workspace, snapshots and free space.');
    process.exitCode = 1;
  }
}
