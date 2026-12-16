import { readdir, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = join(root, 'backend', 'src', 'core');
const dst = join(root, 'frontend', 'core');

await rm(dst, { recursive: true, force: true });
await mkdir(dst, { recursive: true });
const files = (await readdir(src)).filter(f => f.endsWith('.mjs'));
for (const f of files) {
  const code = (await readFile(join(src, f), 'utf8')).replace(/(from\s+'\.\/[\w-]+)\.mjs'/g, "$1.js'");
  await writeFile(join(dst, f.replace(/\.mjs$/, '.js')), code);
}
console.log(`Synced ${files.length} core files to frontend/core`);

// Live datasets are served to the browser too, for the offline demo mode.
const { cp } = await import('node:fs/promises');
const dataSrc = join(root, 'backend', 'data'), dataDst = join(root, 'frontend', 'data');
await rm(dataDst, { recursive: true, force: true });
await cp(dataSrc, dataDst, { recursive: true });
console.log('Synced live datasets to frontend/data');
