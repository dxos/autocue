// Copies the part of the site that is not static from the player, and notes its files' names for the pages that load it.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const built = fileURLToPath(new URL('../../packages/player/dist/site/', import.meta.url));
const served = fileURLToPath(new URL('../public/app/', import.meta.url));

rmSync(served, { recursive: true, force: true });
cpSync(built, served, { recursive: true, filter: (file) => !file.endsWith('manifest.json') });

const files = Object.values(JSON.parse(readFileSync(`${built}manifest.json`, 'utf8')));
const script = files.find(({ isEntry }) => isEntry);
const style = files.find(({ file }) => file.endsWith('.css'));
writeFileSync(
  new URL('../src/app.json', import.meta.url),
  JSON.stringify({ script: `/app/${script.file}`, style: `/app/${style.file}` }),
);
