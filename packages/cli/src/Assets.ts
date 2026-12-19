import { fileURLToPath } from 'node:url';

import { Effect, FileSystem } from 'effect';

import { failedTo } from './AutocueError.ts';

/** Files the package ships beside its code. `../assets` is the same place from `src` and from `dist`. */
const read = (name: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* fs
      .readFileString(fileURLToPath(new URL(`../assets/${name}`, import.meta.url)))
      .pipe(Effect.mapError(failedTo(`read ${name} (is the package built?)`)));
  });

/** The overlay, injected into every recorded page. */
export const pageScript = read('page.js');
export const playerHtml = read('player.html');
export const skill = read('SKILL.md');
