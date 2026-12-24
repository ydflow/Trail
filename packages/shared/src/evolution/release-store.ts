import { createHmac, randomBytes } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import type { ReleaseInput, ReleaseView } from '@finagent/core';
import { createCodeError } from '../agent/errors.ts';
import type { JsonFileStore } from '../storage/json-file-store.ts';
import { withWriteLock } from '../storage/write-lock.ts';

export const denied = () => createCodeError('INVALID_REQUEST','Review the current candidate, evidence and approval.');
const folder = 'rollout/journal';
type Entry = { state: ReleaseView; previous: string; signature: string };
type Save = (action: ReleaseInput['action'], version: number, task?: string) => Promise<void>;

// Single main-process writer. A separate local key binds the sequence of
// snapshots to this profile. The renderer receives neither the key nor a path.
export function transact<T>(store: JsonFileStore, fn: (state: ReleaseView, save: Save) => Promise<T>) {
  return withWriteLock(store.resolve(folder), async () => {
    const names = (await readdir(store.resolve(folder)).catch(e => {
      if (e.code === 'ENOENT') return [] as string[];
      throw e;
    })).filter(name => name.endsWith('.json')).sort();
    const keyFile = 'rollout/integrity.json';
    type Head = { key: string; revision: number; signature: string };
    let head = await store.read<Head|null>(keyFile,null);
    if (!head && !names.length) {
      head = {key:randomBytes(32).toString('hex'),revision:0,signature:''};
      await store.write(keyFile,head);
    }
    if (!head || !/^[a-f0-9]{64}$/.test(head.key) || !Number.isSafeInteger(head.revision) ||
        head.revision < 0 || names.length < head.revision || names.length > head.revision+1) throw denied();
    const {key} = head;
    const sign = (previous:string, state: ReleaseView) => createHmac('sha256',key)
      .update(JSON.stringify([store.resolve(folder),previous,state])).digest('hex');
    const filename = (n:number) => String(n).padStart(8,'0')+'.json';
    let previous = '';
    let state: ReleaseView = { revision:0,versions:[],tasks:[],events:[] };
    for (const name of names) {
      if (name !== filename(state.revision+1)) throw denied();
      const row: Entry | null = await store.read<Entry|null>(folder+'/'+name,null);
      if (!row || row.state.revision !== state.revision+1 || row.previous !== previous ||
          row.signature !== sign(previous,row.state)) throw denied();
      if (row.state.revision === head.revision && head.signature !== row.signature) throw denied();
      state = row.state;
      previous = row.signature;
    }
    // A crash can leave exactly one valid signed append ahead of the separate
    // head. Advancing it is safe. Never accept truncation of an approved log.
    if (state.revision > head.revision) await store.write(keyFile,{key,revision:state.revision,signature:previous});
    return fn(state, async (action,version,task) => {
      state.events.unshift({ action, at:Date.now(), version, task });
      state.revision++;
      const signature = sign(previous,state);
      await store.write(folder+'/'+filename(state.revision),{state,previous,signature});
      await store.write(keyFile,{key,revision:state.revision,signature});
      previous = signature;
    });
  });
}
