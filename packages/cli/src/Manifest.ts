import { Schema } from 'effect';

import { Captions } from './Captions.ts';
import { Recording } from './Timeline.ts';

const optional = Schema.optionalKey;

export const SpecStep = Schema.Struct({
  name: Schema.String,
  /** First and last line, counted from 0 in `lines`. */
  start: Schema.Int,
  end: Schema.Int,
  /** The chapter that shows it, by position. */
  chapter: optional(Schema.Int),
});
export type SpecStep = typeof SpecStep.Type;

export const Spec = Schema.Struct({
  path: Schema.String,
  section: optional(Schema.String),
  url: optional(Schema.String),
  /** The line of the file that `lines` starts on, from 1. */
  line: Schema.Int,
  lines: Schema.Array(Schema.String),
  steps: Schema.Array(SpecStep),
});
export type Spec = typeof Spec.Type;

export const BundledDemo = Schema.Struct({
  /** Names the demo's folder, and its `#` in the page's address. */
  id: Schema.String,
  title: Schema.String,
  description: optional(Schema.String),
  seconds: Schema.Finite,
  width: Schema.Finite,
  height: Schema.Finite,
  voice: optional(Schema.Boolean),
  videos: Schema.Array(Schema.Struct({ src: Schema.String, type: Schema.String })),
  poster: Schema.String,
  captions: optional(Captions),
  /** `at` is in seconds. */
  chapters: Schema.Array(Schema.Struct({ at: Schema.Finite, title: Schema.String })),
  recording: Recording,
  script: optional(
    Schema.Struct({
      path: Schema.String,
      file: Schema.String,
      source: Schema.String,
      url: optional(Schema.String),
    }),
  ),
  spec: optional(Spec),
  /** Asks an agent to record the demo again. */
  prompt: optional(Schema.String),
});
export type BundledDemo = typeof BundledDemo.Type;

/** `autocue.json` in a bundle, and the data inside its page. Paths are relative to the bundle. */
export const Manifest = Schema.Struct({
  format: Schema.Literal('autocue@2'),
  title: Schema.String,
  archive: optional(Schema.String),
  demos: Schema.NonEmptyArray(BundledDemo),
});
export type Manifest = typeof Manifest.Type;
