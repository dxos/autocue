import { pathToFileURL } from 'node:url';

import { Clock, Effect, Predicate } from 'effect';

import { fail, failedTo } from './AutocueError.ts';

/**
 * The default export of a `.ts` or `.mjs` file. The query defeats the module cache, so an edited file is read again by
 * a session that is already open.
 */
export const importDefault = Effect.fn('importDefault')(function* (file: string) {
  const now = yield* Clock.currentTimeMillis;
  const module: unknown = yield* Effect.tryPromise({
    try: () => import(`${pathToFileURL(file).href}?v=${now}`),
    catch: failedTo(`load ${file}`),
  });
  if (!Predicate.hasProperty(module, 'default')) {
    return yield* fail(`${file} has no default export`);
  }
  return module.default;
});
