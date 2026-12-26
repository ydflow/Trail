import { getRawHeader } from '@electron/asar';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

function checkFile(dir, name) {
  if (/^longbridge(?:\.(?:exe|com|cmd|bat|ps1))?$/i.test(name)) {
    throw new Error(`Bundled LongBridge CLI: ${join(dir, name)}`);
  }
}

function checkArchive(dir, files) {
  for (const [name, entry] of Object.entries(files)) {
    if (entry.files) checkArchive(join(dir, name), entry.files);
    else checkFile(dir, name);
  }
}

// skills/longbridge is a legitimate directory. Only reject CLI files.
export function assertNoBundledLongBridge(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) assertNoBundledLongBridge(path);
    else {
      checkFile(dir, entry.name);
      if (entry.isFile() && /\.asar$/i.test(entry.name)) {
        checkArchive(path, getRawHeader(path).header.files);
      }
    }
  }
}
