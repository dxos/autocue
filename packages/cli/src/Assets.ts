import { fileURLToPath } from 'node:url';

import { Effect, FileSystem } from 'effect';

import { failedTo } from './AutocueError.ts';

/** A file of this package. `..` is the same place from `src` and from `dist`. */
export const readPackageFile = (name: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* fs
      .readFileString(fileURLToPath(new URL(`../${name}`, import.meta.url)))
      .pipe(Effect.mapError(failedTo(`read ${name} (is the package built?)`)));
  });

/** The overlay, injected into every recorded page. */
export const pageScript = readPackageFile('assets/page.js');
export const playerHtml = readPackageFile('assets/player.html');
export const skill = readPackageFile('assets/SKILL.md');
