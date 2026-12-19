import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Builds what the CLI serves rather than runs: the overlay injected into recorded pages, and the player page.
import { build } from 'esbuild';

const local = (path) => fileURLToPath(new URL(path, import.meta.url));

mkdirSync(local('../assets'), { recursive: true });
await build({
  entryPoints: [local('../src/page/overlay.ts')],
  outfile: local('../assets/page.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome120',
});

const player = local('../../player/dist/index.html');
if (existsSync(player)) {
  copyFileSync(player, local('../assets/player.html'));
  copyFileSync(local('../../player/dist/licenses.md'), local('../assets/player-licenses.md'));
} else {
  console.error('no player build: run `pnpm build` at the root to include it');
  process.exitCode = 1;
}
copyFileSync(local('../../../skills/autocue/SKILL.md'), local('../assets/SKILL.md'));
// npm shows the README of the package, which is kept at the root of the repository.
copyFileSync(local('../../../README.md'), local('../README.md'));
