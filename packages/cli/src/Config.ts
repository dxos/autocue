import { Effect, FileSystem, Path, Schema } from 'effect';
import type { Page } from 'playwright';

import { failedTo } from './AutocueError.ts';
import { importDefault } from './ImportModule.ts';

const optional = Schema.optionalKey;
const Inspect = Schema.declare(
  (value): value is (context: { page: Page }) => Promise<Record<string, unknown>> | Record<string, unknown> =>
    typeof value === 'function',
  { expected: 'a function' },
);

/**
 * `autocue.config.ts`, `.mjs` or `.json`: what is true of an app rather than of one demo. Every field is optional, and
 * a command's flag wins over it.
 */
export const Config = Schema.Struct({
  /** Where the app is served. */
  url: optional(Schema.String),
  /** A selector that is visible once the app is ready. Unset, ready means loaded with a page that stopped changing. */
  ready: optional(Schema.String),
  readyTimeout: optional(Schema.Finite),
  /** Milliseconds to wait after ready, before the recording opens. */
  settle: optional(Schema.Finite),
  /** Started when `url` does not answer, and stopped with the session. */
  serve: optional(
    Schema.Struct({
      command: Schema.String,
      cwd: optional(Schema.String),
      timeout: optional(Schema.Finite),
    }),
  ),
  viewport: optional(Schema.Struct({ width: Schema.Int, height: Schema.Int })),
  /** Device pixels per CSS pixel. */
  scale: optional(Schema.Finite),
  fps: optional(Schema.Finite),
  theme: optional(Schema.Literals(['light', 'dark'])),
  /** Styles added to the recorded page, to hide a chat widget or stop a blinking cursor. */
  css: optional(Schema.String),
  browser: optional(
    Schema.Struct({
      /** A Playwright channel such as `chrome`. */
      channel: optional(Schema.String),
      executablePath: optional(Schema.String),
      args: optional(Schema.Array(Schema.String)),
      /** A Playwright storage state file, to start signed in. */
      storageState: optional(Schema.String),
    }),
  ),
  /** Captions are a track beside the video. `background` and `colors` are for the copy with them drawn in. */
  captions: optional(
    Schema.Union([
      Schema.Literal(false),
      Schema.Struct({
        position: optional(Schema.Literals(['top', 'middle', 'bottom'])),
        /** Opacity of the panel behind the text, 0 to 1. */
        background: optional(Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }))),
        colors: optional(Schema.Literals(['white-on-black', 'black-on-white'])),
      }),
    ]),
  ),
  /** The corner for a running list of gestures. Off when unset. */
  feed: optional(Schema.Literals(['top-right', 'top-left', 'bottom-right', 'bottom-left'])),
  /** Least milliseconds between two gestures. */
  cadence: optional(Schema.Finite),
  /** Milliseconds the cursor takes to reach and rest on a target before it clicks. */
  dwell: optional(Schema.Finite),
  /** Milliseconds a gesture waits for its target. */
  actionTimeout: optional(Schema.Finite),
  /** Recorded with the demo, so a viewer knows what they are looking at. */
  app: optional(
    Schema.Struct({
      name: optional(Schema.String),
      version: optional(Schema.String),
      environment: optional(Schema.String),
    }),
  ),
  /** Backends the app talked to, by name. */
  services: optional(Schema.Record(Schema.String, Schema.String)),
  /** Reads more facts from the page when the recording stops: a build id, a feature flag. */
  inspect: optional(Inspect),
  voice: optional(
    Schema.Struct({
      provider: optional(Schema.Literals(['system', 'heygen'])),
      name: optional(Schema.String),
      speed: optional(Schema.Finite),
    }),
  ),
  /** An S3-compatible bucket for `autocue upload`. Credentials come from the environment, never from here. */
  upload: optional(
    Schema.Struct({
      endpoint: Schema.String,
      bucket: Schema.String,
      publicUrl: Schema.String,
      prefix: optional(Schema.String),
      region: optional(Schema.String),
    }),
  ),
});
export type Config = typeof Config.Type;

/** Identity, for type checking a config file. */
export const defineConfig = (config: Config): Config => config;

const NAMES = [
  'autocue.config.ts',
  'autocue.config.mts',
  'autocue.config.mjs',
  'autocue.config.js',
  'autocue.config.json',
];

export type LoadedConfig = { config: Config; file?: string | undefined };

/** The named file, or the nearest `autocue.config.*` in this directory or one above it. Paths in it are made absolute. */
export const loadConfig = Effect.fn('loadConfig')(function* (named?: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const find = Effect.gen(function* () {
    let directory = path.resolve('.');
    while (true) {
      for (const name of NAMES) {
        const candidate = path.join(directory, name);
        if (yield* fs.exists(candidate)) {
          return candidate;
        }
      }
      const parent = path.dirname(directory);
      if (parent === directory || (yield* fs.exists(path.join(directory, '.git')))) {
        return undefined;
      }
      directory = parent;
    }
  }).pipe(Effect.mapError(failedTo('look for a config file')));

  const file = named === undefined ? yield* find : path.resolve(named);
  if (file === undefined) {
    const none: LoadedConfig = { config: {} };
    return none;
  }
  const raw = file.endsWith('.json')
    ? yield* fs
        .readFileString(file)
        .pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))),
          Effect.mapError(failedTo(`read ${file}`)),
        )
    : yield* importDefault(file);
  const config = yield* Schema.decodeUnknownEffect(Config)(raw, { onExcessProperty: 'error' }).pipe(
    Effect.mapError(failedTo(`use ${file}`)),
  );
  const base = path.dirname(file);
  const loaded: LoadedConfig = {
    file,
    config: {
      ...config,
      ...(config.serve
        ? { serve: { ...config.serve, cwd: path.resolve(base, config.serve.cwd ?? '.') } }
        : {}),
      ...(config.browser?.storageState
        ? { browser: { ...config.browser, storageState: path.resolve(base, config.browser.storageState) } }
        : {}),
    },
  };
  return loaded;
});
