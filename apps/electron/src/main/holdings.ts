import { dialog, safeStorage, type BrowserWindow } from 'electron';
import { open } from 'node:fs/promises';
import { extname } from 'node:path';
import { JsonFileStore } from '@finagent/shared';
import { HoldingsBook } from '@finagent/shared/portfolio-import';
import type { AgentKernelHost } from './kernelHost.ts';

const file='holding-snapshot.v1.json';
function requireEncryption() {
  if (!safeStorage.isEncryptionAvailable() ||
    (process.platform==='linux' && safeStorage.getSelectedStorageBackend()==='basic_text')) throw new Error('Encryption unavailable');
}

export function holdingsBook(root:string, host:Pick<AgentKernelHost,'getPortfolio'|'getQuote'>) {
  const storage=new JsonFileStore(root);
  return new HoldingsBook({
    now:Date.now,
    readAccount:()=>host.getPortfolio(),
    quote:symbol=>host.getQuote(symbol),
    async load(){
      const ciphertext=await storage.read<string|undefined>(file,undefined);
      if(ciphertext===undefined) return;
      requireEncryption();
      return safeStorage.decryptString(Buffer.from(ciphertext,'base64'));
    },
    async persist(data){
      requireEncryption();
      await storage.write(file,safeStorage.encryptString(data).toString('base64'));
    },
  });
}

// The renderer cannot supply a file path. Discard raw CSV and picker metadata.
export async function pickHoldings(owner:BrowserWindow) {
  const result=await dialog.showOpenDialog(owner,{properties:['openFile'],filters:[{name:'CSV / TSV',extensions:['csv','tsv']}]});
  if(result.canceled) return;
  const path=result.filePaths[0];
  if(!['.csv','.tsv'].includes(extname(path).toLowerCase())) throw new Error('invalid');
  const handle=await open(path,'r');
  try {
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size>524288) throw new Error('limit');
    const data=Buffer.alloc(524289);
    let length=0;
    while(length<data.length){
      const {bytesRead}=await handle.read(data,length,data.length-length,null);
      if(!bytesRead) break;
      length+=bytesRead;
    }
    if(length!==stat.size) throw new Error('invalid');
    return new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,length));
  } finally { await handle.close(); }
}
