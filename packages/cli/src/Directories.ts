import { homedir } from 'node:os';

import { Config, Effect, Option, Path } from 'effect';

import { failedTo } from './AutocueError.ts';

/** Where autocue keeps what outlives a project: `variables` name the directory, the first that is set winning. */
const directory = (variables: ReadonlyArray<string>, inHome: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const values = yield* Effect.forEach(variables, (name) => Config.String(name).pipe(Config.option));
    const base = values.flatMap(Option.toArray).find(Boolean) ?? path.join(homedir(), inHome);
    return path.join(base, 'autocue');
  }).pipe(Effect.mapError(failedTo('find your settings')));

export const configDirectory = directory(
  process.platform === 'win32' ? ['XDG_CONFIG_HOME', 'APPDATA'] : ['XDG_CONFIG_HOME'],
  '.config',
);
export const stateDirectory = directory(['XDG_STATE_HOME'], '.local/state');
