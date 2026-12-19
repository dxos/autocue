import { Effect, FileSystem, Path, Schema } from 'effect';

import { failedTo } from './AutocueError.ts';

const optional = Schema.optionalKey;

/** Something that happened in a take, at `ms` from the first frame kept. */
export const Entry = Schema.Struct({
  ms: Schema.Finite,
  kind: Schema.Literals(['title', 'chapter', 'caption']),
  text: Schema.String,
  subtitle: optional(Schema.String),
  /** The line a voice-over speaks here. */
  narration: optional(Schema.String),
});
export type Entry = typeof Entry.Type;

export const SpeedChange = Schema.Struct({ ms: Schema.Finite, factor: Schema.Finite });
export type SpeedChange = typeof SpeedChange.Type;

/** A stretch the flow asked to stay on, with `pace`. Trimming leaves it alone. */
export const Pause = Schema.Struct({ from: Schema.Finite, to: Schema.Finite });
export type Pause = typeof Pause.Type;

/** Where and how a take was recorded. */
export const Recording = Schema.Struct({
  at: Schema.String,
  autocue: Schema.String,
  url: Schema.String,
  browser: Schema.String,
  platform: Schema.String,
  viewport: Schema.String,
  theme: Schema.String,
  app: optional(
    Schema.Struct({
      name: optional(Schema.String),
      version: optional(Schema.String),
      environment: optional(Schema.String),
    }),
  ),
  services: optional(Schema.Record(Schema.String, Schema.String)),
  details: optional(Schema.Record(Schema.String, Schema.String)),
  repository: optional(Schema.String),
  branch: optional(Schema.String),
  commit: optional(Schema.String),
  /** Where in the repository autocue ran. */
  directory: optional(Schema.String),
});
export type Recording = typeof Recording.Type;

/** `timeline.json`, written beside the recording. */
export const Timeline = Schema.Struct({
  version: Schema.Literal(1),
  video: Schema.String,
  seconds: Schema.Finite,
  title: optional(Schema.String),
  description: optional(Schema.String),
  /** Absolute path of the flow that was recorded, and its source as it ran. */
  flow: optional(Schema.Struct({ file: Schema.String, source: Schema.String })),
  spec: optional(Schema.String),
  prompt: optional(Schema.String),
  peers: optional(Schema.Array(Schema.Struct({ name: Schema.String, video: Schema.String }))),
  entries: Schema.Array(Entry),
  speed: Schema.Array(SpeedChange),
  pauses: optional(Schema.Array(Pause)),
  recording: Recording,
});
export type Timeline = typeof Timeline.Type;

/** Decodes a JSON file, saying which file when it does not fit. */
export const readJson = <S extends Schema.ConstraintDecoder<unknown>>(schema: S, file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const raw = yield* fs.readFileString(file);
    const json = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))(raw);
    return yield* Schema.decodeUnknownEffect(schema)(json);
  }).pipe(Effect.mapError(failedTo(`read ${file}`)));

export const writeJson = (file: string, value: unknown) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(file, `${JSON.stringify(value, null, 2)}\n`);
  }).pipe(Effect.mapError(failedTo(`write ${file}`)));

export const readTimeline = Effect.fn('readTimeline')(function* (directory: string) {
  const path = yield* Path.Path;
  return yield* readJson(Timeline, path.join(directory, 'timeline.json'));
});

/** What divides the video: its steps, or its captions when it was driven by hand. */
export const chaptersOf = (entries: ReadonlyArray<Entry>): ReadonlyArray<Entry> => {
  const chapters = entries.filter(({ kind }) => kind === 'chapter');
  return chapters.length > 0 ? chapters : entries.filter(({ kind }) => kind === 'caption');
};
