// Run after editing Client Passport and before publishing its static files.
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const workerPath = path.join(root, 'clients/sw.js');
const worker = await readFile(workerPath, 'utf8');
const versionPattern = /const VERSION = '[^']+';/;
const filesMatch = worker.match(/const SHELL_FILES = (\[[\s\S]*?\]);/);
if (!versionPattern.test(worker) || !filesMatch) throw new Error('Client worker version or shell list is missing.');
const files = JSON.parse(filesMatch[1]);
const hash = createHash('sha256');
hash.update(worker.replace(versionPattern, "const VERSION = 'BUILD';"));
for (const file of files) {
  hash.update(file);
  hash.update(await readFile(path.join(root, file.slice(1))));
}
const version = 'client-pwa-' + hash.digest('hex').slice(0, 16);
const updated = worker.replace(versionPattern, "const VERSION = '" + version + "';");
if (updated !== worker) await writeFile(workerPath, updated);
console.log('Client PWA version:', version);
